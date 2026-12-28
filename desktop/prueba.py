"""Prueba en Windows el programa ya instalado: que abre, que lee y guarda en una carpeta y que transcribe."""
import json, os, shutil, subprocess, sys, threading, time, wave, zipfile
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
