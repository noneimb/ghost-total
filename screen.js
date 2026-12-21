"use strict";
const el = id => document.getElementById(id);
const show = (id, value) => { el(id).textContent = value; };
const example = [
  "Code,Item ID,Net\nMUG,007,840\nPOT,012,840\nDESK,103,345.50\nBOOK,206,-25.90",
  "Code,Item ID,Department\nMUG,007,Kitchen\nMUG,102,Outdoors\nPLANTER,012,Garden\nDESK,103,Office\nBOOK,206,Books"
];
let left, right, findings, generation = 0;
function select(id, names, pos, optional = false) {
  const box = el(id);
  box.replaceChildren(...names.map((s, i) => new Option(s, i)));
  if (optional) box.prepend(new Option("None", -1));
  box.value = pos;
}
function format(n) {
  const raw = (n < 0n ? -n : n).toString().padStart(3,"0");
  const whole = BigInt(raw.slice(0,-2)).toLocaleString("en-US");
  return (n < 0n ? "−" : "") + whole + "." + raw.slice(-2);
}
function invalidate(message = "") {
  findings = null;
  el("report").hidden = true;
  show("error",message);
  document.querySelector("tbody").replaceChildren();
}
function columns(id) {
  const values = [id,id+"2"].map(x => Number(el(x).value));
  requireThat(values[0] !== values[1], "Select two different keys on each side.");
  return values.filter(x => x >= 0);
}
function render() {
  invalidate();
  if (!left || !right) return;
  try {
    const a = columns("a"), b = columns("b"), amount = Number(el("money").value);
    requireThat(a.length === b.length, "Select a second key in both files or neither.");
    requireThat(!a.includes(amount), "The amount must differ from the sales keys.");
    const mode = el("mode").value, currency = el("unit").value;
    const result = audit(left,right,a,b,amount,mode === "left");
    const {flags,before,after,exposure,missing,out} = result;
    const label = flags.length + (flags.length === 1 ? " sale needs review" : " sales need review");
    show("title", flags.length ? label : "Each sale matches once");
    el("report").className = flags.length ? "warn" : "";
    show("meta",currency+" / "+left.rows.length+" sales → "+out.toLocaleString("en-US")+" merged rows");
    show("before",format(before)); show("after",format(after));
    show("net",format(after-before)); show("gross",format(exposure));
    const repeated = flags.length - missing;
    const action = mode === "left" ? "kept without a match" : "dropped";
    const cancel = before === after && exposure > 0n ? "Opposite changes cancel exactly. " : "";
    show("note",cancel + repeated+" repeated, "+missing+" "+action+". Absolute change counts both directions.");
    const limit = Math.min(50,flags.length);
    show("list", flags.length ? "Showing "+limit+" of "+flags.length+" exceptions" : "No exceptions");
    document.querySelector(".scroll").hidden = !flags.length;
    const body = document.querySelector("tbody");
    for (const f of flags.slice(0,limit)) {
      const row = body.insertRow();
      const refs = f.first.join(", ") + (f.count > 3 ? " …" : "");
      for (const v of [f.record,f.key ?? "Blank",f.count,refs || "—",format(f.value),format(f.delta)])
        row.insertCell().textContent = v;
    }
    const field = flags.length && candidate(left,right,amount);
    show("hint",field ? "Try “"+field+"” alone on both sides. Each sale matches once. Verify the field’s meaning." :
      "Check the meaning of each key. A repeat can be intentional when an item ships in parts.");
    const keys = [a.map(i => left.head[i]),b.map(i => right.head[i])];
    findings = {mode,currency,keys,amount:left.head[amount],unit:"hundredths",rows:left.rows.length,...result};
    el("report").hidden = false;
  } catch (e) { invalidate(e.message); }
}

async function loadFiles(demo) {
  const token = ++generation;
  left = right = null;
  invalidate();
  const ids = ["sales","ref"];
  if (demo) ids.forEach(id => { el(id).value = ""; });
  const files = ids.map(id => el(id).files[0]);
  for (const box of document.querySelectorAll("select")) box.disabled = true;
  show("status","Choose both files to check your own data.");
  if (!demo && !files.every(Boolean)) return;
  try {
    const inputs = demo ? example : await Promise.all(files.map(async file => {
      requireThat(file.size <= 1_000_000, "Each file must be at most 1 MB.");
      return new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    }));
    if (token !== generation) return;
    const parsed = inputs.map((s,i) => {
      try { return parseCSV(s); }
      catch(e) { throw new Error((i ? "Reference" : "Sales") + " file. " + e.message); }
    });
    [left,right] = parsed;
    for (const [k,t] of [["a",left],["b",right]]) {
      select(k,t.head,0); select(k+"2",t.head,-1,true);
    }
    select("money",left.head,left.head.length-1);
    el("mode").value = "inner";
    if (demo) el("unit").value = "USD";
    for (const box of document.querySelectorAll("select")) box.disabled = false;
    show("status",demo ? "Example with fictional sales" : "Your files. Check the keys, amount and currency.");
    render();
  } catch (e) { if (token === generation) invalidate(e.message); }
}
el("save").onclick = () => {
  if (!findings) return;
  const data = JSON.stringify(findings, (_,v) => typeof v === "bigint" ? String(v) : v, 2);
  const a = document.createElement("a");
  a.download = "merge-check.json";
  a.href = URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
};
document.querySelectorAll("input").forEach(box => { box.onchange = () => loadFiles(false); });
document.querySelectorAll("select").forEach(box => { box.onchange = render; });
el("sample").onclick = () => loadFiles(true);
loadFiles(true);
