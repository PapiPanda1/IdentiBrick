// Rebrickable API v3 client. Docs: https://rebrickable.com/api/v3/docs/
// Auth header: "Authorization: key <KEY>". ~1 request/second allowed, so calls are throttled.
const BASE = 'https://rebrickable.com/api/v3/lego';
const MIN_GAP_MS = 1100;
let lastCall = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(url, key) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(url, { headers: { Authorization: `key ${key}`, Accept: 'application/json' } });
    if (res.status === 429) {
      let secs = 3;
      try { secs = +(((await res.json()).detail || '').match(/(\d+)\s*second/)?.[1] || 3); } catch { /* keep default */ }
      await sleep((secs + 1) * 1000);
      continue;
    }
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) throw new Error('Rebrickable rejected the API key. Check it in Settings.');
    if (!res.ok) throw new Error(`Rebrickable error ${res.status}`);
    return res.json();
  }
  throw new Error('Rebrickable is rate-limiting requests. Wait a minute and try again.');
}

const withParams = (path, params = {}) => {
  const u = new URL(BASE + path);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
};

/** Normalise one Rebrickable part/color pair into a flat row. */
export function toRow(part, color, qty, extra = {}) {
  const ld = part?.external_ids?.LDraw;
  const ldrawColor = color?.external_ids?.LDraw?.ext_ids?.[0];
  return {
    partNum: part?.part_num ?? '',
    // Rebrickable part numbers usually equal LDraw numbers; flag when we had to assume that.
    ldraw: ld?.[0] ?? part?.part_num ?? '',
    ldrawGuess: !ld?.[0],
    name: part?.name ?? '',
    colorId: color?.id ?? -1,
    colorName: color?.name ?? '',
    ldrawColor: ldrawColor ?? null,
    rgb: color?.rgb ? `#${color.rgb}` : '#cccccc',
    qty,
    spare: !!extra.spare,
    elementId: extra.elementId ?? '',
    imgUrl: part?.part_img_url ?? '',
  };
}

/** Merge rows with the same part + colour (+ spare flag). */
export function mergeRows(rows) {
  const map = new Map();
  for (const r of rows) {
    const k = `${r.partNum}|${r.colorId}|${r.spare}`;
    const prev = map.get(k);
    if (prev) { prev.qty += r.qty; if (r.elementId && !prev.elementId.includes(r.elementId)) prev.elementId += `, ${r.elementId}`; }
    else map.set(k, { ...r });
  }
  return [...map.values()].sort((a, b) => a.colorName.localeCompare(b.colorName) || a.partNum.localeCompare(b.partNum, undefined, { numeric: true }));
}

/** Official parts list for a set number like "75192" (or "75192-1"). Returns null if the set is unknown. */
export async function getSetParts(setNum, key, onProgress = () => {}) {
  const num = /-\d+$/.test(setNum) ? setNum : `${setNum}-1`;
  let url = withParams(`/sets/${num}/parts/`, { page_size: 1000, inc_part_details: 1, inc_color_details: 1 });
  const rows = [];
  let first = true;
  while (url) {
    const data = await call(url, key);
    if (!data) return null;
    for (const r of data.results) rows.push(toRow(r.part, r.color, r.quantity, { spare: r.is_spare, elementId: r.element_id }));
    onProgress(`Loaded ${rows.length} part lines…`);
    url = data.next;
    first = false;
  }
  return first ? null : { setNum: num, rows: mergeRows(rows) };
}

export async function getSetInfo(setNum, key) {
  const num = /-\d+$/.test(setNum) ? setNum : `${setNum}-1`;
  return call(withParams(`/sets/${num}/`), key);
}

/** Resolve element IDs (from the PDF) to part + colour, one request per element. */
export async function resolveElements(elements, key, onProgress = () => {}) {
  const rows = [];
  const missing = [];
  let done = 0;
  for (const { elementId, qty } of elements) {
    const data = await call(withParams(`/elements/${elementId}/`), key);
    if (data) rows.push(toRow(data.part, data.color, qty, { elementId }));
    else missing.push(elementId);
    onProgress(`Looked up ${++done} of ${elements.length} elements…`);
  }
  return { rows: mergeRows(rows), missing };
}
