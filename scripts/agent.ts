// The agent's hands: read, explain and edit builds/*.json against the patch-stamped tree.
// Same Tree/validate code the app runs, so the agent and the app can never disagree.
//
//   npm run agent -- check                       validate every build
//   npm run agent -- explain <build> [stage#]    stages, nodes, stats in plain text
//   npm run agent -- find <text> [class]         search node names and stats
//   npm run agent -- route <build> <stage#> <node id or exact name>...
//                                                append the fewest-points path to each target
//   npm run agent -- unroute <build> <node id or name>    drop a node (and anything cut off after it)
//   npm run agent -- new "<title>" <Class> "<character>" [platform] [level]   start a build for any class
//   npm run agent -- stage <build> add | <n> "<name>" [levels]                add or rename a stage
//   npm run agent -- classes                    playable classes, start nodes, ascendancies
//   npm run agent -- atlas                      regenerate docs/tree-reference.md (the whole tree, for planning)
//   npm run agent -- own <build> <node id or exact name>...  mark passives the player has actually taken
//   npm run agent -- inbox                       list screenshot batches waiting in inbox/
//   npm run agent -- buildfile <build> [out]     write the in-game Build Planner .build file

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { Tree } from '../src/lib/tree.ts';
import { routeTo, unroute, newBuild, blankStage, nextLevels } from '../src/lib/plan.ts';
import { toBuildFile, serializeBuildFile, buildFileName } from '../src/lib/buildfile.ts';
import { validate, passivesThrough, type Build, type GemInfo } from '../src/lib/build.ts';

const manifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
const PATCH = manifest.current;
const tree = new Tree(JSON.parse(readFileSync(`public/data/${PATCH}/tree.json`, 'utf8')));
const gems: GemInfo[] = JSON.parse(readFileSync(`public/data/${PATCH}/gems.json`, 'utf8')).gems;

const file = (id: string) => (id.endsWith('.json') ? id : `builds/${id}.json`);
const load = (id: string): Build => JSON.parse(readFileSync(file(id), 'utf8'));
const save = (id: string, b: Build) => {
  b.updatedAt = new Date().toISOString();
  b.updatedBy = 'agent';
  const issues = validate(b, tree, gems).filter((i) => i.level === 'error');
  if (issues.length) { report(issues); throw new Error('Not saved: the edit breaks the build.'); }
  writeFileSync(file(id), JSON.stringify(b, null, 2) + '\n');
};
const report = (issues: ReturnType<typeof validate>) =>
  issues.forEach((i) => console.log(`${i.level === 'error' ? 'ERROR' : i.level === 'gap' ? 'GAP  ' : 'warn '}  ${i.where}: ${i.msg}`));

const resolve = (q: string, cls: string): string => {
  if (tree.node(q)) return q;
  const exact = Object.keys(tree.data.nodes).filter((id) => tree.view(id, cls)!.name.toLowerCase() === q.toLowerCase() && tree.isMainTree(id));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) throw new Error(`"${q}" matches ${exact.length} nodes (${exact.join(', ')}); use an id`);
  throw new Error(`No node named "${q}" in tree ${tree.patch}`);
};

const [cmd, ...args] = process.argv.slice(2);
switch (cmd) {
  case 'check': {
    // gaps (missing supports, empty stages, claims from unread sources) fail the check too, so work
    // can't be called done with holes in it; --errors-only is for deploys, where a half-planned
    // build made in the app must not block the site
    const errorsOnly = args.includes('--errors-only');
    let bad = 0;
    for (const f of readdirSync('builds').filter((f) => f.endsWith('.json'))) {
      const issues = validate(load(f.replace('.json', '')), tree, gems);
      const errors = issues.filter((i) => i.level === 'error').length;
      const gaps = issues.filter((i) => i.level === 'gap').length;
      bad += errors + (errorsOnly ? 0 : gaps);
      console.log(`${errors || (gaps && !errorsOnly) ? 'FAIL' : 'ok  '}  builds/${f}  (${errors} errors, ${gaps} gaps, ${issues.length - errors - gaps} warnings)`);
      report(issues);
    }
    process.exit(bad ? 1 : 0);
  }
  case 'explain': {
    const b = load(args[0]);
    const only = args[1] ? Number(args[1]) - 1 : -1;
    console.log(`${b.title}  [${b.class}${b.ascendancy ? ' / ' + b.ascendancy : ''}, patch ${b.patch}, tree ${tree.data.source.commit.slice(0, 7)}]`);
    const asc = tree.ascendancyId(b.class, b.ascendancy);
    b.stages.forEach((s, i) => {
      if (only >= 0 && i !== only) return;
      const total = passivesThrough(b, i).length;
      console.log(`\n${i + 1}. ${s.name} (levels ${s.levels}) +${s.passives.length} points, ${total} total`);
      if (s.refund?.length) console.log(`   refund first: ${s.refund.map((id) => `${tree.view(id, b.class, asc)?.name} (#${id})`).join(', ')}`);
      if (s.ascendancyNodes.length) console.log(`   ascendancy: ${s.ascendancyNodes.map((id) => `${tree.view(id, b.class, asc)?.name} (#${id})`).join(', ')}`);
      s.passives.forEach((id, k) => {
        const n = tree.view(id, b.class, asc)!;
        console.log(`   ${String(k + 1).padStart(2)}. ${n.name}${n.kind !== 'normal' ? ` [${n.kind}]` : ''}  ${n.stats.join('; ')}  (#${id})`);
      });
      for (const sk of s.skills) console.log(`   skill: ${sk.gem}${sk.supports.length ? ' + ' + sk.supports.join(', ') : ''}${sk.casts?.length ? ' casting ' + sk.casts.join(', ') : ''}${sk.role ? ` (${sk.role})` : ''}${sk.source ? ` [${sk.source}]` : ''}`);
      for (const n of s.notes) console.log(`   note${n.verified ? '' : ' (unverified)'}: ${n.text} [${n.source}, ${n.patch}]`);
    });
    break;
  }
  case 'find': {
    const [q, cls] = args; // class-aware names when a class is given (the Witch sees some nodes renamed)
    for (const { id, node } of tree.search(q, cls, 25)) console.log(`#${id}  ${node.name} [${node.kind}${node.asc ? ' ' + node.asc : ''}]  ${node.stats.join('; ')}`);
    break;
  }
  case 'route': {
    const [id, stageNo, ...targets] = args;
    const b = load(id);
    const si = Number(stageNo) - 1;
    if (!b.stages[si]) throw new Error(`No stage ${stageNo}`);
    for (const t of targets) {
      const p = routeTo(b, tree, si, resolve(t, b.class));
      if (!p) throw new Error(`${t} is not reachable on the main tree`);
      console.log(`+${p.length}: ${p.map((n) => tree.view(n, b.class)!.name).join(' > ')}`);
    }
    save(id, b);
    console.log(`saved ${file(id)}`);
    break;
  }
  case 'unroute': {
    const [id, , node] = args.length === 3 ? args : [args[0], '', args[1]]; // stage# optional, kept for old habits
    const b = load(id);
    const gone = unroute(b, tree, resolve(node, b.class));
    console.log(`removed ${gone.length} node(s): ${gone.map((n) => tree.view(n, b.class)!.name).join(', ')}`);
    save(id, b);
    break;
  }
  case 'new': {
    // new "<title>" <Class> "<character>" [platform] [level]
    const [title, cls, who, platform = 'PlayStation', level = '1'] = args;
    const c = tree.cls(cls ?? '');
    if (!title || !c?.playable) throw new Error(`usage: new "<title>" <Class> "<character>" [platform] [level]; classes: ${tree.data.classes.filter((x) => x.playable).map((x) => x.name).join(', ')}`);
    const b = newBuild({ title, className: c.name, character: who ?? title, platform, level: Number(level), patch: PATCH });
    save(b.id, b);
    console.log(`made ${file(b.id)} (${c.name})`);
    break;
  }
  case 'stage': {
    // stage <build> add | stage <build> <n> "<name>" [levels]
    const [id, n, name, levels] = args;
    const b = load(id);
    if (n === 'add') b.stages.push(blankStage(b.stages.length + 1, nextLevels(b)));
    else { const st = b.stages[Number(n) - 1]; if (!st) throw new Error(`No stage ${n}`); if (name) st.name = name; if (levels) st.levels = levels; }
    save(id, b);
    console.log(b.stages.map((s, i) => `${i + 1}. ${s.name} (${s.levels}, ${s.passives.length} points)`).join('\n'));
    break;
  }
  case 'atlas': {
    // docs/tree-reference.md: the whole tree in one place, generated from the patch data (never by hand)
    const N = tree.data.nodes;
    const playable = tree.data.classes.filter((c) => c.playable);
    const starts = [...new Map(playable.map((c) => [c.startNode!, playable.filter((x) => x.startNode === c.startNode).map((x) => x.name)])).entries()];
    const dist = new Map<string, Map<string, number>>();
    for (const [st] of starts) {
      const d = new Map([[st, 0]]), q = [st];
      for (let i = 0; i < q.length; i++) for (const nb of tree.adj.get(q[i]) ?? []) {
        const n = N[nb];
        if (d.has(nb) || !n || n.asc || n.kind === 'mastery' || n.kind === 'classStart') continue;
        d.set(nb, d.get(q[i])! + 1); q.push(nb);
      }
      dist.set(st, d);
    }
    const cell = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');
    const head = `| Node | Name | Stats | ${starts.map(([, cs]) => cs.join('/')).join(' | ')} |\n|---|---|---|${starts.map(() => '---:').join('|')}|`;
    const row = (id: string) => `| ${id} | ${cell(N[id].name)} | ${cell(N[id].stats.join('; '))} | ${starts.map(([st]) => dist.get(st)!.get(id) ?? '').join(' | ')} |`;
    const ids = (k: string) => Object.keys(N).filter((id) => N[id].kind === k && !N[id].asc && tree.isMainTree(id)).sort((a, b) => N[a].name.localeCompare(N[b].name));
    const out: string[] = [
      `# Passive tree reference, patch ${tree.data.patch}`,
      '',
      `Generated by \`npm run agent -- atlas\` from GGG's export (${tree.data.source.commit.slice(0, 7)}, "${tree.data.source.message}"). Do not edit by hand; regenerate after a patch.`,
      'Numbers after the stats are the points from each starting area (fewest passives to reach it, as the game paths). Classes that share a start share a column.',
      'Some classes and ascendancies see certain nodes under other names; those are listed at the end. Always check a node for a class with `npm run agent -- find "<name>" <Class>`.',
      '',
      '## Starting areas',
      ...starts.map(([st, cs]) => `- ${cs.join(' and ')}: start node #${st}`),
      '',
      `## Keystones (${ids('keystone').length})`, '', head, ...ids('keystone').map(row), '',
      `## Notables (${ids('notable').length})`, '', head, ...ids('notable').map(row), '',
      '## Ascendancies',
    ];
    for (const c of playable) for (const a of c.ascendancies.filter((x) => tree.ascStart(x.id))) {
      const an = Object.keys(N).filter((id) => N[id].asc === a.id && N[id].kind !== 'ascStart').sort((x, y) => (N[y].kind === 'notable' ? 1 : 0) - (N[x].kind === 'notable' ? 1 : 0) || N[x].name.localeCompare(N[y].name));
      out.push('', `### ${c.name}: ${a.name} (${a.id})`, '', '| Node | Name | Kind | Stats |', '|---|---|---|---|',
        ...an.map((id) => { const v = tree.view(id, c.name, a.id)!; return `| ${id} | ${cell(v.name)} | ${v.kind} | ${cell(v.stats.join('; '))} |`; }));
    }
    out.push('', '## Renamed for a class or ascendancy', '', '| For | Node | Base name | Their name | Their stats |', '|---|---|---|---|---|');
    for (const [who, m] of Object.entries(tree.data.overrides)) for (const [id, o] of Object.entries(m)) {
      out.push(`| ${who} | ${id} | ${cell(N[id]?.name ?? '?')} | ${cell(o.name)} | ${cell(o.stats.join('; '))} |`);
    }
    writeFileSync('docs/tree-reference.md', out.join('\n') + '\n');
    console.log(`wrote docs/tree-reference.md: ${ids('keystone').length} keystones, ${ids('notable').length} notables, ${starts.length} starting areas`);
    break;
  }
  case 'classes': {
    for (const c of tree.data.classes.filter((x) => x.playable)) {
      const asc = c.ascendancies.filter((a) => tree.ascStart(a.id)).map((a) => `${a.name} (${a.id})`);
      console.log(`${c.name}: start #${c.startNode}; ascendancies ${asc.join(', ')}`);
    }
    break;
  }
  case 'own': {
    const [id, ...targets] = args;
    const b = load(id);
    const c = b.character!;
    for (const t of targets) {
      const node = resolve(t, b.class);
      if (!c.passives.includes(node)) c.passives.push(node);
      console.log(`owned: ${tree.view(node, b.class)!.name} (#${node})`);
    }
    save(id, b); // refuses if any owned node doesn't connect to the start
    break;
  }
  case 'inbox': {
    let dirs: string[] = [];
    try { dirs = readdirSync('inbox', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch { /* none */ }
    if (!dirs.length) console.log('inbox is empty');
    for (const d of dirs) console.log(`inbox/${d}: ${readdirSync(`inbox/${d}`).join(', ')}`);
    break;
  }
  case 'buildfile': {
    const { file: f, problems } = toBuildFile(load(args[0]), tree, gems);
    if (!f) { problems.forEach((p) => console.log('ERROR  ' + p)); process.exitCode = 1; break; }
    const out = args[1] ?? buildFileName(f);
    writeFileSync(out, serializeBuildFile(f));
    console.log(`wrote ${out}: ${f.passives.length} passives, ${f.skills.length} skills${f.ascendancy ? ', ascendancy ' + f.ascendancy : ''}`);
    break;
  }
  default:
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(0, 18).join('\n'));
}
