// Desktop app: shows index.html in its own window and keeps the data file in the data folder.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

// Data goes in the project's data/ folder, which git ignores. A .exe unpacks itself to a temporary place, so it
// looks for the project around the .exe file (dist/ sits inside it), and otherwise uses Documents/Expense Tracker.
function dataFolder() {
  if (!app.isPackaged) return path.join(__dirname, 'data');
  const start = process.env.PORTABLE_EXECUTABLE_DIR;
  for (const folder of start ? [start, path.dirname(start)] : []) {
    try {
      if (JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).name === 'expense-tracker') return path.join(folder, 'data');
    } catch (e) {}
  }
  return path.join(app.getPath('documents'), 'Expense Tracker');
}
const dir = dataFolder();
const file = path.join(dir, 'classifications.json');

ipcMain.on('data:path', e => { e.returnValue = { text: file }; });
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
  const win = new BrowserWindow({ width: 1000, height: 800, backgroundColor: '#1b1d22', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), spellcheck: false } });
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
