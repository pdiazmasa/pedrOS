"""Convierte SAM 2.1 (Meta, Apache 2.0) en las piezas ONNX que usa recortar.cjs, y añade la que une su máscara con el borde fino.
Uso: python exportar.py <carpeta del código sam2> <sam2.1_s.pt> <salida>. Lo ejecuta GitHub al crear el programa."""
import hashlib
import os
import sys

import numpy as np
import onnx
import onnxruntime as ort
import torch
import torch.nn.functional as F

code, weights, out = sys.argv[1:4]
sys.path.insert(0, code)
torch.jit.script = lambda x, *a, **k: x  # sam2 lo usa solo para acelerar y en las versiones nuevas ya no está
from sam2.build_sam import build_sam2  # noqa: E402
from sam2.modeling.sam import transformer  # noqa: E402
from sam2.modeling.sam2_utils import get_1d_sine_pe  # noqa: E402

SLOTS = 8  # recuerdos de imagen: hasta 2 fotogramas marcados y 6 recientes
POINTERS = 16
os.makedirs(out, exist_ok=True)
sam = build_sam2('configs/sam2.1/sam2.1_hiera_s.yaml', weights, device='cpu').eval().requires_grad_(False)


def rope(self, q, k, v, num_k_exclude_rope=0):
    """La atención de SAM con giros en números reales (ONNX no tiene complejos) y con los huecos de memoria tapados."""
    q, k, v = (self._separate_heads(p(x), self.num_heads) for p, x in ((self.q_proj, q), (self.k_proj, k), (self.v_proj, v)))
    cis = torch.view_as_real(self.freqs_cis)
    cos, sin = cis[..., 0], cis[..., 1]

    def turn(x, times=1):
        a, b = x.reshape(1, times, 4096, -1, 2).unbind(-1)
        return torch.stack((a * cos - b * sin, a * sin + b * cos), -1).reshape(1, 1, times * 4096, -1)

    if k.shape[-2] == 4096:
        out = F.scaled_dot_product_attention(turn(q), turn(k), v)
    else:
        n = SLOTS * 4096
        key = torch.cat((turn(k[:, :, :n], SLOTS), k[:, :, n:]), 2)
        # Por partes: de una vez harían falta más de 500 MB por capa, y la gráfica de un portátil tiene 4 GB.
        out = torch.cat([F.scaled_dot_product_attention(part, key, v, attn_mask=rope.mask) for part in turn(q).split(512, 2)], 2)
    return self.out_proj(self._recombine_heads(out))


transformer.RoPEAttention.forward = rope


class Look(torch.nn.Module):
    """imagen 1024x1024 (0-1) -> rasgos"""

    def forward(self, image):
        x = (image - torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)) / torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        fpn = sam.forward_image(x)['backbone_fpn']
        return fpn[0], fpn[1], fpn[2]


class Decide(torch.nn.Module):
    """rasgos + clics (0-1024; etiquetas 1 sí, 0 no, 2 y 3 esquinas, -1 nada) + máscara de partida, si la hay (known = 1)
    -> 4 máscaras (la 0, sin dudas; de la 1 a la 3, de la parte al todo), nota de cada una, punteros y si aparece"""

    def forward(self, feat, high0, high1, points, labels, prior, known):
        encoder = sam.sam_prompt_encoder
        sparse, empty = encoder(points=(points, labels), boxes=None, masks=None)
        dense = known * encoder._embed_masks(prior) + (1 - known) * empty
        d = sam.sam_mask_decoder
        masks, ious, tokens, score = d.predict_masks(
            image_embeddings=feat, image_pe=sam.sam_prompt_encoder.get_dense_pe(), sparse_prompt_embeddings=sparse,
            dense_prompt_embeddings=dense, repeat_image=False, high_res_features=[high0, high1])
        seen = (score > 0).float()
        pointers = seen * sam.obj_ptr_proj(tokens[0]) + (1 - seen) * sam.no_obj_ptr
        return masks, ious, pointers, score.reshape(1)


class First(torch.nn.Module):
    """En un fotograma marcado a mano no hay recuerdos: se suma la marca de «sin memoria»."""

    def forward(self, feat):
        return feat + sam.no_mem_embed.view(1, -1, 1, 1)


class Recall(torch.nn.Module):
    """rasgos + recuerdos -> rasgos que ya saben qué se está siguiendo"""

    def __init__(self):
        super().__init__()
        self.register_buffer('here', sam.image_encoder.neck.position_encoding(torch.zeros(1, 256, 64, 64)).flatten(2).permute(2, 0, 1))
        self.register_buffer('there', sam.memory_encoder.position_encoding(torch.zeros(1, 64, 64, 64)).flatten(2).permute(2, 0, 1))

    def forward(self, feat, memories, order, pointers, distance, present):
        # order: 0 marcado a mano, 1-6 reciente (6 = el anterior). present: 1 si el hueco tiene algo (8 imágenes y 16 punteros).
        when = sam.maskmem_tpos_enc[6 - order].reshape(SLOTS, 1, 64)
        memory = memories.flatten(2).permute(0, 2, 1).reshape(SLOTS * 4096, 1, 64)
        place = (self.there.reshape(1, 4096, 64) + when).reshape(SLOTS * 4096, 1, 64)
        far = sam.obj_ptr_tpos_proj(get_1d_sine_pe(distance / (POINTERS - 1), dim=256))
        far = far.reshape(POINTERS, 1, 64).expand(-1, 4, -1).reshape(POINTERS * 4, 1, 64)
        memory = torch.cat((memory, pointers.reshape(POINTERS * 4, 1, 64)))
        place = torch.cat((place, far))
        show = torch.cat((present[:SLOTS].reshape(-1, 1).expand(-1, 4096).reshape(-1), present[SLOTS:].reshape(-1, 1).expand(-1, 4).reshape(-1)))
        rope.mask = ((1 - show) * -1e4).reshape(1, 1, 1, -1)
        x = sam.memory_attention(curr=feat.flatten(2).permute(2, 0, 1), curr_pos=self.here, memory=memory, memory_pos=place, num_obj_ptr_tokens=POINTERS * 4)
        return x.permute(1, 2, 0).reshape(1, 256, 64, 64)


class Keep(torch.nn.Module):
    """rasgos + máscara elegida (256x256) -> recuerdo. marked: 1 si la ha marcado el usuario."""

    def forward(self, feat, mask, score, marked):
        big = F.interpolate(mask, size=(1024, 1024), mode='bilinear', align_corners=False)
        soft = marked * (big > 0).float() + (1 - marked) * torch.sigmoid(big)
        x = sam.memory_encoder(feat, soft * 20 - 10, skip_mask_sigmoid=True)['vision_features']
        return x + (score <= 0).float().view(1, 1, 1, 1) * sam.no_obj_embed_spatial.view(1, -1, 1, 1)


def box(x, r):
    return F.avg_pool2d(x, 2 * r + 1, 1, r, count_include_pad=False)


def grow(x, r):
    return F.max_pool2d(x, 2 * r + 1, 1, r)


class Join(torch.nn.Module):
    """SAM dice qué se recorta y el borde fino, cómo acaba. Donde el borde fino no distingue (dos personas que se tocan, un objeto),
    vale la máscara de SAM ajustada a los contornos de la imagen."""

    def forward(self, image, edge, mask):
        size = image.shape[-2:]
        up = lambda x: F.interpolate(x, size=size, mode='bilinear', align_corners=False)  # noqa: E731
        big = up(mask)
        hard = (big > 0).float()
        light = (image * torch.tensor([0.299, 0.587, 0.114]).view(1, 3, 1, 1)).sum(1, keepdim=True)
        soft = torch.sigmoid(big * 1.5)
        a, b = box(light, 9), box(soft, 9)
        slope = (box(light * soft, 9) - a * b) / (box(light * light, 9) - a * a + 4e-4)
        fitted = torch.clamp((box(slope, 9) * light + box(b - slope * a, 9) - 0.5) * 1.8 + 0.5, 0, 1)
        small, thin = F.avg_pool2d(hard, 8, 8), F.avg_pool2d(edge, 8, 8)
        inner, outer = up(1 - grow(1 - small, 2)), up(grow(small, 4))
        reach = up((small + grow(small, 1) + grow(small, 2) + grow(small, 3)) / 4)  # 1 en la silueta, menos cuanto más lejos
        near = lambda x: box(box(x, 4), 4)  # noqa: E731
        other = near(thin * (1 - small)) / (near(1 - small) + 1e-3)
        mine = near(thin * small) / (near(small) + 1e-3)
        trust = up(torch.clamp((mine - 0.6) * 4, 0, 1) * torch.clamp((0.45 - other) * 4, 0, 1))
        # Fuera de la silueta solo cuenta lo que el borde fino ve claro, y más claro cuanto más lejos: quita sombras y hebras sueltas alrededor del pelo.
        clear = torch.clamp((edge - 0.12 - 0.5 * (1 - reach)) / 0.76, 0, 1)
        fine = torch.maximum(torch.where(big > 0, edge, clear), inner) * outer
        # La máscara ajustada no puede irse lejos: ahí solo encontraría parecidos por casualidad.
        fitted = torch.maximum(fitted, inner) * torch.clamp((reach - 0.6) * 6, 0, 1)
        return torch.clamp(fine * trust + fitted * (1 - trust), 0, 1)


def shrink(path):
    """Las constantes repetidas, una sola vez, y los pesos guardados en 16 bits (la mitad de sitio). Se calcula en 32: en 16 el procesador va lentísimo."""
    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC  # deja hechas las cuentas que no dependen de la entrada
    options.optimized_model_filepath = path
    ort.InferenceSession(path, options, providers=['CPUExecutionProvider'])
    model = onnx.load(path)
    graph, seen, rename, keep, casts = model.graph, {}, {}, [], []
    for t in graph.initializer:
        data = onnx.numpy_helper.to_array(t)
        first = seen.setdefault((data.shape, str(data.dtype), hashlib.sha256(data.tobytes()).hexdigest()), t.name)
        rename[t.name] = first
        if first != t.name:
            continue
        if data.dtype == np.float32 and data.size > 1024:
            keep.append(onnx.numpy_helper.from_array(data.astype(np.float16), t.name + '_16'))
            casts.append(onnx.helper.make_node('Cast', [t.name + '_16'], [t.name], to=onnx.TensorProto.FLOAT))
        else:
            keep.append(onnx.numpy_helper.from_array(data, t.name))
    nodes = casts + list(graph.node)
    for n in nodes:
        n.input[:] = [rename.get(i, i) for i in n.input]
    del graph.node[:], graph.initializer[:], graph.value_info[:]
    graph.node.extend(nodes)
    graph.initializer.extend(keep)
    onnx.checker.check_model(model)
    onnx.save(model, path)


if __name__ == '__main__':
    feat, high0, high1 = torch.randn(1, 256, 64, 64), torch.randn(1, 32, 256, 256), torch.randn(1, 64, 128, 128)
    pieces = {
        'mirar': (Look(), (torch.rand(1, 3, 1024, 1024),), ['image'], ['high0', 'high1', 'feat'], {}),
        'decidir': (Decide(), (feat, high0, high1, torch.rand(1, 3, 2) * 1024, torch.tensor([[1, 0, 1]]), torch.randn(1, 1, 256, 256), torch.ones(1)), ['feat', 'high0', 'high1', 'points', 'labels', 'prior', 'known'], ['masks', 'ious', 'pointers', 'score'], {'points': {1: 'n'}, 'labels': {1: 'n'}}),
        'primero': (First(), (feat,), ['feat'], ['out'], {}),
        'recordar': (Recall(), (feat, torch.randn(SLOTS, 64, 64, 64), torch.tensor([0, 0, 1, 2, 3, 4, 5, 6]), torch.randn(POINTERS, 256), torch.arange(16.0), torch.ones(SLOTS + POINTERS)), ['feat', 'memories', 'order', 'pointers', 'distance', 'present'], ['out'], {}),
        'guardar': (Keep(), (feat, torch.randn(1, 1, 256, 256), torch.ones(1), torch.ones(1)), ['feat', 'mask', 'score', 'marked'], ['memory'], {}),
        'unir': (Join(), (torch.rand(1, 3, 1080, 1920), torch.rand(1, 1, 1080, 1920), torch.randn(1, 1, 256, 256)), ['image', 'edge', 'mask'], ['alpha'], {'image': {2: 'h', 3: 'w'}, 'edge': {2: 'h', 3: 'w'}}),
    }
    for name, (module, args, inputs, outputs, axes) in pieces.items():
        with torch.no_grad():
            torch.onnx.export(module.eval(), args, f'{out}/{name}.onnx', input_names=inputs, output_names=outputs, dynamic_axes=axes or None, opset_version=17, dynamo=False)
        shrink(f'{out}/{name}.onnx')
        print(name, os.path.getsize(f'{out}/{name}.onnx') // 1024, 'KB', flush=True)
