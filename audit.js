"use strict";

function requireThat(condition, reason) {
  if (!condition) throw new Error(reason);
}

// Count records rather than lines. A field in quotes can contain line breaks.
function parseCSV(input) {
  const text = input.replace(/^\uFEFF/, "");
  requireThat(new TextEncoder().encode(input).length <= 1_000_000, "Use a CSV of at most 1 MB.");
  requireThat(!text.includes("\0"), "Found a null character. Export as UTF-8 CSV.");
  const grid = [];
  let row = [], field = "", quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      requireThat(ch !== undefined, "Unclosed quote at record " + (grid.length + 1));
      if (ch !== '"') field += ch;
      else if (text[i+1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === "," || ch === "\r" || ch === "\n" || ch === undefined) {
      if (!row.length && !field && !closed && ch === undefined) break;
      row.push(field);
      field = "";
      closed = false;
      requireThat(row.length <= 64, "More than 64 columns.");
      if (ch === ",") continue;
      if (ch === "\r" && text[i+1] === "\n") i++;
      requireThat(!grid.length || row.length === grid[0].length, "Wrong width at record " + (grid.length + 1));
      grid.push(row);
      requireThat(grid.length <= 30001, "More than 30,000 data records.");
      row = [];
    } else if (ch === '"' && !field && !closed) {
      quoted = true;
    } else {
      requireThat(!closed && ch !== '"', "Unexpected text or quote at record " + (grid.length + 1));
      field += ch;
    }
  }
  requireThat(grid.length >= 2, "Include headers and at least one data record.");
  const head = grid.shift().map(x => x.trim());
  requireThat(head.length > 1, "Use comma-separated fields with at least two columns.");
  requireThat(head.every(x => x && x.length <= 100), "Give each column a name of 1–100 characters.");
  requireThat(new Set(head).size === head.length, "Duplicate column name. Rename it before checking.");
  return {head, rows:grid};
}

function cents(value, i) {
  const s = value.trim();
  requireThat(/^-?\d{1,20}(\.\d{1,2})?$/.test(s), "Check amount at sales record " + (i+2) + ". Use 1200.00 or -45.");
  const [whole, fraction = ""] = s.split(".");
  return BigInt(whole + fraction.padEnd(2, "0"));
}

// A JSON tuple separates keys even if a product code contains punctuation.
// Keep blank components unmatched, just as a missing identifier should be.
function key(row, columns) {
  const parts = columns.map(i => row[i]);
  return parts.every(p => p.trim()) ? JSON.stringify(parts) : null;
}

function indexRows(rows, columns) {
  const counts = new Map();
  rows.forEach((row,i) => {
    const k = key(row, columns);
    if (k === null) return;
    if (!counts.has(k)) counts.set(k, {count:0, first:[]});
    const group = counts.get(k);
    if (++group.count <= 3) group.first.push(i+2);
  });
  return counts;
}

function audit(left, right, a, b, amount, keepMissing) {
  const index = indexRows(right.rows, b);
  const flags = [];
  let before = 0n, after = 0n, added = 0n, lost = 0n, exposure = 0n, out = 0, missing = 0;
  left.rows.forEach((row, i) => {
    const k = key(row, a);
    const {count,first} = index.get(k) || {count:0, first:[]};
    const copies = count || (keepMissing ? 1 : 0);
    const value = cents(row[amount], i);
    const delta = value * BigInt(copies - 1);
    out += copies;
    before += value;
    after += value * BigInt(copies);
    if (!count) { missing++; lost -= delta; }
    if (count > 1) added += delta;
    const size = delta < 0n ? -delta : delta;
    exposure += size;
    if (count !== 1) flags.push({record:i+2, key:k, count, first, value, delta, size});
  });
  flags.sort((x,y) => x.size === y.size ? x.record - y.record : x.size > y.size ? -1 : 1);
  return {before, after, out, missing, added, lost, exposure, flags};
}

// A key with perfect coverage is a lead. Only the user knows what the columns mean.
function candidate(left, right, amount) {
  for (const [i,name] of left.head.entries()) {
    const j = right.head.indexOf(name);
    if (i === amount || j < 0) continue;
    const groups = indexRows(right.rows,[j]);
    if (left.rows.every(s => groups.get(key(s,[i]))?.count === 1)) return name;
  }
}
if (typeof module !== "undefined") module.exports = {audit, parseCSV, key, cents, candidate};
