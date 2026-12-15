const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('orbit', {
  call: (op, p) => ipcRenderer.invoke('orbit', op, p),
  microphone: (guild, id, pcm) => ipcRenderer.send('microphone', guild, id, pcm),
  quiet: (guild, id, all) => ipcRenderer.send('quiet', guild, id, all),
  listen: (cb) => ipcRenderer.on('update', (_e, event, data) => cb(event, data)),
})
