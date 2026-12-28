const { contextBridge, ipcRenderer } = require('electron');
const call = (channel, text) => {
  const result = ipcRenderer.sendSync(channel, text);
  if (result.error) throw new Error(result.error);
  return result.text;
};
contextBridge.exposeInMainWorld('desktop', { path: call('data:path'), read: () => call('data:read'), write: text => call('data:write', text) });
