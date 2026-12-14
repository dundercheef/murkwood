// Loads the patch-stamped snapshot produced by scripts/build-data.ts.
import { Tree, type TreeData } from './tree';
import type { SpriteData } from '../tree/renderer';
import type { GemInfo } from './build';

export interface GemFile {
  patch: string;
  note: string;
  source: { repo: string; commit: string; date: string; version: string; verifiedFor1_0: boolean } | null;
  /** the extracted 1.0 game files every gem was checked against */
  game?: { repo: string; commit: string; date: string; checked: number; missing: string[] } | null;
  gems: (GemInfo & { req: { str: number; dex: number; int: number }; tier: number })[];
}

export interface GameData {
  patch: string;
  tree: Tree;
  sprites: SpriteData;
  gems: GemFile;
  images: Map<string, HTMLImageElement>;
}

const base = import.meta.env.BASE_URL;
const json = async <T,>(p: string): Promise<T> => {
  const r = await fetch(base + p);
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};

// Only the atlases the tree view needs; class art is fetched for the chosen class.
const ATLASES = ['skills', 'skills-disabled', 'frame', 'group-background', 'background', 'mastery-effect-disabled'];

export async function loadGameData(className: string): Promise<GameData> {
  const { current } = await json<{ current: string }>('data/manifest.json');
  const dir = `data/${current}/`;
  const [treeData, sprites, gems] = await Promise.all([
    json<TreeData>(dir + 'tree.json'),
    json<SpriteData>(dir + 'sprites.json'),
    json<GemFile>(dir + 'gems.json'),
  ]);
  const want = new Set([...ATLASES, `background-${className.toLowerCase()}`]);
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    sprites.atlases.filter((a) => want.has(a.name)).map(
      (a) => new Promise<void>((res) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => { images.set(a.image, img); res(); };
        img.onerror = () => res();
        img.src = base + dir + a.image;
      }),
    ),
  );
  return { patch: current, tree: new Tree(treeData), sprites, gems, images };
}
