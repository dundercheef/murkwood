// The agent's hands: read, explain and edit builds/*.json against the patch-stamped tree.
// Same Tree/validate code the app runs, so the agent and the app can never disagree.
//
//   npm run agent -- check                       validate every build
//   npm run agent -- explain <build> [stage#]    stages, nodes, stats in plain text
//   npm run agent -- find <text> [class]         search node names and stats
//   npm run agent -- route <build> <stage#> <node id or exact name>...
//                                                append the fewest-points path to each target
//   npm run agent -- unroute <build> <stage#> <node id>   drop a node (and anything cut off after it)
//   npm run agent -- own <build> <node id or exact name>...  mark passives the player has actually taken
//   npm run agent -- inbox                       list screenshot batches waiting in inbox/
//   npm run agent -- buildfile <build> [out]     write the in-game Build Planner .build file

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { Tree } from '../src/lib/tree.ts';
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
  issues.forEach((i) => console.log(`${i.level === 'error' ? 'ERROR' : 'warn '}  ${i.where}: ${i.msg}`));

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
    let bad = 0;
    for (const f of readdirSync('builds').filter((f) => f.endsWith('.json'))) {
      const issues = validate(load(f.replace('.json', '')), tree, gems);
      const errors = issues.filter((i) => i.level === 'error').length;
      bad += errors;
      console.log(`${errors ? 'FAIL' : 'ok  '}  builds/${f}  (${errors} errors, ${issues.length - errors} warnings)`);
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
      s.passives.forEach((id, k) => {
        const n = tree.view(id, b.class, asc)!;
        console.log(`   ${String(k + 1).padStart(2)}. ${n.name}${n.kind !== 'normal' ? ` [${n.kind}]` : ''}  ${n.stats.join('; ')}  (#${id})`);
      });
      for (const sk of s.skills) console.log(`   skill: ${sk.gem}${sk.supports.length ? ' + ' + sk.supports.join(', ') : ''}${sk.role ? ` (${sk.role})` : ''}`);
      for (const n of s.notes) console.log(`   note${n.verified ? '' : ' (unverified)'}: ${n.text} [${n.source}, ${n.patch}]`);
    });
    break;
  }
  case 'find': {
    const [q, cls = 'Witch'] = args;
    for (const { id, node } of tree.search(q, cls, 25)) console.log(`#${id}  ${node.name} [${node.kind}${node.asc ? ' ' + node.asc : ''}]  ${node.stats.join('; ')}`);
    break;
  }
  case 'route': {
    const [id, stageNo, ...targets] = args;
    const b = load(id);
    const si = Number(stageNo) - 1;
    const st = b.stages[si];
    if (!st) throw new Error(`No stage ${stageNo}`);
    for (const t of targets) {
      const target = resolve(t, b.class);
      const owned = [tree.cls(b.class)!.startNode!, ...passivesThrough(b, b.stages.length - 1)];
      const p = tree.path(owned, target);
      if (!p) throw new Error(`${t} is not reachable`);
      st.passives.push(...p);
      console.log(`+${p.length}: ${p.map((n) => tree.view(n, b.class)!.name).join(' > ')}`);
    }
    save(id, b);
    console.log(`saved ${file(id)}`);
    break;
  }
  case 'unroute': {
    const [id, stageNo, node] = args;
    const b = load(id);
    const st = b.stages[Number(stageNo) - 1];
    st.passives = st.passives.filter((n) => n !== node);
    const start = tree.cls(b.class)!.startNode!;
    const cut = new Set(tree.disconnected(start, passivesThrough(b, b.stages.length - 1)));
    for (const s of b.stages) s.passives = s.passives.filter((n) => !cut.has(n));
    console.log(`removed ${node}${cut.size ? ` and ${cut.size} cut-off nodes` : ''}`);
    save(id, b);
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
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(0, 14).join('\n'));
}
