// ranks.mjs — from which quest level can a piece of armor be made?
//
// The game has two quest tracks (the levels and ranks are the ROM bundle's
// own, quests.json):
//   Caravan         1-6 stars Low Rank, 6-10 stars High Rank, 10 stars G Rank   level 1..10
//   Gathering Hall  1-3 stars Low Rank, 4-7 stars High Rank, G1-G3 G Rank       level 1..10
// (G1-G3 are levels 8-10). In the code the Caravan is the "village" track
// (V) and the Gathering Hall the "port" track (P), the names this module had
// in the MH3U app it was copied from.
// A piece can be made once every one of its materials can be got, and a
// material may come from either track. This module works that out from the
// ROM bundle (mh-rom-tools/out/4u):
//
//   quests.json     each quest's track, level, rank, locale, monsters, rewards
//   monsters.json   carve / break / shiny / capture / frenzy tables per rank
//   gathering.json  gathering points per map and rank
//
// A REGION answers "is it available to a hunter at Caravan level v and
// Gathering Hall level p?" for every pair. It is 11 numbers, one per Caravan
// level 0..10: the least Gathering Hall level that is enough at that Caravan
// level (0 = none needed, NEVER = not at any level). Regions are joined with
// any() and all(). In the data files a region is eleven base-13 digits.
//
// ASSUMPTIONS (stated in build-report.txt too):
//   - A monster's Low Rank table applies from the first Low Rank quest it is
//     in on each track, its High Rank table from the first High Rank quest,
//     its G Rank table from the first G Rank quest. A large monster in a
//     delivery or survival quest counts only when the objective names it.
//     A quest that only asks to repel a monster counts like a hunt.
//   - No quest lists small monsters. A small monster counts from the first
//     level of each band (Caravan Low 1, High 6, G 10; Gathering Hall Low 1,
//     High 4, G 8).
//   - A map's gathering table for a rank applies from the first quest of that
//     rank set on that map, per track; on a map no listed quest of that rank
//     is set on, from the first level of each band of that rank.
//   - An Arena quest's rewards count from the Gathering Hall level equal to
//     the quest's own star level; that the Arena opens with the Gathering
//     Hall's stars was not read from the game (the owner, 2026-12-11, on
//     Arena coins: "There might be a quest level value we can use
//     potentially"). Its rewards only (the reward rows and the guaranteed
//     one): its monsters' tables and its map's gathering are not opened by it.
//   - Training and Expedition quests are not counted.
//   - Combinations, shops, trades, the Wycoon and Guild Quests are not read
//     here. A material with no source found is listed in the report. On its
//     own it does not hold a piece back, but a piece with a recipe and such
//     a material is UNCERTAIN, and is held to the first level of the rank its
//     name's suffix stands for as well as to its sourced materials
//     (suffixFloor below; the owner's rule of 2026-12-11): " S" High Rank,
//     " X" or " Z" G Rank, any other name Low Rank. No other suffix or
//     prefix is read. A piece whose materials all have a source is never
//     touched by its name; a piece with no recipe is searched at any level.
//     Decorations are not floored: none of their names ends that way.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const VMAX = 10, GMAX = 10, NEVER = 12;
// Available from village level vm (0 = never there) or port level gm (0 = never there).
export function region(vm, gm) {
  const a = new Uint8Array(VMAX + 1);
  for (let v = 0; v <= VMAX; v++) a[v] = vm && v >= vm ? 0 : gm || NEVER;
  return a;
}
export const any = (a, b) => a.map((x, i) => Math.min(x, b[i]));
export const all = (a, b) => a.map((x, i) => Math.max(x, b[i]));
export const same = (a, b) => a.every((x, i) => x === b[i]);
export const NOWHERE = region(0, 0), ANYWHERE = new Uint8Array(VMAX + 1);
export const encode = a => Array.from(a, x => x.toString(13)).join("");
// With both tracks finished every piece is searched.
export const withTop = a => { const b = Uint8Array.from(a); b[VMAX] = Math.min(b[VMAX], GMAX); return b; };
// The first level a region opens at on one track alone (0 = never).
export const firstPort = a => (a[0] <= GMAX ? a[0] : 0);
export const firstVillage = a => { for (let v = 1; v <= VMAX; v++) if (a[v] === 0) return v; return 0; };

const TRACK = { Caravan: "V", "Gathering Hall": "P" };
const RANKS = ["Low Rank", "High Rank", "G Rank"];
// band = track + rank; its first level
const FIRST = {
  "V|Low Rank": region(1, 0), "V|High Rank": region(6, 0), "V|G Rank": region(10, 0),
  "P|Low Rank": region(0, 1), "P|High Rank": region(0, 4), "P|G Rank": region(0, 8),
};
// The floor an UNCERTAIN piece's name gives it (see ASSUMPTIONS): the first
// level, on either track, of the rank its suffix stands for. A base name
// proves nothing about the rank (some armor starts in High or G Rank), so
// it only gets the least level of the lowest rank.
export const suffixRank = name => (/ S$/.test(name) ? "High Rank" : / [XZ]$/.test(name) ? "G Rank" : "Low Rank");
export const suffixFloor = name => { const r = suffixRank(name); return any(FIRST["V|" + r], FIRST["P|" + r]); };
// When a piece can be made: mats are its recipe's material names, ofMaterials
// is buildRanks().ofMaterials. A piece with a recipe and a material with no
// source is uncertain and takes its name's floor too; any other piece keeps
// what its materials give (base).
export function madeWhen(name, mats, ofMaterials) {
  const r = ofMaterials(mats);
  const uncertain = mats.length > 0 && r.unknown.length > 0;
  return { a: uncertain ? all(r.a, suffixFloor(name)) : r.a, base: r.a, uncertain, unknown: r.unknown };
}
const bandsOf = rank => Object.keys(FIRST).filter(b => b.endsWith("|" + rank));
const at = (track, level) => (track === "V" ? region(level, 0) : region(0, level));
const clean = s => String(s).replace(/\s+/g, " ").trim();

// opts.arena === false leaves the Arena quests out (the build compares the two).
// Of an Arena quest's rewards only its coins and tickets count: the other rows
// (Well-done Steak, Voucher, Lifepowder...) are things made or bought elsewhere,
// and an Arena row must not become their only, late, source.
const arenaItem = n => /\b(Coin|Ticket)\b/.test(String(n));
export function buildRanks(dir, opts = {}) {
  const json = f => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const regions = new Map(), why = new Map();
  const add = (name, reg, src) => {
    const n = clean(name);
    if (!n || same(reg, NOWHERE)) return false;
    const old = regions.get(n) || NOWHERE, now = any(old, reg);
    if (same(old, now)) return false;
    regions.set(n, now);
    (why.get(n) || why.set(n, []).get(n)).push(`${encode(reg)} ${src}`);
    return true;
  };
  const note = (map, key, band, reg) => {
    const o = map.get(key) || map.set(key, {}).get(key);
    o[band] = o[band] ? any(o[band], reg) : reg;
  };

  const monsters = json("monsters.json").monsters;
  const allNames = monsters.map(m => m.name);
  // Does a large monster listed for a quest count as huntable in it? Yes
  // unless the quest is a delivery or a survival; then only when the
  // objective names it, and not as part of a longer monster name.
  const target = (objective, name) => {
    const o = clean(objective).toLowerCase(), n = name.toLowerCase();
    if (!/^(deliver|survive)/.test(o)) return true;
    if (!o.includes(n)) return false;
    return !allNames.some(x => x.length > name.length && x.toLowerCase().includes(n) && o.includes(x.toLowerCase()));
  };

  // Quests: rewards; where each monster appears; when each map opens.
  const seen = new Map();  // monster name -> { band: region }
  const maps = new Map();  // map name -> { band: region }
  let counted = 0, arena = 0;
  for (const q of json("quests.json")) {
    // An Arena quest: its rewards alone, as a Gathering Hall quest of its level.
    if (q.category === "Arena" && opts.arena !== false && RANKS.includes(q.rank) && q.level >= 1 && q.level <= GMAX) {
      arena++;
      const reg = at("P", q.level);
      for (const slot of q.rewards || []) {
        for (const it of slot.items || []) if (arenaItem(it[0])) add(it[0], reg, `Arena quest ${q.title}`);
        if (slot.guaranteed && slot.guaranteed[0] && arenaItem(slot.guaranteed[0])) add(slot.guaranteed[0], reg, `Arena quest ${q.title} (guaranteed)`);
      }
      continue;
    }
    const track = TRACK[q.category];
    if (!track || !RANKS.includes(q.rank)) continue;
    counted++;
    const reg = at(track, q.level), band = `${track}|${q.rank}`;
    for (const slot of q.rewards || []) for (const it of slot.items || []) add(it[0], reg, `quest ${q.title}`);
    for (const [, name] of q.monsters || []) if (target(q.objective, name)) note(seen, name, band, reg);
    if (q.locale) note(maps, q.locale, band, reg);
  }

  // Monsters.
  const noQuest = [], smalls = [];
  for (const m of monsters) {
    if (m.small) smalls.push(m.name);
    const s = seen.get(m.name) || {};
    let used = false;
    for (const rank of Object.keys(m.rewards || {})) {
      let reg = NOWHERE;
      for (const band of bandsOf(rank)) {
        const r = m.small ? FIRST[band] : s[band];
        if (r) reg = any(reg, r);
      }
      if (same(reg, NOWHERE)) continue;
      used = true;
      for (const kind of Object.keys(m.rewards[rank])) for (const t of m.rewards[rank][kind]) for (const row of t.rows || [])
        add(row[1], reg, `${m.name} ${kind} ${rank}`);
    }
    if (!used) noQuest.push(m.name);
  }

  // Gathering.
  const quiet = [];
  const items = (p, out) => {
    for (const it of p.items || []) out.push(it[0]);
    for (const o of p.outcomes || []) items(o, out);
    return out;
  };
  for (const map of json("gathering.json")) {
    const here = maps.get(map.name);
    for (const r of map.ranks) {
      let reg = NOWHERE, fell = false;
      for (const band of bandsOf(r.rank)) {
        if (here && here[band]) reg = any(reg, here[band]);
      }
      if (same(reg, NOWHERE)) { fell = true; for (const band of bandsOf(r.rank)) reg = any(reg, FIRST[band]); }
      if (fell) quiet.push(`${map.name} ${r.rank}`);
      for (const area of r.areas) for (const p of area.points) for (const n of items(p, [])) add(n, reg, `${map.name} ${area.name} ${r.rank}`);
    }
  }

  // names: the materials. A material with no source does not hold the piece
  // back here (the build floors such a piece by its name). Returns { a, unknown }; a is NOWHERE-free: with nothing known it is
  // ANYWHERE.
  function ofMaterials(names) {
    let a = ANYWHERE;
    const unknown = [];
    for (const raw of names) {
      const n = clean(raw), r = regions.get(n);
      if (!r) { unknown.push(n); continue; }
      a = all(a, r);
    }
    return { a, unknown };
  }
  return { regions, why, ofMaterials, noQuest, smalls, quiet, counted: counted + arena, arena };
}
