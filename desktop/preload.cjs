const { contextBridge, ipcRenderer } = require('electron')

const call = (name) => (...args) => ipcRenderer.invoke(`editator:${name}`, ...args)
const names = ['pickFolder', 'pickFiles', 'list', 'stat', 'read', 'saveProject', 'findProject', 'startExport', 'writeExport', 'endExport', 'show', 'pending', 'transcribe', 'stopTranscribing', 'answer', 'connectClaude',
  'makeProxy', 'stopProxy', 'dropProxy', 'machine', 'setGpu', 'chatState', 'chatInstall', 'chatSignIn', 'chatSend', 'chatStop', 'driveFolder', 'saveFile', 'exportProject', 'pickProject']

const on = (name) => (listener) => {
  const handler = (_, value) => listener(value)
  ipcRenderer.on(`editator:${name}`, handler)
  return () => ipcRenderer.removeListener(`editator:${name}`, handler)
}

contextBridge.exposeInMainWorld('editator', {
  version: 5,
  ...Object.fromEntries(names.map((name) => [name, call(name)])),
  onOpen: on('open'),
  onTranscribing: on('transcribing'),
  onRequest: on('request'),
  onProxy: on('proxy'),
  onChat: on('chat'),
  onPacking: on('packing'),
})
