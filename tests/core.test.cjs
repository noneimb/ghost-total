"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { audit, parseCSV, cents } = require("../audit.js");

test("CSV preserves quoted data, literal formula text, and empty last fields", () => {
  const csv = '\uFEFF sku ,notes, cost\r\n"001","line 1\r\n\r\nline ""2"", ok",-1\r' +
    '"=SUM(1,2)",+A1,0\n@name,-B2,\r\n  padded  ,"",3';
  assert.deepEqual(parseCSV(csv), {
    head: ["sku", "notes", "cost"],
    rows: [
      ["001", 'line 1\r\n\r\nline "2", ok', "-1"],
      ["=SUM(1,2)", "+A1", "0"],
      ["@name", "-B2", ""],
      ["  padded  ", "", "3"],
    ],
  });
  for (const ending of ["", "\r", "\n", "\r\n"]) {
    assert.deepEqual(parseCSV("a,b\n," + ending).rows, [["", ""]]);
  }
});

test("CSV rejects malformed records, including empty physical lines", () => {
  for (const bad of ['"a,b', 'a,"b', 'a"b,c', '"a"x,b', 'a, "b"']) {
    assert.throws(() => parseCSV('a,b\n"two\nlines",ok\n' + bad), /quote.*record 3/i);
  }
  for (const bad of ["a", "a,b,c", "\n", "\r\n", "   "]) {
    assert.throws(() => parseCSV("a,b\r\nx,y\r\n" + bad), /width.*record 3/i);
  }
  assert.throws(() => parseCSV("a,b\n\nx,y"), /width.*record 2/i);
  for (const bad of ["", "a,b\n", "a\n1", "a, \nx,y", "a, a\nx,y", "a,b\nx,\0"]) {
    assert.throws(() => parseCSV(bad));
  }
});

test("CSV limits admit 64 columns, 30,000 records and a million ASCII bytes", () => {
  const wide = n => Array.from({length: n}, (_, i) => "K" + i).join(",");
  assert.equal(parseCSV(wide(64) + "\n" + wide(64)).head.length, 64);
  assert.throws(() => parseCSV(wide(65) + "\n" + wide(65)), /64/);
  assert.throws(() => parseCSV("a,b\n" + "1,2\n".repeat(30001)), /30,000/);
  const large = "a,b\nx," + "y".repeat(999994);
  assert.equal(parseCSV(large).rows[0][1].length, 999994);
  assert.throws(() => parseCSV(large + "y"), /1 MB/);
  assert.throws(() => parseCSV("a,b\nx," + "茶".repeat(400000)), /1 MB/);
  assert.throws(() => parseCSV("\uFEFF" + large), /1 MB/);
});

test("amounts use exact signed cents and reject ambiguous formats", () => {
  for (const [raw, expected] of [
    [" -0.01 ", -1n], ["-00.0", 0n], ["001.2", 120n], ["-45", -4500n],
    ["9007199254740993.09", 900719925474099309n],
    ["-99999999999999999999.99", -(10n ** 22n - 1n)],
  ]) assert.equal(cents(raw, 0), expected);
  for (const raw of ["", " ", "+1", ".25", "1.", "5.009", "1,000", "$4.00",
    "2e2", "(3)", "NaN", "Infinity", "=2+2", "1".repeat(21)]) {
    assert.throws(() => cents(raw, 4), /sales record 6/, raw);
  }
  // An unmatched record with an invalid amount still invalidates an inner join.
  const left = parseCSV("id,price\nA,30\nB,=3+4");
  assert.throws(() => audit(left, parseCSV("id,x\nA,z"), [0], [0], 1, false), /sales record 3/);
});

test("equal and opposite errors still count toward exposure", () => {
  const sale = parseCSV("sku,price\nA,-3\nB,-3\nC,4\nD,0");
  const look = parseCSV("sku,x\nA,a\nA,b\nC,c\nD,d\nD,e");
  const result = audit(sale, look, [0], [0], 1, false);
  assert.equal(result.before, -200n);
  assert.equal(result.after, -200n);
  assert.equal(result.exposure, 600n);
  assert.equal(result.added, -300n);
  assert.equal(result.lost, -300n);
  assert.deepEqual(result.flags.map(f => [f.record, f.delta]), [[2, -300n], [3, 300n], [5, 0n]]);
});

test("a 900 million row join is counted without expanding it", () => {
  const table = parseCSV("sku,price\n" + "A,-99999999999999999999.99\n".repeat(30000));
  const result = audit(table, table, [0], [0], 1, false);
  const amount = -(10n ** 22n - 1n);
  assert.equal(result.out, 900000000);
  assert.equal(result.before, 30000n * amount);
  assert.equal(result.after, 900000000n * amount);
  assert.equal(result.exposure, result.before - result.after);
  assert.equal(result.flags.length, 30000);
  assert.deepEqual(result.flags.at(-1).first, [2, 3, 4]);
  assert.equal(result.flags.at(-1).record, 30001);
});

// Reference implementation for small tables. Compare each pair of raw columns
// directly and actually emit each joined row. The amounts were generated in cents.
function expand(sales, lookup, keepMissing) {
  const output = [], flags = [];
  let before = 0n, missing = 0, added = 0n, lost = 0n, exposure = 0n;
  for (const [i, { region, sku, value }] of sales.entries()) {
    before += value;
    const matches = [];
    for (const [j, [code, area]] of lookup.entries()) {
      if (region.trim() && sku.trim() && region === area && sku === code) matches.push(j + 2);
    }
    if (!matches.length) {
      missing++;
      if (keepMissing) output.push(value);
      else lost += value;
    }
    let delta = !matches.length && !keepMissing ? -value : 0n;
    for (const j of matches) {
      output.push(value);
      if (j !== matches[0]) { added += value; delta += value; }
    }
    if (matches.length === 1) continue;
    const size = delta < 0n ? -delta : delta;
    exposure += size;
    flags.push({
      record: i + 2, key: region.trim() && sku.trim() ? JSON.stringify([region, sku]) : null,
      count: matches.length, first: matches.slice(0, 3), value, delta, size,
    });
  }
  flags.sort((a, b) => Number(b.size - a.size) || a.record - b.record);
  const after = output.reduce((sum, amount) => sum + amount, 0n);
  return { before, after, out: output.length, missing, added, lost, exposure, flags };
}

test("seeded two-column LEFT and INNER joins agree with explicit expansion", () => {
  let state = 0x5ca1ab1e;
  const rnd = n => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * n);
  };
  const keys = [
    ["a", "01"], ["A", "01"], ["a ", "01"], ["a", "1"], ["a", " 01"],
    ["a|b", "c"], ["a", "b|c"], ["", "01"], [" \t", "01"], ["a", "\u00a0"],
    ["x,y", 'q"u'], ["=1+1", "@sku"], ["中", "x\ny"], ["__proto__", "null"],
  ];
  for (let trial = 0; trial < 100; trial++) {
    const lookup = Array.from({length: 1 + rnd(36)}, () => {
      const [region, sku] = keys[rnd(keys.length)];
      return [sku, region];
    });
    const sales = keys.concat(keys.slice(0, rnd(keys.length))).map(([region, sku]) => ({
      region, sku, value: BigInt(rnd(20001) - 10000),
    }));
    const rows = sales.map(({region, sku, value}) => {
      const abs = value < 0n ? -value : value;
      const amount = (value < 0n ? "-" : "") + (abs / 100n) + "." + String(abs % 100n).padStart(2, "0");
      return [region, amount, sku];
    });
    for (const keep of [false, true]) {
      const actual = audit({rows}, {rows: lookup}, [0, 2], [1, 0], 1, keep);
      assert.deepEqual(actual, expand(sales, lookup, keep), "trial " + trial + ", keepMissing " + keep);
    }
  }
});
