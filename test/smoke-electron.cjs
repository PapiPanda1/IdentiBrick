const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1000, height: 760, show: false });
  const logs = [];
  win.webContents.on('console-message', (_e, level, msg) => logs.push(`[${level}] ${msg}`));
  win.webContents.on('did-fail-load', (_e, code, desc) => logs.push(`LOADFAIL ${code} ${desc}`));
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  const info = await win.webContents.executeJavaScript(`({ title: document.title, hasGo: !!document.getElementById('go'), hasFile: !!document.getElementById('file') })`);
  // load the sample PDF through the real file input path + pdf.js worker
  const b64 = fs.readFileSync(path.join(__dirname, 'fixtures', '75192-sample.pdf')).toString('base64');
  const detect = await win.webContents.executeJavaScript(`(async () => {
    const bin = atob('${b64}'); const u8 = Uint8Array.from(bin, c => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([u8], '75192-sample.pdf', { type: 'application/pdf' }));
    const input = document.getElementById('file'); input.files = dt.files; input.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 2500));
    return { setNum: document.getElementById('setNum').value, status: document.getElementById('status').textContent, drop: document.getElementById('dropText').textContent };
  })()`);
  const img = await win.webContents.capturePage();
  fs.writeFileSync('/tmp/brickpull-smoke.png', img.toPNG());
  console.log(JSON.stringify({ info, detect, logs }, null, 2));
  app.quit();
});
