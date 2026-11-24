const { app, BrowserWindow, shell, session, ipcMain } = require('electron');
const path = require('path');

const MECA_HOME = 'https://www.mecabricks.com/';
const MECA_PARTITION = 'persist:mecabricks'; // separate, persistent cookie jar for the Mecabricks session
let mecaWin = null;

const isMecabricks = (u) => {
  try { const h = new URL(u).hostname; return h === 'mecabricks.com' || h.endsWith('.mecabricks.com'); } catch { return false; }
};

function openMecabricks(url = MECA_HOME) {
  const target = isMecabricks(url) ? url : MECA_HOME;
  if (mecaWin && !mecaWin.isDestroyed()) { mecaWin.loadURL(target); mecaWin.focus(); return mecaWin; }
  mecaWin = new BrowserWindow({
    width: 1100, height: 800, title: 'Mecabricks – sign in',
    autoHideMenuBar: true,
    webPreferences: { partition: MECA_PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Stay on Mecabricks; send any other link to the normal browser.
  mecaWin.webContents.setWindowOpenHandler(({ url: u }) => {
    if (isMecabricks(u)) return { action: 'allow' };
    if (/^https?:/i.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  mecaWin.webContents.on('will-navigate', (e, u) => {
    if (!isMecabricks(u)) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); }
  });
  mecaWin.loadURL(target);
  return mecaWin;
}

async function mecaStatus() {
  const cookies = await session.fromPartition(MECA_PARTITION).cookies.get({});
  const mine = cookies.filter((c) => isMecabricks(`https://${c.domain.replace(/^\./, '')}`));
  // We can't know which cookie means "logged in" without Mecabricks docs, so report "has a stored session".
  return { hasSession: mine.length > 0, cookieCount: mine.length };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 800, minWidth: 420, title: 'BrickPull', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  ipcMain.handle('meca:connect', () => { openMecabricks(MECA_HOME); return true; });
  ipcMain.handle('meca:open', (_e, url) => { openMecabricks(typeof url === 'string' ? url : MECA_HOME); return true; });
  ipcMain.handle('meca:status', () => mecaStatus());
  ipcMain.handle('meca:disconnect', async () => {
    await session.fromPartition(MECA_PARTITION).clearStorageData();
    if (mecaWin && !mecaWin.isDestroyed()) mecaWin.close();
    return true;
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
