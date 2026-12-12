# MH4U Equipment Set Finder

Pick the armor skills you want; the app searches every combination of Monster Hunter 4 Ultimate armor, talismans
and decorations for sets that activate them. Built on the MH3U Equipment Set Finder (itself built on the MHFU one).

Game data was extracted from the 3DS ROM for the US version.

Every set is totalled a second time by separate code (`docs/engine.js`, through `docs/guard.js`) before it is shown.
A set that fails that check is dropped, counted in the status line and logged to the console.

## Talismans

The talisman is the sixth part of a set. MH4U has no talisman tables: a talisman is made when a charm is appraised,
by rules read from the game's code (`docs/talismans.js` describes them; `docs/data/talismans.js` holds each charm's
skill rows and slot chances). **Talismans** chooses which a search may use:

- **None** no talisman;
- **Slotted** any talisman, for its slots alone (shown as "Any Talisman" with 1, 2 or 3 slots);
- **1-Skill** also talismans with one skill;
- **2-Skill** every talisman;
- **User** only the talismans you enter (Add a talisman), whatever they are.

Slotted, 1-Skill and 2-Skill use only talismans a charm can give, and only charms that can be got at the quest
levels chosen (`docs/data/charms.js`): a talisman is searched once any charm that can turn into it is available,
and "likeliest" counts those charms alone. Your own talismans (User, or a pinned one) are used at any level. Each armor combination is listed once, with the likeliest kind of talisman that completes it, or with none
when none is needed. Pin a talisman (Pin a piece, Talisman) to search with your own.

## Run

    node scripts/dev-server.mjs 8143

Plain JavaScript, no build step, served from `docs/`.

## Data

    node scripts/build-data.mjs       # docs/data/*.js from mh-rom-tools' out/4u

`docs/data/build-report.txt` lists what is assumed, left out or not known.

## Tests

    node scripts/test-engine.mjs        # the checker; talismans.js against a step-by-step simulation of the generator
    node scripts/test-search.mjs        # solver vs brute force on small tables, then real requests

## Known limits

- Quest-level limits (Caravan 1-10 stars, Gathering Hall 1-7 stars and G1-G3) are worked out per piece and
  decoration from the ROM bundle's quest, monster and gathering data by `scripts/ranks.mjs`. The assumptions are
  listed at the top of that file and in the build report.
- An Arena quest's rewards (coins and the like) count from the Gathering Hall level equal to the quest's own star
  level; that the Arena opens with the Gathering Hall's stars was not read from the game. Its monsters' tables and
  its map's gathering are not opened by it.
- Materials with no source there (tickets, shop, trade, Expedition and Guild Quest items) do not hold a piece back
  by themselves, but a piece with a recipe and such a material is uncertain: it is also held to the first level of
  the rank its name's suffix stands for. A name ending " S" is held to High Rank (Caravan 6 or Gathering Hall 4),
  one ending " X" or " Z" to G Rank (Caravan 10 or Gathering Hall G1), any other name to Low Rank (Caravan 1 or
  Gathering Hall 1). No other suffix or prefix is read; a piece whose materials all have a source keeps its
  worked-out level. The build report lists every piece the floor moved.
- A charm's quest level is the first quest reward or gathering point it is listed at. Distorted and Graven Charms
  come from level 140 Guild Quests, which are not in the data: they are held to Gathering Hall G3, whatever the
  Caravan level.
- Armor with no recipe in the ROM bundle (35 pieces, marked `x` in `docs/data/armor.js`) is given to the hunter another way: it is searched at every quest level and its materials show as N/A. **Uncraftable armor** set to No leaves it out of the search (a pinned piece is still used); the default is Yes. Decorations with no recipe are left out (87).
- Relic (excavated) armor and weapons are not part of the search.
- No limit on the number of active skills has been read from the game; none is applied.
- "Likeliest" is the chance one appraisal of the best charm for a kind of talisman gives one of that kind. How
  often each charm is found is not counted.
- Talismans offered for their slots alone are ones with a single skill; with negative skills hidden, a set that
  only some other talisman's spare points would clear is not looked for.
