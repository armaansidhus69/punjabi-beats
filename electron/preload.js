const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  resolveYouTubeStream: (videoId) => ipcRenderer.invoke('innertube:resolve', videoId),
});
