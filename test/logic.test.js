import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// pdf.js in Node: use the legacy build and point the fake worker at the real file.
vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: 'file://' + resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'),
}));

import { loadPdf, findSetCandidates, extractElements, pairQuantities } from '../src/pdf.js';
import { toRow, mergeRows } from '../src/rebrickable.js';
import { toCsv, toLdr, toXlsx, mecabricksLink } from '../src/exporters.js';

const fixture = () => {
  const buf = readFileSync('test/fixtures/75192-sample.pdf');
  return loadPdf({ arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
};

describe('pdf', () => {
  it('finds the set number, ignoring years and 7-digit booklet numbers', async () => {
    const pdf = await fixture();
    const c = await findSetCandidates(pdf, '75192-sample.pdf');
    expect(c[0]).toBe('75192');
    expect(c).not.toContain('2017');
  });
  it('pairs quantities with element IDs and ignores step-page callouts', async () => {
    const pdf = await fixture();
    const { elements, method } = await extractElements(pdf);
    expect(method).toBe('text');
    const m = Object.fromEntries(elements.map((e) => [e.elementId, e.qty]));
    expect(m).toEqual({ 4211398: 2, 4107783: 1, 4558597: 4, 6003226: 3, 4211421: 12, 4623322: 1, 4521930: 6, 6007021: 2 });
  });
  it('handles combined "3x 4211398" tokens', () => {
    expect(pairQuantities([{ s: '3x 4211398', x: 0, y: 0 }])).toEqual([{ qty: 3, elementId: '4211398' }]);
  });
});

describe('rows + exports', () => {
  const part = { part_num: '3001', name: 'Brick 2 x 4', external_ids: { LDraw: ['3001'] }, part_img_url: '' };
  const color = { id: 4, name: 'Red', rgb: 'C91A09', external_ids: { LDraw: { ext_ids: [4] } } };
  it('normalises Rebrickable data and flags missing LDraw ids', () => {
    expect(toRow(part, color, 3).ldraw).toBe('3001');
    const r = toRow({ part_num: '99999', name: 'X' }, color, 1);
    expect(r.ldraw).toBe('99999');
    expect(r.ldrawGuess).toBe(true);
  });
  it('merges duplicate part/colour lines', () => {
    const rows = mergeRows([toRow(part, color, 2), toRow(part, color, 5)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].qty).toBe(7);
  });
  it('writes CSV, LDraw and XLSX', async () => {
    const rows = mergeRows([toRow(part, color, 2), toRow({ ...part, part_num: '3626bpr0001', name: 'Minifig head', external_ids: { LDraw: ['3626bp01'] } }, color, 1)]);
    const csv = toCsv(rows, 'https://example.com/?q={ldraw}');
    expect(csv).toContain('"3626bp01"');
    expect(csv).toContain('https://example.com/?q=3001');
    const ldr = toLdr(rows);
    expect(ldr).toContain('1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat');
    const xlsx = await toXlsx(rows, '');
    expect(xlsx.size).toBeGreaterThan(3000);
    expect(mecabricksLink('', '3001')).toBe('');
  });
});
