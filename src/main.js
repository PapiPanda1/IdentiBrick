import { loadPdf, findSetCandidates, extractElements } from './pdf.js';
import { getSetParts, getSetInfo, resolveElements } from './rebrickable.js';
import { toCsv, toXlsx, toLdr, saveFile, mecabricksLink } from './exporters.js';
import * as meca from './mecabricks.js';

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

let pdf = null;
let pdfName = '';
let detected = { top: '', alts: [] };
let current = { title: 'Parts', rows: [] };

const setStatus = (msg, err = false) => { $('status').textContent = msg; $('status').classList.toggle('err', err); };
const setBar = (v) => { $('bar').hidden = v == null; if (v != null) $('bar').value = v; };

// ---------- settings ----------
function loadSettings() {
  $('apiKey').value = store.get('rbKey');
  $('mecaTpl').value = store.get('mecaTpl');
  $('incSpares').checked = store.get('spares', '1') === '1';
}
async function refreshMeca() {
  const s = await meca.getStatus().catch(() => ({ connected: false, detail: 'Status unavailable.' }));
  const p = meca.platform();
  $('mecaStatus').textContent = (s.connected ? '✓ ' : '') + s.detail;
  $('mecaConnect').textContent = s.connected ? 'Open Mecabricks' : 'Sign in to Mecabricks';
  $('mecaDone').hidden = p === 'desktop' || s.connected; // desktop detects the session itself
  $('mecaOut').hidden = !s.connected;
}
$('mecaConnect').onclick = async () => { await meca.connect(); if (meca.platform() === 'desktop') setTimeout(refreshMeca, 1500); };
$('mecaDone').onclick = () => { meca.markConnected(true); refreshMeca(); };
$('mecaOut').onclick = async () => { await meca.disconnect(); refreshMeca(); };
// On desktop, re-check when the user comes back from the sign-in window.
window.addEventListener('focus', () => { if ($('settings').open) refreshMeca(); });

$('settingsBtn').onclick = () => { loadSettings(); refreshMeca(); $('settings').showModal(); };
$('saveSettings').onclick = () => {
  store.set('rbKey', $('apiKey').value.trim());
  store.set('mecaTpl', $('mecaTpl').value.trim());
  store.set('spares', $('incSpares').checked ? '1' : '0');
  if (current.rows.length) render();
};
loadSettings();

// ---------- PDF picking ----------
async function pickFile(file) {
  if (!file) return;
  setStatus('Opening PDF…');
  try {
    pdf = await loadPdf(file);
    pdfName = file.name;
    $('drop').classList.add('has');
    $('dropText').textContent = `${file.name} · ${pdf.numPages} pages`;
    const cands = await findSetCandidates(pdf, file.name);
    detected = { top: cands[0] || '', alts: cands.slice(1) };
    if (cands.length) $('setNum').value = cands[0];
    setStatus(cands.length ? `Detected set number ${cands[0]}. Check it, then build the list.` : 'Couldn’t spot a set number — type it in, or just build from the PDF.');
  } catch (e) {
    pdf = null;
    setStatus(`Couldn’t read that PDF: ${e.message}`, true);
  }
}
$('file').onchange = (e) => pickFile(e.target.files[0]);
['dragover', 'dragenter'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => $('drop').addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.remove('over'); }));
$('drop').addEventListener('drop', (e) => pickFile(e.dataTransfer.files[0]));

// ---------- build ----------
$('go').onclick = async () => {
  const key = store.get('rbKey');
  if (!key) { $('settingsBtn').click(); setStatus('Add your Rebrickable API key first (free).', true); return; }
  const typed = $('setNum').value.trim().replace(/[^\d-]/g, '');
  if (!typed && !pdf) { setStatus('Choose a PDF or type a set number.', true); return; }

  $('go').disabled = true;
  $('results').hidden = true;
  setBar(0);
  try {
    let result = null;
    let note = '';
    // Only fall back to the other detected numbers if the user hasn't changed the auto-filled one.
    const alts = typed && typed === detected.top ? detected.alts : [];
    const tries = [typed, ...alts].filter(Boolean);
    for (const [i, num] of tries.entries()) {
      setStatus(`Looking up set ${num} on Rebrickable…`);
      result = await getSetParts(num, key, (m) => setStatus(m));
      if (result) {
        const info = await getSetInfo(num, key).catch(() => null);
        current.title = info?.name ? `${result.setNum} ${info.name}` : result.setNum;
        $('setNum').value = num;
        note = i > 0 ? `Used alternative set number ${num}.` : '';
        break;
      }
    }

    if (!result && pdf) {
      setStatus('Set not found — reading element IDs from the PDF instead…');
      const { elements, method } = await extractElements(pdf, (m, p) => { setStatus(m); setBar(p); });
      if (!elements.length) throw new Error('No element IDs found in the PDF. Try entering the set number.');
      setBar(0);
      const out = await resolveElements(elements, key, (m) => { setStatus(m); setBar(0); });
      result = { setNum: pdfName.replace(/\.pdf$/i, ''), rows: out.rows };
      current.title = result.setNum;
      note = `Built from the PDF (${method === 'ocr' ? 'OCR' : 'text layer'}) — quantities are best-effort, double-check against the booklet.`;
      if (out.missing.length) note += ` ${out.missing.length} element ID(s) weren’t found on Rebrickable: ${out.missing.slice(0, 8).join(', ')}${out.missing.length > 8 ? '…' : ''}.`;
    }
    if (!result) throw new Error(`Set ${typed || ''} wasn’t found on Rebrickable. Check the number or load the PDF.`);

    current.rows = result.rows;
    current.note = note;
    render();
    setStatus('');
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    setBar(null);
    $('go').disabled = false;
  }
};
// ---------- results ----------
const visibleRows = () => (store.get('spares', '1') === '1' ? current.rows : current.rows.filter((r) => !r.spare));

function render() {
  const rows = visibleRows();
  const q = $('filter').value.trim().toLowerCase();
  const shown = q ? rows.filter((r) => `${r.ldraw} ${r.partNum} ${r.name} ${r.colorName}`.toLowerCase().includes(q)) : rows;
  const total = rows.reduce((s, r) => s + r.qty, 0);
  $('resTitle').textContent = current.title;
  $('resMeta').textContent = `${total} pieces · ${rows.length} unique part/color lines`;
  $('rows').replaceChildren(...shown.map(rowEl));
  const guesses = rows.filter((r) => r.ldrawGuess).length;
  const warn = [current.note, guesses ? `${guesses} line(s) have no LDraw number on Rebrickable; the Rebrickable part number is shown (marked *) and usually matches.` : ''].filter(Boolean).join(' ');
  $('warn').hidden = !warn;
  $('warn').textContent = warn;
  $('results').hidden = false;
}

function rowEl(r) {
  const tr = document.createElement('tr');
  const td = (html, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (html instanceof Node) c.append(html); else c.textContent = html; tr.append(c); return c; };
  const img = document.createElement('img');
  if (r.imgUrl) { img.src = r.imgUrl; img.alt = ''; img.width = 36; img.height = 36; img.loading = 'lazy'; }
  td(img);
  td(r.ldraw + (r.ldrawGuess ? '*' : ''), 'mono' + (r.ldrawGuess ? ' guess' : ''));
  td(r.name + (r.spare ? ' (spare)' : ''));
  const colorCell = td('');
  const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = r.rgb;
  colorCell.append(sw, r.colorName);
  td(String(r.qty), 'num');
  const act = document.createElement('button');
  act.textContent = 'Mecabricks';
  act.onclick = () => openMecabricks(r.ldraw, act);
  td(act);
  return tr;
}

async function openMecabricks(ldraw, btn) {
  const tpl = store.get('mecaTpl');
  const link = mecabricksLink(tpl, ldraw);
  if (link) { await meca.openPage(link); return; }
  try { await navigator.clipboard.writeText(ldraw); btn.textContent = `Copied ${ldraw}`; setTimeout(() => (btn.textContent = 'Mecabricks'), 2500); } catch { /* clipboard blocked */ }
  await meca.openPage();
}

$('filter').oninput = render;

document.querySelectorAll('[data-exp]').forEach((b) => {
  b.onclick = async () => {
    const rows = visibleRows();
    const tpl = store.get('mecaTpl');
    const base = current.title.replace(/[^\w.-]+/g, '_');
    try {
      if (b.dataset.exp === 'csv') await saveFile(`${base}_parts.csv`, toCsv(rows, tpl), 'text/csv');
      if (b.dataset.exp === 'xlsx') await saveFile(`${base}_parts.xlsx`, await toXlsx(rows, tpl, current.title));
      if (b.dataset.exp === 'ldr') await saveFile(`${base}_parts-bin.ldr`, toLdr(rows, current.title), 'text/plain');
    } catch (e) { setStatus(`Couldn’t save: ${e.message}`, true); }
  };
});
