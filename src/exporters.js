// CSV / XLSX / LDraw exports + saving that works in the browser, Electron and the Android WebView.
import ExcelJS from 'exceljs';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const mecabricksLink = (template, ldraw) => (template ? template.replaceAll('{ldraw}', encodeURIComponent(ldraw)) : '');

const HEADERS = ['LDraw #', 'Rebrickable #', 'Part name', 'Color', 'LDraw color', 'Qty', 'Spare', 'Element ID', 'Mecabricks'];

const rowValues = (r, tpl) => [r.ldraw, r.partNum, r.name, r.colorName, r.ldrawColor ?? '', r.qty, r.spare ? 'yes' : '', r.elementId, mecabricksLink(tpl, r.ldraw)];

export function toCsv(rows, tpl) {
  const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return '﻿' + [HEADERS, ...rows.map((r) => rowValues(r, tpl))].map((l) => l.map(esc).join(',')).join('\r\n');
}

export async function toXlsx(rows, tpl, title = 'Parts') {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 31));
  ws.columns = HEADERS.map((h, i) => ({ header: h, width: [10, 14, 44, 20, 12, 7, 7, 14, 40][i] }));
  rows.forEach((r) => {
    const row = ws.addRow(rowValues(r, tpl));
    row.getCell(1).numFmt = '@'; // keep LDraw numbers like 3001 / 3626bp01 as text
    const link = mecabricksLink(tpl, r.ldraw);
    if (link) row.getCell(9).value = { text: link, hyperlink: link };
  });
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: 'A1', to: 'I1' };
  const total = rows.reduce((s, r) => s + r.qty, 0);
  ws.addRow([]);
  ws.addRow(['', '', `Total pieces: ${total} (${rows.length} unique part/colour lines)`]).font = { italic: true };
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/**
 * One LDraw file with one of every part/colour laid out on a grid ("parts bin").
 * Opens in LDraw tools (LDView, Studio, Blender importers) - useful for pulling every brick type at once.
 */
export function toLdr(rows, title = 'BrickPull parts bin') {
  const lines = ['0 ' + title, '0 Name: parts-bin.ldr', '0 Author: BrickPull', '0 // One of each part/colour. Grid layout, units are LDraw units (LDU).'];
  const perRow = 10;
  const step = 120;
  rows.forEach((r, i) => {
    const col = i % perRow;
    const row = Math.floor(i / perRow);
    const color = r.ldrawColor ?? 16;
    lines.push(`0 // ${r.qty}x ${r.name} (${r.colorName})`);
    lines.push(`1 ${color} ${col * step} 0 ${row * step} 1 0 0 0 1 0 0 0 1 ${r.ldraw}.dat`);
  });
  return lines.join('\r\n') + '\r\n';
}

export async function saveFile(name, blobOrText, mime = 'text/plain') {
  const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type: mime });
  if (Capacitor.isNativePlatform()) {
    // Android WebView can't download blob: URLs, so write to cache and open the share sheet.
    const data = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title: name, files: [uri], dialogTitle: 'Save or share' });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
