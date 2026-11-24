const { app, BrowserWindow } = require('electron');
const path = require('path');
app.disableHardwareAcceleration();
process.argv.push('--no-sandbox');
// run the real main process handlers
require('../electron/main.cjs');
app.whenReady().then(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  const win = BrowserWindow.getAllWindows()[0];
  const out = await win.webContents.executeJavaScript(`(async () => {
    const m = window.brickpull?.mecabricks;
    const before = await m.status();
    await document.getElementById('settingsBtn').click();
    await new Promise(r => setTimeout(r, 600));
    return { bridge: !!m, before, uiStatus: document.getElementById('mecaStatus').textContent,
      connectLabel: document.getElementById('mecaConnect').textContent,
      doneHidden: document.getElementById('mecaDone').hidden, outHidden: document.getElementById('mecaOut').hidden,
      leaked: typeof window.require };
  })()`);
  console.log(JSON.stringify(out));
  const img = await win.webContents.capturePage();
  require('fs').writeFileSync('/tmp/meca-settings.png', img.toPNG());
  app.quit();
});
