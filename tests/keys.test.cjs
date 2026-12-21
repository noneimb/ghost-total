"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {audit, parseCSV, candidate} = require("../audit.js");

test("a missing $840 sale exactly masks another one posted twice", () => {
  const l = parseCSV("Code,Item ID,Net\nMUG,007,840\nPOT,012,840\nDESK,103,345.50\nBOOK,206,-25.90");
  const r = parseCSV("Item ID,Code\n007,MUG\n102,MUG\n012,PLANTER\n103,DESK\n206,BOOK");
  const inner = audit(l,r,[0],[1],2,false);
  assert.equal(inner.out, 4);
  assert.equal(inner.after, 199960n);
  assert.equal(inner.before, inner.after);
  assert.equal(inner.exposure, 168000n);
  assert.deepEqual(inner.flags.map(x => x.delta),[84000n,-84000n]);
  assert.equal(candidate(l,r,2),"Item ID");
  const fixed = audit(l,r,[1],[0],2,false);
  assert.equal(fixed.exposure,0n);
  assert.equal(fixed.flags.length,0);
  const outer = audit(l,r,[0],[1],2,true);
  assert.equal(outer.out,5);
  assert.equal(outer.after,283960n);
  assert.equal(outer.missing,1);
});

test("suggestions require complete coverage, unique lookup matches and identical headings", () => {
  const l = parseCSV("x,price\n01,1\n01,2\n02,3");
  for (const body of ["x,price\n01,1\n01,2\n02,3","x,price\n01,1\n2,2\n03,3",
      "X,price\n01,1\n02,2\n03,3","x,price\n01,1\n03,2\n04,3"]) {
    assert.equal(candidate(l,parseCSV(body),1),undefined);
  }
  assert.equal(candidate(l,parseCSV("x,price\n01,0\n02,2"),1),"x");
  assert.equal(candidate(parseCSV("x,price\n ,1"),parseCSV("x,price\n ,1"),1),undefined);
});
