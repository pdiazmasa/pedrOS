const { contextBridge, ipcRenderer } = require('electron')

const call = (name) => (...args) => ipcRenderer.invoke(`editator:${name}`, ...args)
const names = ['pickFolder', 'pickFiles', 'list', 'stat', 'read', 'saveProject', 'findProject', 'startExport', 'writeExport', 'endExport', 'show', 'pending']

contextBridge.exposeInMainWorld('editator', {
  version: 1,
  ...Object.fromEntries(names.map((name) => [name, call(name)])),
  onOpen: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('editator:open', handler)
    return () => ipcRenderer.removeListener('editator:open', handler)
  },
})
