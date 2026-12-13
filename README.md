# Rotting Host

A Path of Exile 2 build companion for one Witch: character, stage-by-stage guide, the official passive tree,
gems and gear. It installs on a phone and on Windows as a PWA and syncs through this repo.

- **App**: React + TypeScript + Vite, tree drawn with Canvas 2D from GGG's official sprite atlases.
- **Data**: `npm run data` snapshots [grindinggear/poe2-skilltree-export](https://github.com/grindinggear/poe2-skilltree-export)
  (patch 1.0.0, commit 73854d1) and Path of Building 2 gem names into `public/data/<patch>/`.
- **Build**: `builds/witch-contagion-minions.json`, read and written by both the app and the agent (`CLAUDE.md`).
- **Sync**: the app reads that file through the GitHub API and writes it back with a fine-grained token
  (Contents: read and write, this repo only). Without a token, changes stay on the device.
- **Install**: open the Pages URL. Phone: Share or menu, then Add to Home Screen. Windows (Edge or Chrome): the install icon in the address bar.

Not affiliated with or endorsed by Grinding Gear Games. Tree data and art © Grinding Gear Games.
