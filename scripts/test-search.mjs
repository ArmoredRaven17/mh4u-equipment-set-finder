// test-search.mjs — the solver held to a brute force, then run on the real data.
//   node scripts/test-search.mjs [cases] [part: 1 or 2]
//
// PART 1  Random small tables. A brute force that shares nothing with
//   search.js lists every set of five pieces for which SOME decoration
//   (and one talisman of those the made-up charm rules give) for which SOME
//   decoration placement meets the query. The solver must list exactly the same sets:
//   one too many is a wrong set, one too few is a missed set.
// PART 2  Real data. A fixed list of requests; every result is re-checked by
//   the checker, and nothing may be dropped by the guard.
import { DATA, SSEngine, SSSearch, SSGuard, SSTalisman, makeSkills, simulate, ok, done } from "./load.mjs";

const SLOTS = SSEngine.SLOTS;
// ---- a small seeded generator -------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, pick: list => list[int(0, list.length - 1)], chance: p => next() < p };
}
import { region, all, encode, withTop } from "./ranks.mjs";
// made-when strings, as build-data.mjs writes them
const MASKS = [region(1, 1), region(1, 1), region(3, 2), region(4, 0), region(7, 6), region(0, 7), region(9, 0), region(0, 8), region(10, 10),
  all(region(2, 5), region(8, 3)), region(0, 0)].map(r => encode(withTop(r)));
const TREES = [2, 3, 4, 5, 6, 7];
// Small steps (3 / 5 / 7 where the game has 10 / 15 / 20) keep the brute
// force small; the checker and the solver both read the steps from the table.
const STEPS = [-7, -5, -3, 3, 5, 7];
// X: a second generator for what was added later (the uncraftable flag), so
// the tables and queries R draws stay the ones they were.
function makeTables(R, maxActive, X) {
  const rows = [], names = {};
  let id = 0;
  for (const t of TREES) {
    const p1 = ++id, p2 = R.chance(0.6) ? ++id : p1, p3 = R.chance(0.3) ? ++id : p2;
    const n1 = R.chance(0.7) ? ++id : 0, n2 = n1 && R.chance(0.4) ? ++id : n1, n3 = n2;
    rows.push([t, n3, n2, n1, R.chance(0.15) ? 0 : p1, p2, p3]);
  }
  for (let i = 1; i <= id; i++) names[i] = "S" + i;
  const skills = makeSkills(rows, names, STEPS, maxActive || 6);
  const armor = {};
  for (const slot of SLOTS) {
    if (slot === "talisman") continue;
    armor[slot] = {};
    const n = R.int(2, 3);
    for (let id = 1; id <= n; id++) {
      const torso = slot !== "chest" && R.chance(0.15);
      const sk = [];
      if (!torso) for (const t of TREES) if (R.chance(0.4)) sk.push([t, R.pick([-3, -2, -1, 1, 1, 2, 2, 3, 4])]);
      armor[slot][id] = {
        n: `${slot}${id}`, r: 1, c: R.pick([0, 0, 0, 1, 2]), g: R.pick([0, 0, 0, 1, 2]),
        s: torso ? 0 : R.int(0, 3), sk, res: [0, 0, 0, 0, 0], d: [R.int(1, 9), R.int(10, 40)],
        k: 0, a: R.pick(MASKS), ...(torso ? { t: 1 } : {}), ...(X.chance(0.3) ? { x: 1 } : {}),
      };
    }
  }
  // Made-up charm rules, small enough that a charm gives only a handful of
  // talismans: one or two charms; one or two first-skill rows; a second
  // skill sometimes; slot rows that mostly allow one slot count.
  const rules = { charms: [] };
  for (let k = R.chance(0.2) ? 2 : 1; k > 0; k--) {
    // a row: [tree, min, max] with one or two point values
    const row = (lo, hi) => { const max = R.int(1, hi), min = Math.max(lo, max - R.int(0, 1)); return [R.pick(TREES), Math.min(min, max), max]; };
    const s1 = [row(1, 4)]; if (R.chance(0.25)) s1.push(row(0, 3));
    const s2 = R.chance(0.5) ? [row(-1, 3)] : [];
    const slots = [];
    for (let i = 0; i < 21; i++) { const r = [0, 0, 0, 0], x = R.int(0, 3); if (R.chance(0.15)) { const y = R.int(0, 3); r[x] += 60; r[y] += 40; } else r[x] = 100; slots.push(r); }
    rules.charms.push({ n: "charm" + k, s1, c2: s2.length ? R.pick([30, 100]) : 0, s2, slots });
  }
  // Each charm is found from some made-up quest level on.
  const levels = rules.charms.map(() => R.pick(MASKS));
  const talismans = SSTalisman.make(rules, skills, levels);
  armor.talisman = talismans.table;
  // Every talisman the rules give, from the simulation (load.mjs), not from talismans.js.
  const sims = rules.charms.map(c => simulate(c, talismans.pack));
  const talIds = [...new Set(sims.flatMap(m => [...m.keys()]))].sort((x, y) => x - y);
  // A talisman is available where any charm that gives it is; the stand-in
  // for "any talisman with that many slots" where any such talisman is.
  const least = list => list.reduce((a, s) => Array.from(a, (c, i) => (parseInt(c, 13) <= parseInt(s[i], 13) ? c : s[i])).join(""));
  for (const id of talIds) ok(armor.talisman[id].a === least(levels.filter((_, k) => sims[k].has(id))), `talisman ${id}: its level is not that of the charms that give it`);
  for (let s = 1; s <= 3; s++) {
    const from = levels.filter((_, k) => [...sims[k].keys()].some(id => id % 4 === s));
    if (from.length) ok(armor.talisman[talismans.pack([], s)].a === least(from), `the stand-in with ${s} slot(s): its level is not that of the charms that give such a talisman`);
  }
  const decos = {};
  const nd = R.int(3, 6);
  for (let i = 0; i < nd; i++) {
    const s = R.int(1, 3);
    const up = R.pick(TREES);
    const sk = [[up, R.int(1, 2) + (s - 1) * R.int(1, 2)]];
    if (R.chance(0.6)) { let down; do down = R.pick(TREES); while (down === up); sk.push([down, -R.int(1, 2)]); }
    decos[100 + i] = { n: "J" + i, s, sk, a: R.pick(MASKS) };
  }
  return { skills, armor, decos, talismans, talIds, rules };
}
function makeQuery(R, T, X) {
  const want = [];
  const trees = TREES.slice().sort(() => R.next() - 0.5).slice(0, R.int(1, 3));
  for (const t of trees) { const ups = T.skills.active[t].filter(l => l[0] > 0); if (ups.length) want.push([t, R.pick(ups)[0]]); }
  if (!want.length) want.push([TREES[0], (T.skills.active[TREES[0]].find(l => l[0] > 0) || [STEPS[4]])[0]]);
  const q = { want, cls: R.int(1, 2), gender: R.int(1, 2), weaponSlots: R.int(0, 3), village: R.pick([0, 1, 3, 4, 7, 8, 9, 10, 10]), port: R.pick([0, 1, 2, 3, 5, 6, 7, 8, 10, 10]), talismans: R.pick(["none", "none", "slots", "one", "two", "two", "user"]), mine: [],
    noNegative: R.chance(0.5), pins: {}, exclude: [], owned: null };
  // Uncraftable armor: left out, searched, or not said (searched).
  { const u = X.pick([false, false, true, undefined]); if (u !== undefined) q.uncraftable = u; }
  // The ids of a part; for the talisman, now and then one no charm gives
  // (a pin is the hunter's own talisman, whatever it is).
  const idsOf = s => (s === "talisman" ? T.talIds : Object.keys(T.armor[s]).map(Number));
  if (R.chance(0.2)) {
    const s = R.pick(SLOTS);
    q.pins[s] = s === "talisman" && R.chance(0.3) ? T.talismans.pack([[R.pick(TREES), R.int(1, 6)]], R.int(0, 3)) : R.pick(idsOf(s));
  }
  // The hunter's own: some the charms give, now and then one they do not.
  q.mine = T.talIds.filter(() => R.chance(0.5));
  if (R.chance(0.4)) q.mine.push(T.talismans.pack([[R.pick(TREES), R.int(1, 5)]], R.int(0, 3)));
  if (R.chance(0.3)) { const s = R.pick(SLOTS); q.exclude.push(`${s}-${R.pick(idsOf(s))}`); }
  if (R.chance(0.3)) {
    q.owned = { armor: {}, decos: {} };
    for (const s of SLOTS) q.owned.armor[s] = idsOf(s).filter(() => R.chance(0.75));
    for (const id of Object.keys(T.decos)) q.owned.decos[id] = R.pick([0, 1, 1, 2, 3, 9]);
  }
  return q;
}

// ---- the brute force ------------------------------------------------------
// Every way to fill one container of `cap` slots (multisets of jewels).
function fills(T, cap) {
  const ids = Object.keys(T.decos).map(Number);
  const out = [];
  (function rec(start, left, cur) {
    out.push(cur.slice());
    for (let i = start; i < ids.length; i++) if (T.decos[ids[i]].s <= left) { cur.push(ids[i]); rec(i, left - T.decos[ids[i]].s, cur); cur.pop(); }
  })(0, cap, []);
  return out;
}
// Does some placement make the set pass the checker? Tries every placement,
// container by container, keeping one placement per distinct (totals, jewels
// used) — those are all the checker reads. Each survivor is then verified as
// a real build.
function bruteOne(T, q, ids) {
  const conts = [...SLOTS.filter(s => ids[s] != null).map(s => [s, T.armor[s][ids[s]].s]), ["weapon", q.weaponSlots]];
  const build = { weapon: { slots: q.weaponSlots, decos: [] }, pieces: {} };
  for (const s of SLOTS) build.pieces[s] = ids[s] != null ? { id: ids[s], decos: [] } : null;
  // What one container's fill adds, read off the checker itself (totals are
  // linear in the decorations, so each fill is totalled once, on its own).
  const base = SSEngine.compute(build, T).treePoints;
  const vecOf = tp => TREES.map(t => tp[t] || 0);
  const baseVec = vecOf(base);
  let states = new Map([["", { vec: baseVec, uses: {}, placement: [] }]]);
  for (const [name, cap] of conts) {
    const target = name === "weapon" ? build.weapon : build.pieces[name];
    const options = fills(T, cap).map(f => {
      target.decos = f;
      const v = vecOf(SSEngine.compute(build, T).treePoints);
      target.decos = [];
      return { f, delta: v.map((x, i) => x - baseVec[i]) };
    });
    const next = new Map();
    for (const [, st] of states) for (const o of options) {
      const vec = st.vec.map((x, i) => x + o.delta[i]);
      const uses = Object.assign({}, st.uses);
      for (const id of o.f) uses[id] = (uses[id] || 0) + 1;
      const sig = JSON.stringify([vec, Object.keys(uses).sort().map(k => [k, uses[k]])]);
      if (!next.has(sig)) next.set(sig, { vec, uses, placement: st.placement.concat([[name, o.f]]) });
    }
    states = next;
  }
  for (const [, st] of states) {
    for (const [n, list] of st.placement) (n === "weapon" ? build.weapon : build.pieces[n]).decos = list;
    if (SSEngine.verify(build, q, T).ok) return true;
  }
  return false;
}
// The talismans a query may use, from the simulation's list: the stand-ins
// for "any talisman with 1, 2 or 3 slots" where some talisman has that many;
// with "one" also the one-skill talismans; with "two" all of them; with
// "user" the hunter's own and nothing else.
function talismansFor(T, q) {
  if (q.talismans === "none") return [];
  if (q.talismans === "user") return [...new Set(q.mine)];
  const un = id => T.talismans.unpack(id);
  const stand = [1, 2, 3].filter(s => T.talIds.some(id => un(id).slots === s)).map(s => T.talismans.pack([], s));
  const rest = q.talismans === "slots" ? [] : T.talIds.filter(id => q.talismans === "two" || un(id).sk.length <= 1);
  return [...new Set([...stand, ...rest])];
}
function brute(T, q) {
  // A part with a piece to wear is never left empty; the talisman is the
  // exception: "none" is always a choice unless one is pinned.
  const opts = SLOTS.map(s => s === "talisman" ? (q.pins.talisman != null ? [q.pins.talisman] : [null, ...talismansFor(T, q)])
    : SSSearch.candidates(T, q, s).length ? Object.keys(T.armor[s]).map(Number) : [null]);
  const found = new Set();
  (function rec(i, ids) {
    if (i === SLOTS.length) { if (bruteOne(T, q, ids)) found.add(SLOTS.map(s => ids[s]).join("/")); return; }
    for (const id of opts[i]) { ids[SLOTS[i]] = id; rec(i + 1, ids); }
  })(0, {});
  return found;
}
const keyOf = b => SLOTS.map(s => (b.pieces[s] ? b.pieces[s].id : null)).join("/");

// ---- part 1 -----------------------------------------------------------
const ONLY = process.argv[3];
const CASES = ONLY === "2" ? 0 : Number(process.argv[2] || 200);
let nonEmpty = 0, totalSets = 0, uncraftOff = 0;
for (let seed = 1; seed <= CASES; seed++) {
  const R = rng(seed);
  const X = rng(0x5eed0000 + seed);
  const T = makeTables(R, 0, X);
  const q = makeQuery(R, T, X);
  const want = brute(T, q);
  const got = new Set();
  let allOk = true;
  for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); if (!SSEngine.verify(b, q, T).ok) allOk = false; }
  // The toggle, stated apart from the checker: with it off no set of either
  // list wears an unpinned uncraftable piece.
  if (q.uncraftable === false) for (const k of [...want, ...got]) k.split("/").slice(0, 5).forEach((id, i) => {
    if (id !== "null" && id !== "" && T.armor[SLOTS[i]][id].x && q.pins[SLOTS[i]] !== Number(id)) ok(false, `seed ${seed}: an unpinned uncraftable piece in ${k}`);
  });
  if (q.uncraftable === false) uncraftOff++;
  const missed = [...want].filter(k => !got.has(k)), extra = [...got].filter(k => !want.has(k));
  ok(allOk, `seed ${seed}: a set from all() fails the checker`);
  ok(!missed.length, `seed ${seed}: missed ${missed.length} set(s), e.g. ${missed[0]}`);
  ok(!extra.length, `seed ${seed}: ${extra.length} wrong set(s), e.g. ${extra[0]}`);
  // search(): the grouped results the app shows. Each passes the guard, and
  // together their interchangeable pieces cover every brute-force set.
  // One result per armor combination (with the first talisman group that
  // completes it), so the cover is of the armor.
  const armorOf = k => k.split("/").slice(0, 5).join("/");
  const wantArmor = new Set([...want].map(armorOf));
  const stats = {};
  const covered = new Set(), coveredArmor = new Set();
  for (const r of SSGuard.checked(SSSearch.search(T, q, { limit: 1e9, memberBudget: 1e9 }, stats), q, T, stats)) {
    if (!r) continue;
    ok(want.has(keyOf(r.build)), `seed ${seed}: search() showed a set the brute force rejects`);
    (function rec(i, cur) {
      if (i === SLOTS.length) { covered.add(cur.join("/")); coveredArmor.add(armorOf(cur.join("/"))); return; }
      for (const id of r.alts[SLOTS[i]]) rec(i + 1, cur.concat([id]));
    })(0, []);
  }
  ok(stats.dropped === 0, `seed ${seed}: the guard dropped ${stats.dropped}`);
  ok([...wantArmor].every(k => coveredArmor.has(k)), `seed ${seed}: search() results do not cover every armor combination`);
  if (!q.noNegative) ok([...covered].every(k => want.has(k)), `seed ${seed}: alternatives include a set that is not valid`);
  if (want.size) nonEmpty++;
  totalSets += want.size;
}
console.log(`part 1: ${CASES} random cases, ${nonEmpty} with at least one set, ${totalSets} sets compared, ${uncraftOff} with uncraftable armor left out`);

// ---- part 1b: the six-skill limit, made tight ------------------------------
// With the limit cut to 3 it binds often. A set that has the points but
// loses a wanted skill to the limit is still a result (flagged), so the
// solver must return exactly the brute force's sets here too. The solver may
// flag a set that some other placement would clear; that count is printed.
{
  let sets = 0, missed = 0, missedNeg = 0, flagged = 0, cases = Math.floor(CASES / 4);
  for (let seed = 1; seed <= cases; seed++) {
    const R = rng(100000 + seed);
    const X = rng(0x5eed8000 + seed);
    const T = makeTables(R, 3, X);
    const q = makeQuery(R, T, X);
    const want = brute(T, q);
    const got = new Set();
    for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); const v = SSEngine.verify(b, q, T); if (v.limited.length) flagged++; ok(v.ok, `limit seed ${seed}: a set from all() fails the checker`); }
    ok([...got].every(k => want.has(k)), `limit seed ${seed}: a wrong set under the tight limit`);
    sets += want.size; { const m = [...want].filter(k => !got.has(k)).length; if (q.noNegative) missedNeg += m; else missed += m; }
    if (process.env.SS_SHOW) for (const k of want) if (!got.has(k)) {
      const ids = {}; k.split("/").forEach((v, i) => { ids[SLOTS[i]] = v === "null" || v === "" ? null : Number(v); });
      console.log("MISSED seed", seed, JSON.stringify(q), k);
      for (const s of SLOTS) if (ids[s] != null) console.log(" ", s, JSON.stringify(T.armor[s][ids[s]]));
      console.log("  decos", JSON.stringify(T.decos)); console.log("  steps", JSON.stringify(T.skills.steps));
    }
  }
  // Allowed to be missed, with negative skills hidden only: a set whose
  // negative skill is kept from activating solely by the limit being full
  // before it (see judge() in search.js).
  ok(missed === 0, `part 1b: ${missed} sets not found under the tight limit`);
  console.log(`part 1b: ${cases} cases with the limit at 3: ${sets} sets, ${missed} not found, ${missedNeg} not found with negative skills hidden (allowed), ${flagged} returned flagged`);
}

// ---- part 2 -----------------------------------------------------------
const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
const skill = name => {
  for (const t of Object.keys(DATA.skills.active)) for (const [pts, n] of DATA.skills.active[t]) if (n === name) return [Number(t), pts];
  throw new Error("no skill " + name);
};
const CHARMS = globalThis.SS_CHARMS;
const REQUESTS = [
  { names: ["Attack Up (L)"], cls: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1, talismans: "two" },
  { names: ["Attack Up (L)", "Sharpness +1", "HG Earplugs"], cls: 1, weaponSlots: 1, noNegative: true, talismans: "two" },
  { names: ["Honed Blade", "HG Earplugs"], cls: 1, weaponSlots: 1, talismans: "two" },
  { names: ["Earplugs", "Evasion +2"], cls: 2, gender: 2, weaponSlots: 2 },
  { names: ["HG Earplugs", "Sharpness +1", "Attack Up (S)"], cls: 1, weaponSlots: 2, talismans: "two" },
  { names: ["Guard +2", "Attack Up (M)"], cls: 1, weaponSlots: 1, noNegative: true },
  { names: ["Attack Up (S)"], cls: 1, village: 0, port: 2 },
  { names: ["Attack Up (S)"], cls: 1, village: 4, port: 0 },
  { names: ["Attack Up (S)"], cls: 1, village: 2, port: 1, talismans: "two" },
  { names: ["Attack Up (S)"], cls: 1, village: 3, port: 0, talismans: "two" },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 0, port: 4, talismans: "two" },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 6, port: 0, talismans: "one" },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1, village: 10, port: 9, talismans: "two" },
  { names: ["Critical God"], cls: 1, weaponSlots: 3, talismans: "two" },
  { names: ["Attack Up (L)", "Evasion +2", "Sharpness +1", "Razor Sharp", "HG Earplugs"], cls: 1, weaponSlots: 3, talismans: "two" },
];
for (const req of ONLY === "1" ? [] : REQUESTS) {
  let want;
  try { want = req.names.map(skill); } catch (e) { ok(false, `${e.message} (the request list uses the ladders' own names)`); continue; }
  const q = { want, cls: req.cls, gender: req.gender || 1, weaponSlots: req.weaponSlots || 0, village: req.village == null ? 10 : req.village, port: req.port == null ? 10 : req.port, talismans: req.talismans || "none",
    noNegative: !!req.noNegative, pins: {}, exclude: [], owned: null };
  const stats = {};
  const t0 = Date.now();
  let n = 0, nTal = 0;
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats)) {
    if (!r) continue;
    n++;
    for (const [t, thr] of want) ok(r.check.treePoints[t] >= thr, `${req.names}: a shown set is short on ${DATA.skills.trees[t]}`);
    const tp = r.build.pieces.talisman;
    if (tp) {
      nTal++;
      ok(q.port >= parseInt(DATA.armor.talisman[tp.id].a[q.village], 13), `${req.names}: a shown talisman is above the quest level`);
      ok(DATA.armor.talisman[tp.id].ch.some(n => q.port >= parseInt(CHARMS.a[CHARMS.names.indexOf(n)][q.village], 13)), `${req.names}: no charm of the quest level gives a shown talisman`);
    }
  }
  ok(stats.dropped === 0, `${req.names}: the guard dropped ${stats.dropped}`);
  if (req.village === 2 && req.port === 1) ok(nTal === 0, `${req.names}: a talisman shown before any charm can be got`);
  console.log(`  ${req.names.join(" + ")}${req.village != null ? ` (Caravan ${q.village}, Gathering Hall ${q.port})` : ""}: ${n} shown, ${nTal} with a talisman${stats.capped ? " (capped)" : ""}, ${stats.combos} combinations, ${stats.rejected} rejected, ${stats.unresolved} unresolved, ${stats.nodes} nodes, ${Date.now() - t0} ms`);
}

// Uncraftable armor (a piece's x: no smithy recipe) on the real data: off
// hides it from the candidates and from every shown set, a pin exempts it.
if (ONLY !== "1") {
  const base = { want: [skill("Attack Up (S)")], cls: 1, gender: 1, weaponSlots: 0, village: 10, port: 10, talismans: "none", noNegative: false, pins: {}, exclude: [], owned: null };
  const off = Object.assign({}, base, { uncraftable: false });
  let nx = 0, pin = null;
  for (const s of SLOTS) {
    if (s === "talisman") continue;
    const on = SSSearch.candidates(DATA, base, s), without = SSSearch.candidates(DATA, off, s);
    const xs = on.filter(id => DATA.armor[s][id].x);
    nx += xs.length;
    if (!pin && xs.length) pin = [s, xs[0]];
    ok(without.length === on.length - xs.length && without.every(id => !DATA.armor[s][id].x), `uncraftable off: ${s} candidates are the craftable ones`);
    ok(SSSearch.candidates(DATA, Object.assign({}, base, { uncraftable: true }), s).length === on.length, `uncraftable on: ${s} candidates as with nothing said`);
  }
  ok(nx > 0 && pin, "the data marks armor with no recipe");
  const stats = {};
  let n = 0;
  for (const r of SSGuard.checked(SSSearch.search(DATA, off, { limit: 300 }, stats), off, DATA, stats)) {
    if (!r) continue;
    n++;
    for (const s of SLOTS) if (s !== "talisman") for (const id of r.alts[s]) ok(id == null || !DATA.armor[s][id].x, `uncraftable off: a shown set offers ${s} ${id}`);
  }
  ok(n > 0 && stats.dropped === 0, `uncraftable off: ${n} shown, the guard dropped ${stats.dropped}`);
  if (pin) {
    const q = Object.assign({}, off, { want: [], pins: { [pin[0]]: pin[1] } });
    ok(SSSearch.candidates(DATA, q, pin[0]).join() === String(pin[1]), "uncraftable off: a pinned uncraftable piece is still the candidate");
    const b = { weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: null } };
    b.pieces[pin[0]] = { id: pin[1], decos: [] };
    ok(SSEngine.verify(b, q, DATA).ok && !SSEngine.verify(b, off, DATA).fails.every(f => !/smithy/.test(f)), "uncraftable off: the checker passes the pinned piece and fails it unpinned");
  }
  console.log(`  uncraftable armor: ${nx} pieces marked for a male Blademaster; off: ${n} sets shown, none with one`);
}

// Extra skills: for a request, every other tree that some set can add to the
// wanted skills must show up as an extra skill in the list.
for (const names of ONLY === "1" ? [] : [["Sharpness +1", "Earplugs", "Attack Up (S)"], ["Evasion +1", "Guard +1"]]) {
  const want = names.map(skill), wanted = new Set(want.map(w => w[0]));
  const base = { want, cls: 1, gender: 1, weaponSlots: 1, village: 10, port: 10, talismans: "none", noNegative: false, pins: {}, exclude: [], owned: null };
  const got = new Set(), stats = {};
  const q = Object.assign({}, base, { extras: true });
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats))
    if (r) for (const a of r.check.active) if (a.points > 0 && !wanted.has(a.tree)) got.add(a.tree);
  ok(stats.dropped === 0, `${names} with extras: the guard dropped ${stats.dropped}`);
  let can = 0;
  for (const t of Object.keys(DATA.skills.steps).map(Number)) {
    if (t === DATA.skills.TORSO || wanted.has(t)) continue;
    const k = DATA.skills.STEP_AT.findIndex((x, i) => x > 0 && DATA.skills.steps[t][i]);
    if (k < 0) continue;
    const q4 = Object.assign({}, base, { want: want.concat([[t, DATA.skills.STEP_AT[k]]]) });
    let found = false;
    for (const r of SSGuard.checked(SSSearch.search(DATA, q4, { limit: 300 }, {}), q4, DATA, {})) if (r && !r.limited.length) { found = true; break; }
    if (!found) continue;
    can++;
    ok(got.has(t), `${names} with extras: no set shown adds ${DATA.skills.trees[t]}, though one exists`);
  }
  console.log(`  ${names.join(" + ")} with extras: ${got.size} extra trees shown, ${can} possible`);
}
done("test-search");
