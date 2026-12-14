# How the other PoE2 build sites work (researched 2026-12-14)

mobalytics.gg, maxroll.gg and pathofexile.com can't be opened from the cloud session, so this comes from
search results, third-party guides and two open-source tools read on GitHub. Anything marked
**unverified** needs checking in game.

## The big one: GGG's in-game Build Planner (since 0.5)
The game has its own Build Planner. It loads a **`.build` file** (JSON, GGG "v1 experimental") and shows the
build inside the game: it highlights the next passives on your real tree and shows the build's skills,
supports and gear. That's how Mobalytics and Maxroll "sync": they don't read your progress into their
site, they push their plan into the game, and the game tracks progress itself.

How a build gets into the game:
- **PC / Steam Deck:** drop the file in `Documents\My Games\Path of Exile 2\BuildPlanner`.
- **Any platform, via your account:** upload the file at `pathofexile2.com/my-account/builds/upload`,
  or subscribe to a guide on a site that publishes to GGG. Recent guides say subscriptions and uploads show
  up in the planner on **PS5 and Xbox** too. **Confirmed on the player's PS5** (2026-12-14); one older source said PC only.
  Subscriptions follow the author's later edits; an uploaded file has to be uploaded again after changes.
  2026-12-14: the player uploaded our exported Rotting Host file at pathofexile2.com and the site accepted
  it, and the build showed in the Build Planner on the player's PS5.

The format (from GGG's docs as quoted by PraedythXIV/poe2-build-converter, MIT, read 2026-12-14):
```
{ name, author?, link?, description?, ascendancy?,
  passives?: (id | { id, level_interval?: n | [from, to], weapon_set?, additional_text? })[],
  skills?:   (id | { id, level_interval?, additional_text?, support_skills?: (id | {id, level_interval?, additional_text?})[] })[],
  inventory_slots?: { inventory_id, slot_x?, slot_y?, level_interval?, unique_name?, additional_text? }[] }
```
- Passive ids are GGG's `PassiveSkills` string ids (`spells18` for node 4739); our tree export has them as `id`.
- Skill ids are gem paths (`Metadata/Items/Gems/SkillGem...`), spelled exactly as GGG has them; PoB2's
  `Gems.lua` `gameId` has them. The game rejects wrong ids, and the converter found some by testing in game.
- No stats, gem levels or quality; rare items are just text. `link` shows as a button (allow-listed domains).
- **Unverified:** whether the planner wants the base id for class-swapped nodes (node 64046 is
  `lightning34` "Principal Infusion", which the Witch sees as Entropy). Probably yes, since the game applies
  the swap.

## What we verified for our exporter (2026-12-14)
- All 5,422 node number -> id pairs in our tree snapshot match the game's own extracted 1.0 data
  (repoe-fork/poe2 `passive_skill_trees/Default.json`, commit 7e93110, 2026-12-13): 0 mismatches.
- Every passive (45) and skill (6) id in our file exists in that game data; Witch1 (Infernalist) and
  Witch3 (Lich) exist as ascendancy ids.
- Our first four passive ids are the same four that open a real Mobalytics Sorceress export.
- Traps found and handled: PoB2's Gems.lua lists `SkillGemSkeletalSniper` twice with different gameIds
  (Lua keeps the later one, `.../SkillGemSkeletalSniper`, which real PoB exports also use); Unearth and Mana
  Drain really are `Metadata/Items/Gem/...` (singular); Skeletal Warrior is `...SkeletalWarriorWeaponSkill`.
- Real files keep names to 40 characters and use plain ASCII; ours does too.
- Confirmed: the uploaded file shows up in the PS5 Build Planner. Still unconfirmed: whether the planner
  treats `level_interval` exactly as "from this level on". Only the game can confirm these.

## Mobalytics
- Planner: build overview, strengths/weaknesses, gear with priority order, **passive notable priority**,
  atlas tree, quest rewards; exports PoB code, loot filter and in-game build file; "subscribe" pushes the
  guide to your pathofexile.com profile.
- **Build Tracker:** "Track This Build", connect your PoE2 account (GGG OAuth), then it "tracks where you
  are, so you just click the next highlighted passive", next items, gem priority. Follows the guide's
  latest version. Parts are Mobalytics+ (paid). Console support of the tracker isn't stated.

## Maxroll
- PoE2Planner: passive tree, atlas, skills, gear, notes; **variant trees** and **passive progression
  steps**, including a respec step; leveling guides often give two orders (damage first vs. movement early).
- Generates in-game build files from any guide planner; the planner then highlights the next nodes.

## poe.ninja
- Character browser per league: filter by class/skill/item, open a character to see gear, passives, gems
  and stats; stats come from Path of Building; one click exports to PoB. Ladder data, not personal sync.

## Path of Building 2 (and pobb.in)
- Character import needs GGG OAuth (authorization code + PKCE, scope `account:characters`; realms include
  `sony`). Import is a one-off snapshot, not live sync. Sharing is a pobb.in link. 0.25.0 (Dec 11) has the 1.0
  tree. Our app takes gem names and tags from it.

## What this means for us
1. **Export our plan as a `.build` file** the player uploads once at pathofexile2.com. It works on PS5, so
   the game itself highlights the next passive while playing and tracks progress: the "sync with the game"
   that was asked for, without OAuth. Stage levels become `level_interval`s, our notes become
   `additional_text`.
2. The live progress tracking Mobalytics sells needs GGG OAuth (application pending; see
   `ggg-oauth-application.md`). Screenshots and tapping passives cover it until then.
3. Ideas worth borrowing: notable priority order; variant orders (damage-first vs. defence-first); a
   respec step; quest rewards per act.

Sources: mobalytics.gg/poe-2/planner/builds, mobalytics.gg/lol/glp/poe2-build-tracker,
maxroll.gg/poe2/news/announcing-the-maxroll-poe2planner-alpha, maxroll.gg/poe2/getting-started/how-to-use-the-in-game-build-planner,
poe.ninja/posts/launching-builds, pathofexile.com/developer/docs (authorization, reference, game#buildplanner),
games.gg/path-of-exile-2/guides/path-of-exile-2-build-planner-guide, outputlag.com/guides/path-of-exile-2-build-planner-import-build-1-0,
poe2buildfile.com/poe2-build-file-console, github.com/PraedythXIV/poe2-build-converter (README, ARCHITECTURE.md, src/convert/types.ts).
