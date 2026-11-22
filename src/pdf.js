// PDF reading: set-number detection + element-ID/quantity extraction (text layer first, OCR fallback).
import * as pdfjs from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export async function loadPdf(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjs.getDocument({ data }).promise;
}

/** Text items for one page, normalised to y-down coordinates. */
export async function pageItems(pdf, pageNo) {
  const page = await pdf.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  return tc.items
    .filter((i) => i.str && i.str.trim())
    .map((i) => ({
      s: i.str.trim(),
      x: i.transform[4],
      y: vp.height - i.transform[5],
    }));
}

const isYear = (n) => n >= 1990 && n <= 2035;

/**
 * Rank possible LEGO set numbers. LEGO manuals show the set number (4-6 digits) on the cover;
 * the 7-digit number is the booklet/element ID, so it is excluded here.
 */
export async function findSetCandidates(pdf, fileName = '') {
  const score = new Map();
  const bump = (n, w) => score.set(n, (score.get(n) || 0) + w);

  for (const m of fileName.matchAll(/(?<!\d)(\d{4,6})(?!\d)/g)) {
    if (!isYear(+m[1])) bump(m[1], 50);
  }
  const pages = Math.min(3, pdf.numPages);
  for (let p = 1; p <= pages; p++) {
    const items = await pageItems(pdf, p);
    for (const it of items) {
      for (const m of it.s.matchAll(/(?<!\d)(\d{4,6})(?!\d)/g)) {
        if (isYear(+m[1])) continue;
        bump(m[1], p === 1 ? 5 : 2);
      }
    }
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 4);
}

const QTY = /^(\d{1,3})\s?[x×]$/i;
const COMBO = /^(\d{1,3})\s?[x×]\s*(\d{6,8})$/i;
const ELEMENT = /^\d{6,8}$/;

/** Pair "2x" labels with the nearest element ID on the same page. Pure function (unit-testable). */
export function pairQuantities(items) {
  const found = [];
  const qtys = [];
  const ids = [];
  for (const it of items) {
    const c = it.s.match(COMBO);
    if (c) { found.push({ qty: +c[1], elementId: c[2] }); continue; }
    const q = it.s.match(QTY);
    if (q) qtys.push({ ...it, qty: +q[1] });
    else if (ELEMENT.test(it.s)) ids.push(it);
  }
  const used = new Set();
  for (const q of qtys) {
    let best = null;
    let bestD = Infinity;
    ids.forEach((id, i) => {
      if (used.has(i)) return;
      const dx = id.x - q.x;
      const dy = id.y - q.y;
      if (dy < -15 || dy > 90 || Math.abs(dx) > 120) return; // ID sits at/below its quantity label
      const d = Math.hypot(dx, dy * 1.5);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best !== null) { used.add(best); found.push({ qty: q.qty, elementId: ids[best].s }); }
  }
  // IDs with no quantity label are shown once in the list (quantity 1).
  ids.forEach((id, i) => { if (!used.has(i)) found.push({ qty: 1, elementId: id.s, guessedQty: true }); });
  return found;
}

async function ocrItems(pdf, pageNo, worker) {
  const page = await pdf.getPage(pageNo);
  const vp = page.getViewport({ scale: 2.5 });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width;
  canvas.height = vp.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  const { data } = await worker.recognize(canvas);
  return (data.words || [])
    .filter((w) => w.text && w.confidence > 40)
    .map((w) => ({ s: w.text.trim(), x: w.bbox.x0 / 2.5, y: w.bbox.y0 / 2.5 }));
}

/**
 * Fallback path: read element IDs + quantities straight from the PDF.
 * Tries the text layer first; if the PDF has none, OCRs the last pages (where parts lists live).
 * Returns [{elementId, qty}] merged by element ID.
 */
export async function extractElements(pdf, onProgress = () => {}) {
  const total = pdf.numPages;
  const merged = new Map();
  const add = (list) => list.forEach((e) => merged.set(e.elementId, (merged.get(e.elementId) || 0) + e.qty));

  onProgress('Reading PDF text…', 0);
  let anyText = false;
  for (let p = 1; p <= total; p++) {
    const items = await pageItems(pdf, p);
    const ids = items.filter((i) => ELEMENT.test(i.s) || COMBO.test(i.s));
    if (ids.length >= 5) { anyText = true; add(pairQuantities(items)); }
    onProgress('Reading PDF text…', p / total);
  }
  if (anyText) return { elements: [...merged].map(([elementId, qty]) => ({ elementId, qty })), method: 'text' };

  onProgress('No text layer — running OCR on the parts pages…', 0);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  await worker.setParameters({ tessedit_char_whitelist: '0123456789xX×' });
  const start = Math.max(1, total - 7);
  for (let p = start; p <= total; p++) {
    const items = await ocrItems(pdf, p, worker);
    if (items.filter((i) => ELEMENT.test(i.s)).length >= 5) add(pairQuantities(items));
    onProgress('OCR on parts pages…', (p - start + 1) / (total - start + 1));
  }
  await worker.terminate();
  return { elements: [...merged].map(([elementId, qty]) => ({ elementId, qty })), method: 'ocr' };
}
