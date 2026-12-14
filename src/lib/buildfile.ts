import type { Build, GemInfo } from './build';
import { startLevel } from './build.ts';
import type { Tree } from './tree';

/**
 * The in-game Build Planner's .build file (GGG "v1 experimental", JSON).
 * Shape checked against real files exported by Mobalytics and Maxroll-style guides (see
 * docs/research-build-sites.md): passives are objects in the order to take them, ids are GGG's
 * PassiveSkills ids; skills are gem paths copied verbatim (mixed Gem/Gems spelling is real).
 */
export type Interval = [number, number];
export interface BuildFile {
  name: string;
  author?: string;
  description?: string;
  ascendancy?: string;
  passives: { id: string; level_interval?: Interval; additional_text?: string }[];
  skills: { id: string; level_interval?: Interval; additional_text?: string; support_skills?: { id: string; level_interval?: Interval }[] }[];
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const NAME_MAX = 40; // every exported name we've seen is cut at 40 characters

/** "1–16" -> 1. Unknown -> 1 (shown from the start rather than never). */
/** Plain ASCII punctuation, like the real exports ("Level 1-13"); the game's font support is unknown. */
const ascii = (t: string) => t.replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...');

const fromLevel = startLevel;

/**
 * Build the file, or say exactly why not. Nothing is guessed: a passive without a GGG id, a gem
 * name we can't find, or a name that matches more than one gem stops the export.
 */
export function toBuildFile(b: Build, tree: Tree, gems: GemInfo[]): { file?: BuildFile; problems: string[] } {
  const problems: string[] = [];
  const cls = tree.cls(b.class);
  if (!cls) return { problems: [`Unknown class ${b.class}.`] };

  const passives: BuildFile['passives'] = [];
  // a refunded passive is shown only until the stage that refunds it (level_interval's end)
  const until = (id: string, si: number) => {
    const j = b.stages.findIndex((s, k) => k > si && (s.refund ?? []).includes(id));
    return j < 0 ? 100 : fromLevel(b.stages[j].levels);
  };
  b.stages.forEach((s, si) => {
    s.passives.forEach((id, i) => {
      const gid = tree.node(id)?.gid;
      const name = tree.view(id, b.class)?.name ?? id;
      if (!gid) { problems.push(`Passive ${name} (${id}) has no game id in the ${tree.data.patch} data.`); return; }
      const end = until(id, si);
      passives.push({ id: gid, level_interval: [fromLevel(s.levels), end], additional_text: `Stage ${ROMAN[si]}, step ${i + 1} of ${s.passives.length}: ${s.name}${end < 100 ? `. Refund at level ${end}` : ''}` });
    });
  });

  const gemId = (name: string, support: boolean) => {
    const hits = gems.filter((g) => g.name.toLowerCase() === name.toLowerCase() && g.support === support && g.id);
    if (hits.length === 1) return hits[0].id!;
    problems.push(hits.length ? `"${name}" matches ${hits.length} different gems; can't tell which.` : `No ${support ? 'support' : 'skill'} gem named "${name}" in the data.`);
    return null;
  };

  // each gem once, from the first stage that uses it until the stage after the last one that does
  // (supports the same, per skill); its jobs per stage become the note
  const endAfter = (si: number) => (si + 1 < b.stages.length ? fromLevel(b.stages[si + 1].levels) : 100);
  const skills: BuildFile['skills'] = [];
  const seen = new Map<string, BuildFile['skills'][number]>();
  b.stages.forEach((s, si) => {
    for (const k of s.skills) {
      const key = k.gem.toLowerCase();
      const role = [k.role, k.note].filter(Boolean).join('. ');
      const prev = seen.get(key);
      if (prev) {
        if (role && !prev.additional_text?.includes(`: ${role}.`)) prev.additional_text = `${prev.additional_text ? prev.additional_text + ' ' : ''}Stage ${ROMAN[si]}: ${role}.`;
        prev.level_interval = [prev.level_interval![0], endAfter(si)];
        for (const n of k.supports) {
          const sid = gemId(n, true);
          if (!sid) continue;
          const had = prev.support_skills?.find((x) => x.id === sid);
          if (had) had.level_interval = [had.level_interval![0], endAfter(si)];
          else (prev.support_skills ??= []).push({ id: sid, level_interval: [fromLevel(s.levels), endAfter(si)] });
        }
        continue;
      }
      const id = gemId(k.gem, false);
      if (!id) continue;
      const sk: BuildFile['skills'][number] = { id, level_interval: [fromLevel(s.levels), endAfter(si)] };
      if (role) sk.additional_text = `Stage ${ROMAN[si]}: ${role}.`;
      const sup = k.supports.map((n) => gemId(n, true)).filter((x): x is string => !!x).map((sid) => ({ id: sid, level_interval: [fromLevel(s.levels), endAfter(si)] as Interval }));
      if (sup.length) sk.support_skills = sup;
      seen.set(key, sk);
      skills.push(sk);
    }
  });

  let ascendancy: string | undefined;
  if (b.ascendancy) {
    ascendancy = tree.ascendancyId(b.class, b.ascendancy) ?? undefined;
    if (!ascendancy) problems.push(`Unknown ascendancy ${b.ascendancy}.`);
  }

  const stagesText = b.stages.map((s, i) => `${ROMAN[i]}. ${s.name} (levels ${s.levels}, ${s.passives.length} points)`).join('\n');
  const file: BuildFile = {
    name: `${b.title} - ${b.class}`.slice(0, NAME_MAX),
    author: 'Murkwood',
    description: `${b.summary}\n\n${stagesText}${b.ascendancy ? '' : '\n\nAscendancy not chosen yet.'}\nPatch ${b.patch}. Not affiliated with Grinding Gear Games.`,
    ...(ascendancy ? { ascendancy } : {}),
    passives,
    skills,
  };
  file.name = ascii(file.name);
  file.description = ascii(file.description!);
  for (const p of file.passives) if (p.additional_text) p.additional_text = ascii(p.additional_text);
  for (const k of file.skills) if (k.additional_text) k.additional_text = ascii(k.additional_text);
  return problems.length ? { problems } : { file, problems };
}

/** 4-space JSON, like GGG's example and the sites' exports. */
export const serializeBuildFile = (f: BuildFile) => JSON.stringify(f, null, 4);
export const buildFileName = (f: BuildFile) => `${f.name.replace(/[\\/:*?"<>|]/g, '')}.build`;
