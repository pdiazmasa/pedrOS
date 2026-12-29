"""Prueba en Windows el programa ya instalado: que abre, que lee y guarda en una carpeta y que transcribe."""
import json, os, shutil, subprocess, sys, tempfile, threading, time, wave, zipfile
from playwright.sync_api import sync_playwright

app = os.path.join(os.environ['LOCALAPPDATA'], 'Programs', 'editator', 'Editator.exe')
print('instalado', os.path.exists(app))
folder = os.path.join(os.environ['TEMP'], 'Prueba ñandú')
shutil.rmtree(folder, ignore_errors=True)
os.makedirs(folder)
shutil.copy('voz.wav', os.path.join(folder, 'voz.wav'))
data = os.path.join(os.environ['APPDATA'], 'Editator')
os.makedirs(data, exist_ok=True)
json.dump([folder], open(os.path.join(data, 'permitido.json'), 'w', encoding='utf8'))
process = subprocess.Popen([app, '--remote-debugging-port=9333'])
with sync_playwright() as p:
    for _ in range(60):
        try:
            browser = p.chromium.connect_over_cdp('http://127.0.0.1:9333')
            page = browser.contexts[0].pages[0]
            break
        except Exception:
            time.sleep(1)
    try:
        page.wait_for_selector('input[type=password]', timeout=60000)
    except Exception:
        print('NO CARGA', page.url, page.content()[:3000])
        page.on('console', lambda m: print('consola', m.text[:300]))
        page.on('pageerror', lambda e: print('error', str(e)[:300]))
        page.on('requestfailed', lambda r: print('red', r.url[:200], r.failure))
        page.on('response', lambda r: print(r.status, r.url[:150]))
        page.reload()
        time.sleep(15)
        print(page.content()[:3000])
        page.screenshot(path='fallo.png')
        process.terminate()
        sys.exit(1)
    print('página', page.url, '|', page.locator('body').inner_text()[:80].replace('\n', ' · '), '| versión', page.evaluate('editator.version'))
    listed = page.evaluate('f => editator.list(f)', folder)
    # Exportar sin preguntar: no pisa lo que haya.
    saved = [page.evaluate("""async (f) => { const id = await editator.startExport('Año 1', f, { format: 'mov', direct: true }); await editator.writeExport(id, 0, new Uint8Array([1, 2, 3])); return editator.endExport(id, true) }""", folder) for _ in range(2)]
    print('exportar', saved)
    assert [os.path.basename(s) for s in saved] == ['Año 1.mov', 'Año 1 (2).mov'] and all(os.path.getsize(s) == 3 for s in saved)
    for s in saved:
        os.remove(s)
    print('carpeta', [x['name'] for x in listed])
    print('lectura', page.evaluate('async f => [...(await editator.read(f, 0, 4))]', listed[0]['path']))
    print('proyecto', page.evaluate("f => editator.saveProject(f, 'Mi año: 1/2', { id: 'x', data: {} })", folder), page.evaluate("f => editator.findProject(f, 'x')", folder))
    try:
        page.evaluate("editator.list('C:\\\\Windows')")
        sys.exit('ERROR: lee carpetas sin permiso')
    except Exception as e:
        print('sin permiso', str(e)[-60:])
    # Motor de vídeo: un 4K de 10 bits a proxy, y una copia completa de algo que la ventana no lee (ProRes).
    engine = os.path.join(os.path.dirname(app), 'resources', 'ffmpeg', 'ffmpeg.exe')
    make = lambda name, *codec: subprocess.run([engine, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=3840x2160:r=50:d=4', '-f', 'lavfi', '-i', 'sine=440:d=4', *codec, '-c:a', 'aac' if name.endswith('.mp4') else 'pcm_s16le', os.path.join(folder, name)], check=True)
    make('cámara.mp4', '-pix_fmt', 'yuv420p10le', '-c:v', 'libsvtav1', '-preset', '12')
    make('prores.mov', '-c:v', 'prores_ks', '-profile:v', '0')
    print('ordenador', page.evaluate('editator.machine()'))
    for name, short, options in [('cámara.mp4', 720, {'short': 720}), ('prores.mov', 2160, {'master': True})]:
        start = time.time()
        result = page.evaluate('''async ([f, o]) => { const seen = []; const off = editator.onProxy((v) => seen.push(v.progress)); const made = await editator.makeProxy('0123456789ab', f, o); off();
          const data = await editator.read(made.path, 0, made.size); const url = URL.createObjectURL(new Blob([data], { type: 'video/mp4' })); const v = Object.assign(document.createElement('video'), { src: url, muted: true });
          await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('no se lee')) }); return { ...made, seen: seen.length, w: v.videoWidth, h: v.videoHeight, d: v.duration } }''', [os.path.join(folder, name), options])
        print('proxy', name, result, round(time.time() - start, 1), 's')
        assert result['h'] == short and abs(result['d'] - 4) < 0.2 and result['seen'] > 0
    page.evaluate("editator.dropProxy('0123456789ab')")
    # Fotos que la ventana no lee (las .heic del iPhone) pasan por el motor de vídeo: aquí, con un .png.
    subprocess.run([engine, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x480', '-frames:v', '1', os.path.join(folder, 'foto.png')], check=True)
    photo = page.evaluate("async f => { const b = await createImageBitmap(new Blob([await editator.photo(f)])); return [b.width, b.height] }", os.path.join(folder, 'foto.png'))
    print('foto', photo)
    assert photo == [640, 480]
    start = time.time()
    both = page.evaluate('''async (f) => { const made = await Promise.all(['aaaaaaaaaaaa', 'bbbbbbbbbbbb'].map((id) => editator.makeProxy(id, f, {}))); await Promise.all(['aaaaaaaaaaaa', 'bbbbbbbbbbbb'].map((id) => editator.dropProxy(id))); return made.map((m) => m.size) }''', os.path.join(folder, 'cámara.mp4'))
    print('dos proxies', both, round(time.time() - start, 1), 's')
    assert min(both) > 10000
    # Archivos arrastrados desde el Explorador: uno de fuera de la carpeta permitida.
    outside = os.path.join(tempfile.mkdtemp(), 'suelto.wav')
    open(outside, 'wb').write(b'RIFF' + bytes(200))
    page.evaluate("document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'soltar' }))")
    # Por CDP, para que el archivo llegue con su ruta, como al arrastrarlo.
    cdp = page.context.new_cdp_session(page)
    cdp.send('DOM.setFileInputFiles', {'files': [outside], 'objectId': cdp.send('Runtime.evaluate', {'expression': "document.querySelector('#soltar')"})['result']['objectId']})
    print('soltar', page.evaluate("async () => { const [f] = await editator.dropped([...document.querySelector('#soltar').files]); return [f.name, f.kind, (await editator.read(f.path, 0, 4)).length] }"))
    assert page.evaluate("async () => (await editator.dropped([new File(['x'], 'C:/Windows/win.ini')])).length") == 0
    # Lo que usa Pedrito: el guion y las carpetas con permiso.
    zipfile.ZipFile(os.path.join(folder, 'Guion.docx'), 'w').writestr('word/document.xml', '<w:document/>')
    print('guion', page.evaluate('f => editator.docs(f)', folder), '| carpetas', page.evaluate('editator.browse(null)')['carpetas'])
    assert [d['name'] for d in page.evaluate('f => editator.docs(f)', folder)] == ['Guion.docx'] and folder in page.evaluate('editator.browse(null)')['carpetas']
    seen = page.evaluate('f => editator.browse(f)', folder)['archivos']
    assert page.evaluate('f => editator.open([f])', next(a['ruta'] for a in seen if a['tipo'] == 'audio'))[0]['kind'] == 'audio'
    # El narrador: se baja la voz la primera vez y lee en la carpeta del proyecto.
    page.set_default_timeout(400000)
    began = time.time()
    heard = page.evaluate("async (folder) => { const file = (await editator.list(folder)).find((f) => f.kind === 'video'); if (!file) return 'sin vídeo'; const t = performance.now(); const data = await editator.listen('0123456789ab', file.path); return [data?.length ?? null, Math.round(performance.now() - t)] }", folder)
    print('sonido para comparar (bytes, ms):', heard)
    spoken = page.evaluate("f => editator.speak(f, 'Voz - Prueba', [{ text: 'Hoy hacemos magia en la calle.', gap: 0.4 }, { text: 'Coge una carta.', gap: 0 }], { voice: 6, speed: 1, language: 'es' })", folder)
    print('narrador', round(time.time() - began, 1), 's', spoken['marks'], spoken['file']['size'])
    assert os.path.exists(spoken['file']['path']) and spoken['file']['size'] > 100000 and spoken['marks'][1][1] > 1.5
    # Recorte de precisión: un clic en un cuadro que se mueve, y el recorte tiene que ir con él.
    moving = os.path.join(folder, 'mueve.mp4')
    subprocess.run([engine, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'gradients=s=640x360:r=10:d=0.8:c0=0x204060:c1=0x80a0c0:speed=0.01:seed=14', '-f', 'lavfi', '-i', 'color=0xd03020:s=120x120:r=10:d=0.8', '-filter_complex', "[0][1]overlay=x='100+200*t':y=110,format=yuv420p", '-c:v', 'h264_mf', '-b:v', '8M', moving], check=True)
    start = time.time()
    spot = page.evaluate('''async (f) => { const seen = new Set(); editator.onCutting((v) => seen.add(v.stage)); const r = await editator.markCut(f, { time: 0.3, points: [[(160 + 60) / 640, 170 / 360, 1]], width: 640, height: 360 });
      const got = r.alpha; let [n, inside] = [0, 0]; for (let i = 0; i < got.length; i++) if (got[i] > 127) { n++; const [x, y] = [i % r.width, Math.floor(i / r.width)]; if (x >= 160 && x < 280 && y >= 110 && y < 230) inside++ }
      return { size: [r.width, r.height], engine: r.engine, n, inside, mask: r.mask, seen: [...seen] } }''', moving)
    print('marcar', round(time.time() - start, 1), 's', {k: v for k, v in spot.items() if k != 'mask'})
    assert spot['inside'] > 0.95 * 14400 and spot['n'] < 1.1 * 14400
    start = time.time()
    done = page.evaluate("([f, m]) => editator.cut('0123456789abcdef', f, { from: 0, to: 1, fps: 10, marks: [{ t: 0.3, mask: m }], width: 640, height: 360 })", [moving, spot['mask']])
    matte = page.evaluate("editator.matte('0123456789abcdef')")
    print('recorte', round(time.time() - start, 1), 's', done, matte['times'])
    gray = subprocess.run([engine, '-v', 'error', '-i', matte['path'], '-vf', 'scale=640:360,format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    shares = []
    for n, at in enumerate(matte['times']):
        left = round(100 + 200 * at)
        frame = gray[n * 230400:(n + 1) * 230400]
        inside = sum(v > 127 for y in range(110, 230) for v in frame[y * 640 + left:y * 640 + left + 120])
        shares.append(round(inside / (14400 + sum(v > 127 for v in frame) - inside), 3))
    print('coincidencia por fotograma', shares)
    assert len(shares) >= 8 and min(shares) > 0.93
    page.evaluate('editator.stopCut()')
    print('chat', page.evaluate('editator.chatState()'), '| drive', page.evaluate('editator.driveFolder()'))
    # El botón «Instalar» del chat tiene que abrir de verdad el instalador de Claude Code.
    if not page.evaluate('editator.chatState()')['installed']:
        page.evaluate('editator.chatInstall()')
        start = time.time()
        while not page.evaluate('editator.chatState()')['installed'] and time.time() - start < 240:
            time.sleep(3)
        print('instalar Claude Code', page.evaluate('editator.chatState()'), round(time.time() - start), 's')
        assert page.evaluate('editator.chatState()')['installed']
    start = time.time()
    print('uso sin cuenta', page.evaluate('editator.chatUsage()'), round(time.time() - start, 1), 's')
    assert time.time() - start < 20
    # El complemento también tiene que funcionar sin Node, ejecutado por el propio programa: así lo usa el chat.
    alone = subprocess.run([app, os.path.join(os.path.dirname(app), 'resources', 'claude', 'server', 'index.js')], input=json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'}) + '\n', capture_output=True, encoding='utf8', env={**os.environ, 'ELECTRON_RUN_AS_NODE': '1'}, timeout=60)
    print('complemento sin Node', len(json.loads(alone.stdout)['result']['tools']))
    # El complemento de Claude, tal como va en el programa: una petición de ida y vuelta por el canal local.
    zipfile.ZipFile(os.path.join(os.path.dirname(app), 'resources', 'editator.mcpb')).extractall('complemento')
    page.evaluate("void editator.onRequest(({ id, name, args }) => editator.answer(id, { name, args, eñe: 'ñ' }))")
    calls = [{'method': 'initialize', 'params': {'protocolVersion': '2025-06-18'}}, {'method': 'tools/list'}, {'method': 'tools/call', 'params': {'name': 'ver_fotogramas', 'arguments': {'tiempos': [1.5]}}}]
    text = ''.join(json.dumps({'jsonrpc': '2.0', 'id': i, **c}) + '\n' for i, c in enumerate(calls))
    plugin = subprocess.Popen(['node', 'complemento/server/index.js'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding='utf8')
    plugin.stdin.write(text)
    plugin.stdin.flush()
    answers = []
    reader = threading.Thread(target=lambda: answers.extend(plugin.stdout.readline() for _ in calls), daemon=True)
    reader.start()
    while reader.is_alive() and len(answers) < 3 and time.sleep(0.2) is None:
        page.evaluate('1')
        if plugin.poll() is not None:
            break
    plugin.kill()
    print('complemento', answers[-1].strip())
    assert 'eñe' in json.loads(answers[-1])['result']['content'][0]['text']
    with wave.open('voz.wav') as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1
        seconds = w.getnframes() / 16000
        samples = list(memoryview(w.readframes(w.getnframes())).cast('h'))
    start = time.time()
    words = page.evaluate("""async ([s, l]) => {
      const seen = []
      const off = editator.onTranscribing(v => seen.push(v))
      const words = await editator.transcribe(new Int16Array(s), l)
      off()
      return { words, seen: [seen.length, seen[0], seen.at(-1)] }
    }""", [samples, 'es'])
    print('transcripción', round(time.time() - start, 1), 's para', round(seconds, 1), 's (con la descarga)', words['seen'])
    print(' '.join(f"{w['w']}[{w['in']:.2f}-{w['out']:.2f}]" for w in words['words']))
    start = time.time()
    page.evaluate("s => editator.transcribe(new Int16Array(s), 'es')", samples)
    print('segunda vez', round(time.time() - start, 1), 's')
    assert len(words['words']) > 10
process.terminate()
print('ok')
