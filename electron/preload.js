const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getBridgeStatus: () => ipcRenderer.invoke('innertube:status'),
  searchYouTube: (query, limit) => ipcRenderer.invoke('innertube:search', query, limit),
  resolveYouTubeStream: (videoId) => ipcRenderer.invoke('innertube:resolve', videoId),
});
