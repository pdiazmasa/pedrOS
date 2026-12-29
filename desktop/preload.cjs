const { contextBridge, ipcRenderer, webUtils } = require('electron')

const call = (name) => (...args) => ipcRenderer.invoke(`editator:${name}`, ...args)
const names = ['pickFolder', 'pickFiles', 'list', 'stat', 'read', 'photo', 'saveProject', 'findProject', 'startExport', 'writeExport', 'endExport', 'show', 'pending', 'transcribe', 'stopTranscribing', 'answer', 'connectClaude',
  'makeProxy', 'stopProxy', 'dropProxy', 'machine', 'setGpu', 'chatState', 'chatUsage', 'docs', 'browse', 'open', 'grant', 'speak', 'listen', 'markCut', 'cut', 'stopCut', 'matte', 'awake', 'chatInstall', 'chatSignIn', 'chatSend', 'chatStop', 'driveFolder', 'saveFile', 'exportProject', 'pickProject']

const on = (name) => (listener) => {
  const handler = (_, value) => listener(value)
  ipcRenderer.on(`editator:${name}`, handler)
  return () => ipcRenderer.removeListener(`editator:${name}`, handler)
}

contextBridge.exposeInMainWorld('editator', {
  version: 13,
  ...Object.fromEntries(names.map((name) => [name, call(name)])),
  // Solo los archivos que el usuario arrastra de verdad tienen ruta; uno creado por la página, no.
  dropped: (files) => ipcRenderer.invoke('editator:dropped', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  onOpen: on('open'),
  onTranscribing: on('transcribing'),
  onRequest: on('request'),
  onProxy: on('proxy'),
  onSpeaking: on('speaking'),
  onCutting: on('cutting'),
  onChat: on('chat'),
  onPacking: on('packing'),
})
