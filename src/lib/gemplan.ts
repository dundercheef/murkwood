// What to do with an uncut gem, and where each gem pick came from. Shared by the app and the agent.
import { stageFor, type Build, type GemInfo, type Source } from './build.ts';

export type UncutKind = 'skill' | 'spirit' | 'support';
export interface Advice { action: 'make' | 'level'; gem: string; why: string; source?: string; stage?: number }

/** How a source was read, in words the player can judge. */
export function sourceLabel(s?: Source): string {
  if (!s) return 'no source';
  const how = s.seen === 'full' ? 'read in full' : s.seen === 'data' ? 'read from its data' : s.seen === 'snippets' ? 'search snippets only, not read' : s.seen === 'own' ? 'own planning' : 'how it was read not recorded';
  return `${s.author ? `${s.author}, ` : ''}${s.title} · ${how}`;
}

/**
 * Advice for an uncut gem of `kind` and `level`, best first:
 *  1. what the build's guide says for that gem,
 *  2. a planned gem you don't have yet that this uncut gem can make (current stage, then the next ones),
 *  3. leveling a planned gem you have below that level (uncut skill and spirit gems can, per the game's
 *     own item text: "Creates a Skill Gem or Level an existing gem to level N").
 * Gem tiers and which uncut gem makes what come from the 1.0 game files (gems.json).
 */
export function adviseUncut(b: Build, gems: GemInfo[], kind: UncutKind, level: number): Advice[] {
  const by = (name: string, support: boolean) =>
    gems.find((g) => g.name.toLowerCase() === name.toLowerCase() && g.support === support);
  const cur = stageFor(b);
  const have = new Map((b.character?.skills ?? []).map((s) => [s.gem.toLowerCase(), s]));
  const haveSup = new Set((b.character?.skills ?? []).flatMap((s) => s.supports ?? []).map((n) => n.toLowerCase()));
  const out: Advice[] = [];
  const add = (a: Advice) => { if (!out.some((o) => o.action === a.action && o.gem === a.gem)) out.push(a); };
  const ahead = b.stages.map((s, i) => ({ s, i })).filter(({ i }) => i >= cur);

  for (const u of b.uncut ?? []) {
    if (u.kind !== kind || u.level > level) continue;
    if (u.action === 'make' && (kind === 'support' ? haveSup.has(u.pick.toLowerCase()) : have.has(u.pick.toLowerCase()))) continue;
    add({ action: u.action, gem: u.pick, why: u.why ?? '', source: u.source });
  }

  if (kind === 'support') {
    for (const { s, i } of ahead) for (const k of s.skills) for (const sup of k.supports) {
      const g = by(sup, true);
      if (g && (g.tier ?? 99) <= level && !haveSup.has(sup.toLowerCase()))
        add({ action: 'make', gem: sup, why: `For ${k.gem}`, source: k.source, stage: i });
    }
    return out;
  }

  for (const { s, i } of ahead) for (const k of s.skills) {
    const g = by(k.gem, false);
    if (!g || g.uncut !== kind || (g.tier ?? 99) > level || have.has(k.gem.toLowerCase())) continue;
    add({ action: 'make', gem: k.gem, why: k.role ?? '', source: k.source, stage: i });
  }
  // level up: planned gems you have, current stage first, lowest level first within it
  const planned = ahead.flatMap(({ s }) => s.skills.map((k) => k.gem.toLowerCase()));
  const lv = [...have.values()]
    .filter((h) => { const g = by(h.gem, false); return g && g.uncut === kind && (g.tier ?? 0) > 0 && h.level < level && planned.includes(h.gem.toLowerCase()); })
    .sort((a, z) => planned.indexOf(a.gem.toLowerCase()) - planned.indexOf(z.gem.toLowerCase()) || a.level - z.level);
  for (const h of lv) add({ action: 'level', gem: h.gem, why: `Level ${h.level} now` });
  return out;
}
