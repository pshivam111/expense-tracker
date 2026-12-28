// Desktop app: shows index.html in its own window and keeps the data file in the data folder.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'data');
const file = path.join(dir, 'classifications.json');

ipcMain.on('data:read', e => {
  try { e.returnValue = { text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '' }; }
  catch (err) { e.returnValue = { error: err.message }; }
});
// Write beside the file first, so a crash can't leave it half written.
ipcMain.on('data:write', (e, text) => {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', text);
    fs.renameSync(file + '.tmp', file);
    e.returnValue = {};
  } catch (err) { e.returnValue = { error: err.message }; }
});

function open() {
  const win = new BrowserWindow({ width: 1000, height: 800, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), spellcheck: false } });
  // The app only ever shows its own page.
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile('index.html');
}

// One window only, so two copies can't overwrite each other's data.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.whenReady().then(open);
  app.on('second-instance', () => { const [win] = BrowserWindow.getAllWindows(); if (win) win.focus(); });
  app.on('window-all-closed', () => app.quit());
}
