// build-data.mjs — builds docs/data/*.js for the MH4U Equipment Set Finder.
//
//   node scripts/build-data.mjs [--out <dir>] [--rom <dir>]
//
// SOURCE
//   mh-rom-tools/out/4u   armor.json, decorations.json, skills.json,
//                         talismans.json, quests.json, monsters.json,
//                         gathering.json — read from the US game. The source
//                         of every piece, slot count, skill point, skill
//                         step and talisman rule in the app.
//   Two charms' quest levels are not in it: see CHARM_HELD below.
//
// CHECKS (any failure stops the build, nothing is written)
//   - every tree but Torso Up has a ladder on the game's steps, and every
//     step names a skill the bundle has;
//   - every piece, decoration and talisman row names trees the bundle has;
//   - a Torso Up piece has no other skill;
//   - every talisman slot row adds up to 100 and every skill row has a
//     positive top;
//   - every charm has a source (ranks.mjs) or is one of the two held ones.
// The report (docs/data/build-report.txt) lists what is assumed or unknown.
//
// ASSUMPTIONS (ranks.mjs has the full list)
//   - A piece with a recipe and at least one material with no known source
//     is uncertain: it is held to the first level of the rank its name's
//     suffix stands for (" S" High Rank, " X" / " Z" G Rank, any other name
//     Low Rank) as well as to its sourced materials. A fully sourced piece
//     keeps its worked-out level; a piece with no recipe is marked x: 1 and
//     searched at any level (the page's "Uncraftable armor" option).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildRanks, encode, withTop, firstVillage, firstPort, any, same, suffixRank, madeWhen, region, GMAX, NOWHERE } from "./ranks.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = arg("--out", join(ROOT, "docs", "data"));
const ROM = arg("--rom", "C:/Coding Repos/mh-rom-tools/out/4u");
const json = f => JSON.parse(readFileSync(join(ROM, f), "utf8"));

const romArmor = json("armor.json");
const romDecos = json("decorations.json");
const romSkills = json("skills.json");
const romTalismans = json("talismans.json");
const manifest = json("manifest.json");

const errors = [];
const report = [];
const norm = s => String(s).replace(/\s+/g, " ").trim();

// ---- skills -----------------------------------------------------------
// STEP_AT: the totals a tree's skill can change at, negative steps first.
// steps[tree] = the skill id at each of them (0 = none); a positive step the
// tree has no entry for carries the skill of the step below it.
// active[tree] = [[points, name], ...] one entry per distinct skill, at the
// first total that gives it, highest first.
const STEP_AT = [-20, -15, -10, 10, 15, 20, 25, 30];
const P0 = STEP_AT.findIndex(x => x > 0);
const torsoTree = romSkills.trees.find(t => t.name === "Torso Up");
if (!torsoTree || torsoTree.ladder.length) errors.push("Torso Up: not found, or it has a ladder");
const TORSO = torsoTree ? torsoTree.id : 0;
// MAX_ACTIVE: how many skills can be active at once. NOT READ from the game
// for MH4U; set high enough never to apply. (MHFU's is 6, read from its code.)
const skills = { TORSO, MAX_ACTIVE: 99, STEP_AT, trees: {}, steps: {}, names: {}, active: {}, cats: {} };
for (const s of romSkills.skills) skills.names[s.id] = norm(s.name);
const treeId = new Map();
for (const t of romSkills.trees) {
  const name = norm(t.name);
  if (treeId.has(name)) errors.push(`tree name twice: ${name}`);
  if (!(t.id > 0 && t.id < 256)) errors.push(`tree id ${t.id}`);
  treeId.set(name, t.id);
  skills.trees[t.id] = name;
  if (t.id === TORSO) continue; // a flag, not a ladder
  const row = STEP_AT.map(() => 0);
  for (const l of t.ladder) {
    const k = STEP_AT.indexOf(l.points);
    if (k < 0) errors.push(`tree ${name}: a step at ${l.points}`);
    else if (!skills.names[l.skill]) errors.push(`tree ${name}: step ${l.points} names skill ${l.skill}, not in the bundle`);
    else row[k] = l.skill;
  }
  if (!row[P0]) errors.push(`tree ${name}: no skill at +${STEP_AT[P0]}`);
  for (let k = P0 + 1; k < row.length; k++) if (!row[k]) row[k] = row[k - 1];
  for (let k = P0 - 2; k >= 0; k--) if (!row[k]) row[k] = row[k + 1];
  skills.steps[t.id] = row;
  const lad = [];
  for (let k = P0; k < row.length; k++) if (row[k] && row[k] !== (k > P0 ? row[k - 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  for (let k = P0 - 1; k >= 0; k--) if (row[k] && row[k] !== (k < P0 - 1 ? row[k + 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  lad.sort((a, b) => b[0] - a[0]);
  skills.active[t.id] = lad;
}

// ---- armor ------------------------------------------------------------
const CLASS = { Both: 0, Blademaster: 1, Gunner: 2 };
const GENDER = { Both: 0, Male: 1, Female: 2 };
const armor = { head: {}, chest: {}, arms: {}, waist: {}, legs: {} };
const pieceMats = new Map();
const pieceRecipe = new Map(); // piece -> [[material, quantity], ...]
const noRecipe = [];
let nPieces = 0;
for (const e of romArmor) {
  const [slot, idStr] = e.id.split("-");
  const id = Number(idStr);
  const p = e.pieces[0];
  if (e.pieces.length !== 1 || !armor[slot]) { errors.push(`${e.id}: unexpected shape`); continue; }
  const name = norm(e.name);
  if (!name) { report.push(`skipped (no name): ${e.id}`); continue; }
  // A piece with no recipe in the bundle cannot be made at the smithy: the
  // game gives it to the hunter another way. It is marked x: 1 and searched
  // at every quest level (the bundle does not say when it is given) unless
  // the query leaves uncraftable armor out; the page shows its materials as
  // N/A. They are listed in the report.
  const create = p.create || [];
  if (!create.length) noRecipe.push(name);
  const sk = [];
  let torso = false;
  for (const [tn, pts] of p.skills) {
    const t = treeId.get(norm(tn));
    if (!t) { errors.push(`${e.id} ${name}: unknown tree ${tn}`); continue; }
    if (t === TORSO) { torso = true; continue; }
    sk.push([t, pts]);
  }
  if (torso && sk.length) errors.push(`${e.id} ${name}: Torso Up piece with other skills`);
  if (torso && slot === "chest") errors.push(`${e.id} ${name}: Torso Up on a chest piece`);
  if (!(p.slots >= 0 && p.slots <= 3)) errors.push(`${e.id} ${name}: slots ${p.slots}`);
  if (CLASS[e.class] === undefined || GENDER[e.gender] === undefined) errors.push(`${e.id}: class/gender ${e.class}/${e.gender}`);
  if (e.res.length !== 5) errors.push(`${e.id} ${name}: ${e.res.length} resistances`);
  const d = e.defense;
  // res: Fire, Water, Thunder, Ice, Dragon (the bundle's order; build_4u.py).
  armor[slot][id] = {
    n: name, r: e.rarity, c: CLASS[e.class], g: GENDER[e.gender], s: p.slots,
    sk, ...(torso ? { t: 1 } : {}), ...(create.length ? {} : { x: 1 }), res: e.res, d: [d[0], d[d.length - 1]],
  };
  pieceMats.set(armor[slot][id], create.map(m => m[0]));
  pieceRecipe.set(armor[slot][id], create);
  nPieces++;
}

// ---- when each piece can be made (see ranks.mjs) -----------------------
// a: eleven base-13 digits, one per Caravan level 0..10 (0 none, 1-6 Low
// Rank, 6-10 High Rank, 10 G Rank): the least Gathering Hall level (0 none,
// 1-3 Low Rank, 4-7 High Rank, 8-10 = G1-G3) that unlocks the piece at that
// Caravan level; c = not at any level. With both tracks finished (10 and 10)
// every piece is searched.
// An UNCERTAIN piece (a recipe, and a material with no known source) is
// also held to the floor its name's suffix gives it (ranks.mjs, suffixFloor).
const ranks = buildRanks(ROM);
// The same without the Arena quests, to report what counting them changes.
const ranksNoArena = buildRanks(ROM, { arena: false });
const arenaNotes = { mats: [], moved: [], pieces: 0 };
for (const [n, r] of ranks.regions) {
  const o = ranksNoArena.regions.get(n);
  if (!o) arenaNotes.mats.push(n); else if (!same(o, r)) arenaNotes.moved.push(n);
}
const armorMats = new Set([...pieceMats.values()].flat().map(norm));
const rankNotes = { derived: 0, partial: 0, none: 0, unknown: new Map() };
const levelText = r => (r[0] === 0 ? "any level" : `Caravan ${firstVillage(r) || "-"} / Gathering Hall ${firstPort(r) || "-"}`);
const floorNotes = { uncertain: 0, byRank: { "Low Rank": 0, "High Rank": 0, "G Rank": 0 }, changed: [], changedBy: { "Low Rank": 0, "High Rank": 0, "G Rank": 0 } };
for (const slot of Object.keys(armor)) for (const a of Object.values(armor[slot])) {
  const mats = pieceMats.get(a);
  const r = madeWhen(a.n, mats, ranks.ofMaterials);
  for (const u of r.unknown) rankNotes.unknown.set(u, (rankNotes.unknown.get(u) || 0) + 1);
  if (!mats.length || r.unknown.length === mats.length) rankNotes.none++;
  else if (r.unknown.length) rankNotes.partial++;
  else rankNotes.derived++;
  if (!same(withTop(r.base), withTop(ranksNoArena.ofMaterials(mats).a))) arenaNotes.pieces++;
  const reg = r.a;
  if (r.uncertain) {
    const rank = suffixRank(a.n);
    floorNotes.uncertain++; floorNotes.byRank[rank]++;
    if (!same(withTop(reg), withTop(r.base))) {
      floorNotes.changedBy[rank]++;
      floorNotes.changed.push(`${a.n} (${slot}): ${levelText(withTop(r.base))} [${encode(withTop(r.base))}] -> ${levelText(withTop(reg))} [${encode(withTop(reg))}]`);
    }
  }
  a.a = encode(withTop(reg));
  a.v = firstVillage(reg); a.h = firstPort(reg); // first level on each track alone, 0 = never
}

// ---- decorations ------------------------------------------------------
// Only a decoration with a recipe in the bundle is used; one with none
// cannot be made (they are listed in the report). A decoration can be made
// once every material of one of its recipes can be got.
const decos = {};
const noDeco = [], decoUnknown = new Map();
for (const d of romDecos) {
  const sk = d.skills.map(([tn, pts]) => [treeId.get(norm(tn)), pts]);
  if (sk.some(x => !x[0] || x[0] === TORSO)) errors.push(`deco ${d.name}: bad tree`);
  if (!(d.slots >= 1 && d.slots <= 3)) errors.push(`deco ${d.name}: slots ${d.slots}`);
  if (decos[d.id]) errors.push(`deco id twice: ${d.id}`);
  if (!d.recipes || !d.recipes.length) { noDeco.push(norm(d.name)); continue; }
  let a = NOWHERE;
  for (const recipe of d.recipes) {
    const r = ranks.ofMaterials(recipe.map(m => m[0]));
    for (const u of r.unknown) decoUnknown.set(u, (decoUnknown.get(u) || 0) + 1);
    a = any(a, r.a);
  }
  decos[d.id] = { n: norm(d.name), s: d.slots, sk, a: encode(withTop(a)) };
}

// ---- talismans --------------------------------------------------------
// The game's charm generator (0x2f34b8, read 2026-11-21 and again for this
// app): per charm, the first-skill rows [tree, min, max], the chance of a
// second skill, its rows, and 21 rows of the chances of 0-3 slots. How a
// talisman comes out of them is in docs/talismans.js.
const talismans = { charms: [] };
for (const c of romTalismans) {
  const rows = list => list.map(([tn, min, max]) => {
    const t = treeId.get(norm(tn));
    if (!t || t === TORSO) errors.push(`${c.name}: talisman row names ${tn}`);
    if (!(max > 0) || min > max) errors.push(`${c.name}: row ${tn} ${min}..${max}`);
    if (min < -32 || max > 31) errors.push(`${c.name}: row ${tn} ${min}..${max} does not fit a talisman id`);
    return [t, min, max];
  });
  if (c.slots.length !== 21) errors.push(`${c.name}: ${c.slots.length} slot rows`);
  for (const r of c.slots) if (r.length !== 4 || r.reduce((n, x) => n + x, 0) !== 100) errors.push(`${c.name}: slot row ${r}`);
  if (c.skill2Chance > 0 && !c.skill2.length) errors.push(`${c.name}: a second-skill chance and no rows`);
  talismans.charms.push({ n: norm(c.name), s1: rows(c.skill1), c2: c.skill2Chance, s2: rows(c.skill2), slots: c.slots });
}

// From which quest level each charm can be got (ranks.mjs, by the charm
// item's own name): a talisman is searched once a charm that can turn into
// it is available. A charm with no source stops the build, but for the two
// below, which the bundle cannot place:
//   the owner, 2026-12-11: "Not g rank, its the rank beyond g rank really..
//   Level 140 guild quests."
// Guild Quests are not in the bundle and the page has no level past
// Gathering Hall G3, so they are held to G3, on that track alone.
const CHARM_HELD = { "Distorted Charm": region(0, GMAX), "Graven Charm": region(0, GMAX) };
const charms = { names: [], a: [] };
const charmRows = [];
for (const c of talismans.charms) {
  const r = ranks.regions.get(c.n) || CHARM_HELD[c.n];
  if (!r) { errors.push(`${c.n}: no source found for the charm`); continue; }
  // Counting the Arena quests must not move a charm.
  const r0 = ranksNoArena.regions.get(c.n) || CHARM_HELD[c.n];
  if (!r0 || !same(r, r0)) errors.push(`${c.n}: the Arena quests change this charm's level (${r0 ? encode(r0) : "none"} -> ${encode(r)})`);
  const top = withTop(r);
  charms.names.push(c.n); charms.a.push(encode(top));
  charmRows.push(`${c.n}: Caravan ${firstVillage(top) || "-"}, Gathering Hall ${firstPort(top) || "-"}${ranks.regions.get(c.n) ? "" : " (held: not in the data)"}`);
}

// ---- materials --------------------------------------------------------
// What each piece is made from at the smithy: materials[part][id] is a flat
// list of item index, quantity, item index, quantity ...; items[] holds the
// names. The page shows it on a result; the search does not read it.
const materials = { items: [] };
{
  const idx = new Map();
  for (const slot of Object.keys(armor)) {
    materials[slot] = {};
    for (const [id, a] of Object.entries(armor[slot])) {
      const rec = pieceRecipe.get(a);
      if (!rec || !rec.length) continue;
      const flat = [];
      for (const [n, q] of rec) {
        const name = norm(n);
        if (!name || !(q > 0)) errors.push(`${a.n}: material ${n} x${q}`);
        if (!idx.has(name)) { idx.set(name, materials.items.length); materials.items.push(name); }
        flat.push(idx.get(name), q);
      }
      materials[slot][id] = flat;
    }
  }
}

// ---- report and output ------------------------------------------------
const hash = Object.entries(manifest.rom)[0];
report.unshift(
  `ROM bundle made ${manifest.made}; ${hash[0]} ${String(hash[1]).slice(0, 16)}`,
  `armor pieces: ${nPieces} (ROM entries ${romArmor.length}; ${noRecipe.length} with no recipe: searched at every level, materials N/A)`,
  `decorations: ${Object.keys(decos).length} (ROM entries ${romDecos.length}; ${noDeco.length} with no recipe are left out)`,
  `trees: ${Object.keys(skills.trees).length}; ladders: ${Object.keys(skills.active).length}; activated skills: ${Object.keys(skills.names).length}`,
  `talisman charms: ${talismans.charms.length}`,
  `quests counted: ${ranks.counted} (${ranks.arena} of them Arena quests, rewards only); small monsters (counted from each band's first level): ${ranks.smalls.length}`,
  `made-when (Caravan / Gathering Hall): every material sourced ${rankNotes.derived}; some materials without a source ${rankNotes.partial}; no material sourced ${rankNotes.none}`,
  "",
  "-- NOT READ FROM THE GAME --",
  "the limit on how many skills can be active at once (MAX_ACTIVE is set to 99, so it never applies)",
  "how likely each charm is to be found: the app orders talismans by the chance one appraisal of the best charm for them gives them",
  "Distorted and Graven Charms come from level 140 Guild Quests, which are not in the data: they are held to Gathering Hall G3",
  "",
  "-- the first level each charm is found at on one track alone (- = not on that track alone; Gathering Hall 8-10 = G1-G3) --",
  ...charmRows,
  "",
  "-- ARENA QUESTS --",
  "The owner, 2026-12-11, on Arena coins: \"There might be a quest level value we can use potentially\". An Arena quest's rewards count from the Gathering Hall level equal to the quest's own star level; that the Arena opens with the Gathering Hall's stars was not read from the game. Rewards only (the reward rows and the guaranteed one): an Arena quest does not open its monsters' carve or break tables or its map's gathering. Training and Expedition quests are not counted. This is applied before the suffix floor below.",
  `Arena quests counted: ${ranks.arena}`,
  `materials (of anything) with a source only because of them: ${arenaNotes.mats.length}`,
  ...arenaNotes.mats,
  `materials already sourced that they open earlier: ${arenaNotes.moved.length}`,
  ...arenaNotes.moved,
  `armor materials among the newly sourced: ${arenaNotes.mats.filter(n => armorMats.has(n)).length}`,
  ...arenaNotes.mats.filter(n => armorMats.has(n)),
  `armor pieces whose level this alone changed (before the suffix floor): ${arenaNotes.pieces}`,
  "charm levels changed by it: 0 (the build stops if one would)",
  "",
  "-- UNCERTAIN ARMOR: THE SUFFIX FLOOR --",
  "The owner, 2026-12-11: \"If we are uncertain, we can fallback to their suffix, set them to the minimal level for each rank.\" and \"a lot of the time anything like Jaggi is Low Rank, Jaggi S is High rank, and Jaggi X is G Rank\"; but \"Some armors are not in Low Rank, so sometimes you have like Nerscylla and Nerscylla X ... And then some armors are only G Rank like Neset\". So: a piece that has a recipe and at least one material with no known source is uncertain, and is held to its sourced materials AND to the first level of the rank its name's suffix stands for: a name ending \" S\" High Rank (Caravan 6 or Gathering Hall 4), ending \" X\" or \" Z\" G Rank (Caravan 10 or Gathering Hall G1), any other name Low Rank (Caravan 1 or Gathering Hall 1: a base name proves nothing, so this only keeps the piece out with both levels at None). No other suffix or prefix is read. A piece whose materials all have a source keeps its worked-out level; a piece with no recipe is searched at every level; decorations are not floored (no decoration's name ends \" S\", \" X\" or \" Z\"). With both tracks finished every piece is searched.",
  `uncertain pieces: ${floorNotes.uncertain} (by suffix: S ${floorNotes.byRank["High Rank"]}, X/Z ${floorNotes.byRank["G Rank"]}, other ${floorNotes.byRank["Low Rank"]})`,
  `pieces whose level changed because of the floor: ${floorNotes.changed.length} (S ${floorNotes.changedBy["High Rank"]}, X/Z ${floorNotes.changedBy["G Rank"]}, other ${floorNotes.changedBy["Low Rank"]}); old -> new, the first level on each track alone (any level = also with both at None), then the made-when string`,
  ...floorNotes.changed,
  "",
  `-- armor with no recipe in the bundle (${noRecipe.length}); searched at every quest level unless "Uncraftable armor" is off --`,
  ...noRecipe,
  "",
  `-- decorations with no recipe in the bundle (${noDeco.length}); not used --`,
  ...noDeco,
  "",
  `-- gathering tables with no listed quest of their rank on that map (${ranks.quiet.length}); counted from the first level of the rank --`,
  ...ranks.quiet,
  "",
  `-- monsters with reward tables but no counted quest (${ranks.noQuest.length}) --`, ...ranks.noQuest,
  "",
  `-- armor materials with no source in the bundle's quest, monster or gathering data (${rankNotes.unknown.size}); a piece with one is uncertain (the suffix floor above) --`,
  ...[...rankNotes.unknown].sort((x, y) => y[1] - x[1]).map(x => `${x[0]}: ${x[1]} pieces`),
  "",
  `-- decoration materials with no such source (${decoUnknown.size}); they do not hold a decoration back --`,
  ...[...decoUnknown].sort((x, y) => y[1] - x[1]).map(x => `${x[0]}: ${x[1]} recipes`),
  "",
);
if (errors.length) {
  console.error(`BUILD FAILED: ${errors.length} problem(s)`);
  for (const e of errors.slice(0, 80)) console.error("  " + e);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const emit = (file, name, obj) =>
  writeFileSync(join(OUT, file), `// Generated by scripts/build-data.mjs — do not edit.\n(typeof window !== "undefined" ? window : globalThis).${name} = ${JSON.stringify(obj)};\n`);
emit("skills.js", "SS_SKILLS", skills);
emit("armor.js", "SS_ARMOR", armor);
emit("decos.js", "SS_DECOS", decos);
emit("materials.js", "SS_MATERIALS", materials);
emit("talismans.js", "SS_TALISMAN_RULES", talismans);
emit("charms.js", "SS_CHARMS", charms);
writeFileSync(join(OUT, "build-report.txt"), report.join("\n") + "\n");
console.log(report.slice(0, 7).join("\n"));
console.log(`written to ${OUT}`);
