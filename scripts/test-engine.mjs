// test-engine.mjs — the checker on made-up tables and on the real data.
//   node scripts/test-engine.mjs
import { DATA, SSEngine, makeSkills, simulate, ok, done } from "./load.mjs";

import { region, encode, withTop, all, same, madeWhen, suffixFloor, ANYWHERE } from "./ranks.mjs";
const A = (vm, gm) => encode(withTop(region(vm, gm))); // made from Caravan level vm or Gathering Hall level gm
// ---- made-up tables: every rule in isolation --------------------------
const T = {
  // A: +1 at 10 and 15, +2 at 20; -1 at -10 and -15, -2 at -20. B: one skill each way. C: only from 15.
  skills: makeSkills([[2, 4, 3, 3, 1, 1, 2], [3, 6, 6, 6, 5, 5, 5], [4, 0, 0, 0, 0, 7, 7]],
    { 1: "A+1", 2: "A+2", 3: "A-1", 4: "A-2", 5: "B+1", 6: "B-1", 7: "C+1" }),
  armor: {
    head: { 1: { n: "H", r: 1, c: 0, g: 0, s: 1, sk: [[2, 4]], res: [1, 0, 0, 0, 0], d: [5, 9], k: 0, a: A(1, 1) },
            2: { n: "Hgun", r: 1, c: 2, g: 0, s: 0, sk: [], res: [0, 0, 0, 0, 0], d: [1, 2], k: 2, a: A(0, 8) } },
    chest: { 1: { n: "C", r: 1, c: 0, g: 0, s: 2, sk: [[2, 3], [3, -2]], res: [0, 2, 0, 0, 0], d: [6, 10], k: 0, a: A(1, 1) } },
    arms: { 1: { n: "Torso arms", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 0, a: A(1, 1) } },
    waist: { 1: { n: "Torso waist", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 1, a: A(0, 7) } },
    legs: { 1: { n: "L", r: 1, c: 1, g: 2, s: 3, sk: [[2, 1], [3, -4]], res: [0, 0, 0, 0, -1], d: [2, 8], k: 0, a: A(1, 1) } },
  },
  decos: { 10: { n: "A1", s: 1, sk: [[2, 1], [3, -1]], a: A(1, 1) }, 11: { n: "A3", s: 2, sk: [[2, 3]], a: A(1, 1) }, 12: { n: "B5", s: 3, sk: [[3, 5], [4, -1]], a: A(8, 0) } },
};
const P = (id, decos) => ({ id, decos: decos || [] });
const Q = o => Object.assign({ want: [], cls: 1, gender: 2, weaponSlots: 0, village: 10, port: 10, noNegative: false, pins: {}, exclude: [], owned: null }, o);

{ // plain sum, defence, resistances
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1), arms: null, waist: null, legs: null } }, T);
  ok(r.treePoints[2] === 7 && r.treePoints[3] === -2, "plain sum");
  ok(r.defense[0] === 11 && r.defense[1] === 19, "defence");
  ok(r.res.join() === "1,2,0,0,0", "resistances");
  ok(r.active.length === 0 && r.torsoCount === 0, "nothing active at 7");
}
{ // one Torso Up doubles the chest and its decorations; two triple them
  const one = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [11]), arms: P(1), waist: null, legs: null } }, T);
  ok(one.treePoints[2] === 4 + 2 * (3 + 3), "Torso Up x2 with chest decoration");
  ok(one.treePoints[3] === -4, "Torso Up doubles negatives too");
  const two = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [10, 10]), arms: P(1), waist: P(1), legs: null } }, T);
  ok(two.treePoints[2] === 4 + 3 * (3 + 2), "two Torso Up triple");
  ok(two.treePoints[3] === 3 * (-2 - 2), "two Torso Up triple the negatives");
  ok(two.active.some(a => a.name === "A+1") && two.active.some(a => a.name === "B-1"), "activation both ways");
}
{ // ladders: highest positive reached, deepest negative reached
  const r = SSEngine.compute({ weapon: { slots: 3, decos: [12] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: P(1), legs: P(1, [11, 10]) } }, T);
  // A: 4+1 + 3*(3+3) + 1+3+1 = 28 ; B: -1 + 3*(-2) + -4 -1 + 5 = -7
  ok(r.treePoints[2] === 28 && r.treePoints[3] === -7, "full set sum");
  ok(r.active.length === 1 && r.active[0].name === "A+2", "highest step only");
  ok(r.spare === 0 && r.problems.length === 0, "slots all used, legal");
}
{ // slot overuse and unknown ids are problems
  const r = SSEngine.compute({ weapon: { slots: 1, decos: [11] }, pieces: { head: P(1, [10, 10]), chest: P(9), arms: null, waist: null, legs: null } }, T);
  ok(r.problems.length === 3, "weapon overfull, head overfull, unknown chest");
}
{ // verify: each way a set can fail the query
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1) } };
  const v = q => SSEngine.verify(b, Q(q), T);
  ok(v({ want: [[2, 10]] }).ok, "meets A+1");
  ok(!v({ want: [[2, 20]] }).ok, "does not meet A+2");
  // B is -1 + 2*(-2) + -4 = -9: one short of B-1, so no negative skill yet.
  ok(v({ want: [[2, 10]], noNegative: true }).ok, "B at -9 is not a negative skill");
  const b10 = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1, [10]) } };
  ok(SSEngine.compute(b10, T).treePoints[3] === -10, "one more jewel puts B on -10");
  ok(!SSEngine.verify(b10, Q({ want: [[2, 10]], noNegative: true }), T).ok, "B-1 is active at -10");
  ok(!v({ want: [[2, 10]], cls: 2 }).ok, "legs are Blademaster");
  ok(!v({ want: [[2, 10]], gender: 1 }).ok, "legs are Female");
  ok(!v({ want: [[2, 10]], exclude: ["head-1"] }).ok, "excluded head");
  ok(v({ want: [[2, 10]], exclude: ["head-1"], pins: { head: 1 } }).ok, "a pin outranks an exclusion");
  ok(!v({ want: [[2, 10]], pins: { head: 2 } }).ok, "pinned head is another piece");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [] }, decos: { 10: 1, 11: 1 } } }).ok, "legs not owned");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1 } } }).ok, "jewel not owned");
  ok(v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1, 11: 1 } } }).ok, "all owned");
  const w = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: P(1), legs: null } };
  // The waist is made from Gathering Hall level 7: no Caravan level unlocks it.
  ok(!SSEngine.verify(w, Q({ village: 0, port: 6 }), T).ok && SSEngine.verify(w, Q({ village: 0, port: 7 }), T).ok, "port star limit");
  ok(!SSEngine.verify(w, Q({ village: 9, port: 6 }), T).ok, "village level does not unlock a port-only piece");
  const h = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(h, Q({ village: 1, port: 0 }), T).ok && SSEngine.verify(h, Q({ village: 0, port: 1 }), T).ok, "a 1-star piece on either track");
  ok(!SSEngine.verify(h, Q({ village: 0, port: 0 }), T).ok, "nothing with no quest level at all");
  const j = { weapon: { slots: 3, decos: [12] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null } };
  ok(!SSEngine.verify(j, Q({ weaponSlots: 3, village: 7, port: 8 }), T).ok && SSEngine.verify(j, Q({ weaponSlots: 3, village: 8, port: 0 }), T).ok, "village star limit on a decoration");
  const u = { weapon: { slots: 0, decos: [] }, pieces: { head: P(2), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(u, Q({ cls: 2 }), T).ok && !SSEngine.verify(u, Q({ cls: 2, port: 7 }), T).ok, "rank limit on a G piece");
}
{ // armor that cannot be made at the smithy (x): left out when the query says so, a pin exempt
  const TX = { skills: T.skills, decos: T.decos, armor: Object.assign({}, T.armor, { head: { 1: Object.assign({}, T.armor.head[1], { x: 1 }) } }) };
  const h = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1), arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(h, Q({}), TX).ok && SSEngine.verify(h, Q({ uncraftable: true }), TX).ok, "an uncraftable piece passes by default and with the option on");
  ok(!SSEngine.verify(h, Q({ uncraftable: false }), TX).ok, "an uncraftable piece fails with the option off");
  ok(SSEngine.verify(h, Q({ uncraftable: false, pins: { head: 1 } }), TX).ok, "a pinned uncraftable piece passes with the option off");
  ok(SSEngine.verify(h, Q({ uncraftable: false }), T).ok, "a piece with a recipe is untouched by the option");
}
{ // the suffix floor of an uncertain piece (ranks.mjs, madeWhen)
  const known = new Map([["early", region(2, 1)], ["late", region(8, 6)]]);
  const of = names => { let a = ANYWHERE; const unknown = []; for (const n of names) { const r = known.get(n); if (r) a = all(a, r); else unknown.push(n); } return { a, unknown }; };
  const open = (m, v, p) => p >= withTop(m.a)[v];
  const s = madeWhen("Foo Helm S", ["early", "coin"], of);
  ok(s.uncertain && !open(s, 5, 3) && open(s, 6, 0) && open(s, 0, 4), "an uncertain S piece: Caravan 6 or Gathering Hall 4");
  const x = madeWhen("Foo Helm X", ["early", "coin"], of), z = madeWhen("Foo Helm Z", ["coin"], of);
  ok(x.uncertain && !open(x, 9, 7) && open(x, 10, 0) && open(x, 0, 8), "an uncertain X piece: Caravan 10 or G1");
  ok(z.uncertain && !open(z, 9, 7) && open(z, 10, 0) && open(z, 0, 8), "an uncertain Z piece: Caravan 10 or G1");
  const b = madeWhen("Foo Helm", ["coin"], of);
  ok(b.uncertain && !open(b, 0, 0) && open(b, 1, 0) && open(b, 0, 1), "an uncertain base piece: Caravan 1 or Gathering Hall 1");
  const l = madeWhen("Foo Helm S", ["late", "coin"], of);
  ok(!open(l, 7, 5) && open(l, 8, 0) && open(l, 0, 6), "the floor never opens a piece before its sourced materials");
  for (const n of ["Foo Helm S", "Foo Helm X", "Foo Helm"]) {
    const f = madeWhen(n, ["early"], of);
    ok(!f.uncertain && same(f.a, known.get("early")) && open(f, 2, 0) && open(f, 0, 1), `${n}: fully sourced, its level is its materials'`);
  }
  const none = madeWhen("Foo Helm X", [], of);
  ok(!none.uncertain && open(none, 0, 0), "a piece with no recipe is not floored");
  for (const n of ["EX Foo Helm", "GX Foo Helm", "Foo Helm U", "Foo Helm EX", "Foo HelmS", "Foo Helm s"]) ok(same(suffixFloor(n), suffixFloor("Foo")), `${n}: no other suffix or prefix is read`);
}

{ // the ladder's steps and the first total that gives each skill
  const one = pts => SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } },
    Object.assign({}, T, { armor: Object.assign({}, T.armor, { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[2, pts], [4, pts]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } } }) })).active;
  const names = pts => one(pts).map(a => `${a.name}@${a.threshold}`).join(",");
  ok(names(9) === "" && names(-9) === "", "nothing inside -9..9");
  ok(names(10) === "A+1@10", "A+1 at 10; C has no skill at 10");
  ok(names(15) === "C+1@15,A+1@10" || names(15) === "A+1@10,C+1@15", "15: still A+1 (first given at 10), and C+1");
  ok(names(20).includes("A+2@20") && names(20).includes("C+1@15"), "20: A+2, and C+1 still first given at 15");
  ok(names(-10) === "A-1@-10" && names(-15) === "A-1@-10" && names(-20) === "A-2@-20", "negative steps");
}
{ // the six-skill limit: rising tree order, and an entry with no skill still takes a place
  const rows = [], names = {};
  for (let t = 2; t <= 9; t++) { rows.push([t, 0, 0, t === 3 ? 0 : 100 + t, t, t, t]); names[t] = "S" + t; names[100 + t] = "N" + t; }
  const sk = makeSkills(rows, names);
  const piece = pairs => ({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } });
  const run = pairs => SSEngine.compute(piece(), { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: pairs, res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } }, chest: {}, arms: {}, waist: {}, legs: {} } });
  const seven = run([2, 3, 4, 5, 6, 7, 8].map(t => [t, 10]));
  ok(seven.active.length === 6 && !seven.active.some(a => a.tree === 8), "seven trees at 10: the seventh (highest tree id) is lost");
  ok(seven.lost.length === 1 && seven.lost[0].name === "S8" && seven.entries === 7, "the lost skill is reported");
  const neg = run([[2, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]]);
  ok(neg.active.some(a => a.name === "N2") && neg.lost.length === 1 && neg.lost[0].name === "S9", "a negative skill takes a place too");
  const phantom = run([[3, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]]);
  ok(phantom.active.length === 5 && phantom.lost.length === 1 && phantom.lost[0].name === "S9", "a tree at -10 with no skill there still takes a place");
  const v = SSEngine.verify(piece(), { want: [[9, 10]], cls: 1, gender: 1, weaponSlots: 0, village: 10, port: 10, noNegative: false, pins: {}, exclude: [], owned: null },
    { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[3, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0, a: A(1, 1) } }, chest: {}, arms: {}, waist: {}, legs: {} } });
  ok(v.ok && v.limited.length === 1 && v.limited[0] === 9, "verify passes a wanted skill past the limit and names it");
}

// ---- real data: shape and a set totalled by hand ------------------------
const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
{
  let n = 0;
  for (const s of SSEngine.SLOTS) if (s !== "talisman") n += Object.keys(DATA.armor[s]).length;
  ok(n === 3074, `3074 armor pieces (${n})`);
  ok(Object.keys(DATA.decos).length === 202, "202 decorations with a recipe");
  ok(Object.keys(DATA.skills.steps).length === 143 && Object.keys(DATA.skills.names).length === 276, "143 ladder rows, 276 activated skills");
  ok(DATA.skills.STEP_AT.join() === "-20,-15,-10,10,15,20,25,30", "the game's steps");
  const byName = (slot, name, cls) => Number(Object.keys(DATA.armor[slot]).find(id => DATA.armor[slot][id].n === name && (cls == null || DATA.armor[slot][id].c === cls)));
  const lad = name => DATA.skills.active[tree(name)].map(l => `${l[0]} ${l[1]}`).join("; ");
  ok(lad("Fire Res") === "15 Fire Res +20; 10 Fire Res +15; -10 Fire Res -20", "Fire Res ladder: " + lad("Fire Res"));
  ok(lad("Guard") === "15 Guard +2; 10 Guard +1; -10 Guard -1", "Guard ladder: " + lad("Guard"));
  ok(lad("Handicraft") === "10 Sharpness +1", "Handicraft ladder");
  ok(lad("Attack") === "25 Attack Up (XL); 20 Attack Up (L); 15 Attack Up (M); 10 Attack Up (S); -10 Attack Down (S); -15 Attack Down (M); -20 Attack Down (L)", "Attack ladder");
  ok(lad("Expert").startsWith("30 Critical God; 20 Critical Eye +3;"), "Expert has the one step at 30");
  // A total past a tree's last step keeps that step's skill.
  const at = (name, pts) => SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } },
    Object.assign({}, DATA, { armor: Object.assign({}, DATA.armor, { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[tree(name), pts]], res: [0, 0, 0, 0, 0], d: [1, 1] } } }) })).active.map(a => `${a.name}@${a.threshold}`).join();
  ok(at("Handicraft", 30) === "Sharpness +1@10" && at("Attack", 24) === "Attack Up (L)@20" && at("Attack", 31) === "Attack Up (XL)@25", "totals past the last step");
  ok(at("Expert", 29) === "Critical Eye +3@20" && at("Expert", 30) === "Critical God@30", "Expert at 29 and 30");
  // Rathalos Mail (Blademaster): Attack 2, Fire Atk 2, Rec Level -2, no slot.
  const mail = DATA.armor.chest[byName("chest", "Rathalos Mail", 1)];
  ok(mail && mail.s === 0 && JSON.stringify(mail.sk) === JSON.stringify([[tree("Attack"), 2], [tree("Fire Atk"), 2], [tree("Rec Level"), -2]]), "Rathalos Mail record");
  // Skull Visage carries Torso Up and nothing else.
  const skull = DATA.armor.head[byName("head", "Skull Visage")];
  ok(skull && skull.t === 1 && skull.sk.length === 0 && skull.s === 0, "Skull Visage is a Torso Up piece");
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(byName("head", "Skull Visage")), chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: null } }, DATA);
  ok(r.treePoints[tree("Attack")] === 4 && r.treePoints[tree("Rec Level")] === -4, "Torso Up doubles Rathalos Mail");
  // A talisman totalled with armor, and the rule on which talismans pass.
  const TAL = DATA.talismans;
  const one = TAL.pack([[tree("Attack"), 4]], 0);
  const rec = DATA.armor.talisman[one];
  ok(rec && rec.n === "Talisman: Attack +4" && rec.s === 0 && rec.ch.includes("Mystery Charm"), "Attack +4 with no slots: a Mystery Charm can give it");
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(byName("head", "Skull Visage")), chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: null, talisman: P(one) } };
  ok(SSEngine.compute(b, DATA).treePoints[tree("Attack")] === 8, "the talisman's points are not doubled by Torso Up");
  const Q4 = o => Object.assign({ want: [], cls: 1, gender: 1, weaponSlots: 0, village: 10, port: 10, noNegative: false, pins: {}, exclude: [], owned: null }, o);
  ok(SSEngine.verify(b, Q4({ talismans: "two" }), DATA).ok, "a talisman a charm can give passes");
  ok(!SSEngine.verify(b, Q4({ talismans: "none" }), DATA).ok, "and fails when no talisman was asked for");
  // Handicraft +7 comes only as a second skill, so never alone.
  const never = TAL.pack([[tree("Handicraft"), 7]], 3);
  ok(DATA.armor.talisman[never] && DATA.armor.talisman[never].ch.length === 0, "Handicraft +7 alone: no charm gives it");
  const b2 = { weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: P(never) } };
  ok(!SSEngine.verify(b2, Q4({ talismans: "two" }), DATA).ok, "a talisman no charm gives fails");
  ok(SSEngine.verify(b2, Q4({ talismans: "none", pins: { talisman: never } }), DATA).ok, "a pinned talisman is the hunter's own: it passes as it is");
  // The five choices: none, slots only, one skill, two skills, the hunter's own.
  const two = TAL.pack([[tree("Attack"), 9], [tree("Handicraft"), 5]], 3), any2 = TAL.pack([], 2);
  const withTal = id => ({ weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: P(id) } });
  const passes = (id, o) => SSEngine.verify(withTal(id), Q4(o), DATA).ok;
  ok(DATA.armor.talisman[any2].n === "Any Talisman" && DATA.armor.talisman[any2].ch.length > 0 && DATA.armor.talisman[TAL.pack([], 0)].ch.length === 0, "the stand-in for any talisman with 2 slots");
  ok(passes(any2, { talismans: "slots" }) && passes(any2, { talismans: "one" }) && passes(any2, { talismans: "two" }) && !passes(any2, { talismans: "none" }), "the stand-in passes wherever talismans are asked for");
  ok(!passes(one, { talismans: "slots" }) && passes(one, { talismans: "one" }) && passes(one, { talismans: "two" }), "a one-skill talisman: not with slots only");
  ok(DATA.armor.talisman[two].ch.length > 0 && !passes(two, { talismans: "slots" }) && !passes(two, { talismans: "one" }) && passes(two, { talismans: "two" }), "a two-skill talisman: only with two skills");
  ok(passes(never, { talismans: "user", mine: [never] }) && !passes(one, { talismans: "user", mine: [never] }) && !passes(any2, { talismans: "user", mine: [never] }), "the hunter's own: those and no other");
  ok(DATA.armor.talisman[TAL.pack([[1, 3]], 0)] === undefined && DATA.armor.talisman[TAL.pack([[tree("Attack"), 0]], 0)] === undefined && DATA.armor.talisman.nothing === undefined, "ids that are not a talisman have no record");
  ok(Object.keys(DATA.armor.talisman).length === 0, "talismans are not listed up front");
}

// ---- talismans: talismans.js held to a plain simulation of the generator ----
{
  const TAL = DATA.talismans, RULES = globalThis.SS_TALISMAN_RULES;
  const K = RULES.charms.length;
  const wantSets = [[tree("Handicraft"), tree("Attack")], [tree("Hearing")], [tree("Expert"), tree("Tenderizer"), tree("Sharpness")]];
  const kinds = wantSets.map(() => new Map()); // "v|slots" -> chance per charm
  const members = new Set();
  const givenBy = new Map(); // talisman id -> the charms the simulation gets it from, one bit each
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let compared = 0, wrong = 0, outside = 0, wrongOut = 0, total = 0;
  RULES.charms.forEach((c, k) => {
    const sim = simulate(c, TAL.pack);
    total += sim.size;
    const ids = [...sim.keys()];
    // what the simulation gives, chances() must give with the same chance
    for (let i = 0; i < 3000; i++) {
      const id = ids[rnd(ids.length)], t = TAL.unpack(id);
      compared++;
      if (Math.abs(TAL.chances(t.sk, t.slots)[k] - sim.get(id)) > 1e-12) wrong++;
    }
    // and talismans made up from the charm's own trees: a chance exactly when the simulation has them
    for (let i = 0; i < 3000; i++) {
      const r1 = c.s1[rnd(c.s1.length)], sk = [[r1[0], r1[1] - 1 + rnd(r1[2] - r1[1] + 3)]];
      if (c.s2.length && rnd(3)) { const r2 = c.s2[rnd(c.s2.length)]; if (r2[0] !== r1[0]) sk.push([r2[0], r2[1] - 1 + rnd(r2[2] - r2[1] + 3)]); }
      if (sk.some(x => x[1] === 0)) continue;
      const slots = rnd(4), id = TAL.pack(sk, slots);
      outside++;
      const got = TAL.chances(sk, slots)[k];
      if (sim.has(id) ? Math.abs(got - sim.get(id)) > 1e-12 : got !== 0) wrongOut++;
    }
    for (const [id, w] of sim) {
      const t = TAL.unpack(id);
      wantSets.forEach((trees, j) => {
        const v = trees.map(x => { let n = 0; for (const [tt, p] of t.sk) if (tt === x) n += p; return n; });
        const key = v.join(",") + "|" + t.slots;
        let e = kinds[j].get(key);
        if (!e) kinds[j].set(key, e = new Array(K).fill(0));
        e[k] += w;
      });
      members.add(id);
      givenBy.set(id, (givenBy.get(id) || 0) | (1 << k));
    }
  });
  ok(wrong === 0, `chances(): ${wrong} of ${compared} sampled talismans differ from the simulation`);
  ok(wrongOut === 0, `chances(): ${wrongOut} of ${outside} made-up talismans differ from the simulation`);
  wantSets.forEach((trees, j) => {
    // The stand-ins ("any talisman with 1, 2, 3 slots") come first in every
    // mode; "slots" has nothing else, "one" only one-skill talismans besides.
    const all = TAL.groups(trees, null, 30);
    const isStand = grp => grp.members.length === 1 && TAL.unpack(grp.members[0]).sk.length === 0;
    const stands = all.filter(isStand), groups = all.filter(grp => !isStand(grp));
    ok(stands.length === 3 && stands.every(grp => grp.slots > 0 && grp.v.every(x => x === 0)), "groups(): three stand-ins");
    const slotsOnly = TAL.groups(trees, null, 30, "slots");
    ok(slotsOnly.length === 3 && slotsOnly.every(isStand), "groups(slots): the stand-ins only");
    const ones = TAL.groups(trees, null, 30, "one").filter(grp => !isStand(grp));
    ok(ones.length > 0 && ones.every(grp => grp.members.every(id => TAL.unpack(id).sk.length === 1 && DATA.armor.talisman[id].ch.length)), "groups(one): one-skill talismans only");
    // every one-skill talisman that touches a wanted tree is there
    const oneIds = new Set(ones.flatMap(grp => grp.members));
    let missing = 0;
    for (const id of members) { const t = TAL.unpack(id); if (t.sk.length === 1 && trees.includes(t.sk[0][0]) && !oneIds.has(id)) missing++; }
    ok(missing === 0, `groups(one): ${missing} one-skill talismans on a wanted tree are missing`);
    const seen = new Set();
    let badW = 0, badMember = 0;
    for (const grp of groups) {
      const key = grp.v.join(",") + "|" + grp.slots;
      seen.add(key);
      const e = kinds[j].get(key);
      if (!e || Math.abs(Math.max(...e) - grp.w) > 1e-9) badW++;
      for (const id of grp.members) {
        const a = DATA.armor.talisman[id];
        const v = trees.map(x => { let n = 0; for (const [tt, p] of a.sk) if (tt === x) n += p; return n; });
        if (!members.has(id) || !a.ch.length || a.s !== grp.slots || v.join() !== grp.v.join()) badMember++;
      }
    }
    ok(badW === 0, `groups(${trees.map(t => DATA.skills.trees[t])}): ${badW} groups with a chance the simulation does not give`);
    ok(badMember === 0, `groups(): ${badMember} members that are not of their group`);
    ok(seen.size === groups.length && [...kinds[j].keys()].every(key => seen.has(key)), `groups(): ${groups.length} groups, the simulation has ${kinds[j].size} kinds`);
  });
  // ---- talisman levels: a talisman is searched once a charm that can turn into it can be got ----
  const CH = globalThis.SS_CHARMS;
  ok(CH.names.join() === "Mystery Charm,Shining Charm,Timeworn Charm,Distorted Charm,Enduring Charm,Graven Charm" && CH.names.join() === TAL.charms.join()
    && CH.a.join() === "22200000000,44444400000,55555500000,aaaaaaaaaaa,88888888880,aaaaaaaaaaa" && TAL.levels === CH.a,
    "charm levels: Mystery Caravan 3 / Hall 2, Shining 6 / 4, Timeworn 6 / 5, Enduring 10 / G1, Distorted and Graven G3 only");
  // the least digit at each Caravan level, over the charms of a mask — written apart from talismans.js
  const least = mask => { let a = null; CH.a.forEach((s, k) => { if (mask >> k & 1) a = a === null ? s : s.split("").map((c, i) => (parseInt(c, 13) < parseInt(a[i], 13) ? c : a[i])).join(""); }); return a; };
  {
    const ids = [...givenBy.keys()];
    let bad = 0, n = 0;
    for (let i = 0; i < 20000; i++) {
      const id = ids[rnd(ids.length)], a = DATA.armor.talisman[id], mask = givenBy.get(id);
      n++;
      if (a.a !== least(mask) || a.ch.join() !== CH.names.filter((_, k) => mask >> k & 1).join()) bad++;
    }
    ok(bad === 0, `talisman levels: ${bad} of ${n} sampled talismans are not available exactly where a charm that gives them is`);
  }
  const P5 = id => ({ id, decos: [] });
  const withTal = id => ({ weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: P5(id) } });
  const Q5 = o => Object.assign({ want: [], cls: 1, gender: 1, weaponSlots: 0, village: 10, port: 10, talismans: "two", noNegative: false, pins: {}, exclude: [], owned: null }, o);
  const passes = (id, o) => SSEngine.verify(withTal(id), Q5(o), DATA).ok;
  const onlyFrom = k => { for (const [id, mask] of givenBy) if (mask === 1 << k) return id; return null; };
  const myst = onlyFrom(0), dist = onlyFrom(3), grav = onlyFrom(5), endu = onlyFrom(4);
  ok(myst != null && dist != null && grav != null && endu != null, "a talisman only a Mystery, only a Distorted, only an Enduring and only a Graven Charm gives");
  ok(DATA.armor.talisman[myst].a === CH.a[0] && DATA.armor.talisman[dist].a === CH.a[3] && DATA.armor.talisman[grav].a === CH.a[5], "their levels are their charm's");
  ok(passes(myst, { village: 3, port: 0 }) && passes(myst, { village: 0, port: 2 }) && !passes(myst, { village: 2, port: 1 }), "a Mystery Charm talisman: Caravan 3 stars or Gathering Hall 2 stars");
  ok(!passes(endu, { village: 9, port: 7 }) && passes(endu, { village: 10, port: 0 }) && passes(endu, { village: 0, port: 8 }), "an Enduring Charm talisman: Caravan 10 stars or G1");
  ok(!passes(dist, { village: 10, port: 9 }) && passes(dist, { village: 0, port: 10 }) && !passes(grav, { village: 10, port: 9 }) && passes(grav, { village: 0, port: 10 }),
    "a Distorted or Graven Charm talisman: locked at G2 whatever the Caravan level, open at G3");
  ok(passes(grav, { village: 1, port: 0, talismans: "user", mine: [grav] }) && SSEngine.verify(withTal(grav), Q5({ village: 1, port: 0, talismans: "none", pins: { talisman: grav } }), DATA).ok,
    "the hunter's own talisman, entered or pinned, is theirs at any level");
  for (let s = 1; s <= 3; s++) {
    let mask = 0;
    for (const [id, m] of givenBy) if (id % 4 === s) mask |= m;
    const id = TAL.pack([], s);
    ok(mask > 0 && DATA.armor.talisman[id].a === least(mask), `the stand-in with ${s} slot(s) follows the first charm that gives such a talisman`);
    ok(!passes(id, { village: 2, port: 1 }) && passes(id, { village: 10, port: 10 }), `the stand-in with ${s} slot(s): not before any charm`);
  }
  // groups(): with some charms shut, only the open ones' talismans and chances
  const isStand = grp => grp.members.length === 1 && TAL.unpack(grp.members[0]).sk.length === 0;
  for (const openMask of [0b000001, 0b000111, 0b010111, 0b101000, 0]) {
    const open = RULES.charms.map((_, k) => !!(openMask >> k & 1));
    wantSets.forEach((trees, j) => {
      const all = TAL.groups(trees, null, 30, "two", open);
      const groups = all.filter(grp => !isStand(grp)), stands = all.filter(isStand);
      const want = [...kinds[j]].filter(([, e]) => e.some((w, k) => open[k] && w > 0));
      let badW = 0, badMember = 0;
      for (const grp of groups) {
        const e = kinds[j].get(grp.v.join(",") + "|" + grp.slots);
        if (!e || Math.abs(Math.max(0, ...e.filter((_, k) => open[k])) - grp.w) > 1e-9) badW++;
        for (const id of grp.members) if (!(givenBy.get(id) & openMask)) badMember++;
      }
      ok(badW === 0 && badMember === 0 && groups.length === want.length, `groups() with charms ${openMask.toString(2)} open: ${groups.length} groups for ${want.length} kinds, ${badW} wrong chances, ${badMember} members no open charm gives`);
      let standsWant = 0;
      for (let s = 1; s <= 3; s++) { let m = 0; for (const [id, x] of givenBy) if (id % 4 === s) m |= x; if (m & openMask) standsWant++; }
      ok(stands.length === standsWant && stands.every(grp => DATA.armor.talisman[grp.members[0]].ch.some(n => open[CH.names.indexOf(n)])), `groups() with charms ${openMask.toString(2)} open: ${stands.length} stand-ins`);
    });
  }
  console.log(`  talismans: ${total} talisman-and-charm pairs simulated, ${members.size} different talismans`);
}
done("test-engine");
