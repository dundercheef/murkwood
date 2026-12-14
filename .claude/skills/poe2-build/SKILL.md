---
name: poe2-build
description: Explain, check or change the player's Path of Exile 2 build (passives, stages, gems, ascendancy) in builds/*.json, the same files the Murkwood app shows. Use for any PoE2 build question or edit in this repo.
---

1. `git pull` first: the app may have changed the build from the phone.
2. Answer from the data, not memory:
   - `npm run agent -- explain <build>` for the current plan (`ls builds/` for ids)
   - `npm run agent -- find "<text>" Witch` to look up nodes (names are the Witch's view)
   - gems: `public/data/<patch>/gems.json` (PoB2 dev data, unverified for 1.0: say so)
3. To change the plan, use `route` / `unroute` (they refuse edits that break the tree), or edit the
   JSON and run `npm run agent -- check`. New notes need `source`, `patch`, `verified`.
4. Character stats are the player's own report; only change them when the player gives new numbers.
5. Commit with a message that says what changed in game terms ("Stage II: path to Necrotised Flesh"),
   push to main. CI re-checks and redeploys; the app picks it up on next open.
6. Tell the player what changed, in plain words, and what is opinion vs. verified.
