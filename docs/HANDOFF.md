# Where we left off (2026-12-13)

## Done in v1
- Data pipeline. `scripts/build-data.ts` snapshots GGG's tree export (73854d1, "1.0.0 preview") and PoB2 dev gem names (868135a, unverified for 1.0).
- Shared logic. `src/lib/tree.ts` and `src/lib/build.ts` are used by both the app and the agent CLI (`npm run agent -- check|explain|find|route|unroute`).
- Seed build. `builds/witch-contagion-minions.json` has 3 stages and 45 points. Every node is routed by the CLI and validated, and every note carries a source and is marked unverified.
- App screens: Character, Guide (with the ascendancy pick), canvas Tree (stage tabs, numbered order, search, "I took this"), Gems and Gear.
- PWA. Manifest, Witch-art icon and an offline service worker (offline reload tested).
- Sync. `builds/*.json` through the GitHub contents API. It sends the file version it last read, so a change made elsewhere shows up as a conflict instead of being overwritten.
- CI. `.github/workflows/pages.yml` runs the build check and tests, then the Pages deploy.

## Next
1. Create the GitHub repo `dundercheef/poe2-build-app` (public, because free Pages needs it), push, then Settings → Pages → Source: GitHub Actions.
2. On each device, open the Sync sheet and add a fine-grained token (this repo only, Contents read and write).
3. Mark the nodes you've actually taken on the tree. The character's passives start empty because the snapshot didn't include the tree.
4. Choose the ascendancy (Infernalist or Lich) in the Guide.
5. When PoB2 ships 1.0 support: re-run `npm run data`, add support gems to stages, and remove the "unverified" flags that this confirms.

## Lessons (copy these to brain: Findings - PoE2 Build App)
- Class node swaps. `classes[].overridePairs` maps a node to an entry in `skillOverrides`. Witch: 4739 Spell Damage → Spell and Minion Damage, 64046 Principal Infusion → Entropy. Always use `tree.view(id, class)`.
- Node names repeat (there are two "Living Death" nodes). The agent refuses ambiguous names.
- `out` holds 6,612 links but `connections` (arc geometry) covers only 2,227. Draw every link from `out`, and take arc centres from either end's `connections`.
- Atlas `meta.scale` is 0.5, so the world size of a sprite is its pixel size ÷ 0.5. The class art (1500 px) is good for hero art and the icon. Node icons are only 34 px.
- Floating dust particles were too distracting for Manny (removed 2026-12-14); keep backgrounds still apart from the slow light.
- shaders 5.0.1 imports from `shaders/js` and `shaders/core/<Name>`. Headless Chromium gets WebGPU with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`.
- Support suggestions matched on gem tags were misleading (mostly Lineage supports), so they're removed until real 1.0 data exists.
- Service worker: clone the response before returning it, or nothing gets cached.
