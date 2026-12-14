import json, sys
R='/home/user/poe2-build-app/'
d=json.loads(json.load(open(R+'data/raw/maxroll/pufby0g9.json'))['data'])
t=json.load(open(R+'public/data/1.0.0/tree.json')); n=t['nodes']
sg=json.load(open(R+'data/raw/repoe/data/skill_gems.json'))
gname=lambda i: sg[i]['base_item']['display_name']
gems={g['name']:g for g in json.load(open(R+'public/data/1.0.0/gems.json'))['gems']}
b=json.load(open(R+'builds/witch-contagion-minions.json'))

def final(v):
  s=[]
  for h in v['history']:
    if isinstance(h,dict):
      for r in h.get('remove',[]):
        if str(r) in s: s.remove(str(r))
      for a in h.get('add',[]):
        if str(a) not in s: s.append(str(a))
    elif str(h) not in s: s.append(str(h))
  return s
V={}; steps={}
for pr in d['profiles']:
  for v in pr['passives']['variants']: V[v['name']]=final(v)
  for st in pr['skills']['steps']: steps[st['name']]=st
adj={}
for e in t['edges']:
  a,c=str(e[0]),str(e[1]); adj.setdefault(a,set()).add(c); adj.setdefault(c,set()).add(a)
isasc=lambda x: bool(n[x].get('asc'))
main=lambda s:[x for x in s if not isasc(x)]
asc=lambda s:[x for x in s if isasc(x)]

P='4739 18845 1755 41965 51184 22314 22821 3823 29502 36302 47307 2254 4748 17973'.split()
v0=main(V['Campaign start'])
# targets (main tree) at the end of each stage
tI=P
keep=[x for x in P if x in v0]
def upto(k): # keep + first V0 nodes until k total
  out=list(keep)
  for x in v0:
    if len(out)>=k: break
    if x not in out: out.append(x)
  return out
T=[tI, upto(41), upto(58), list(dict.fromkeys(keep+v0)), main(V['Campaign respec']), main(V['Early']), main(V['Mid']), main(V['Late'])]
# asc targets (guide's ascendancy order)
A=[[],['23880','13174'],['23880','13174','39470','17754'],['23880','13174','39470','17754'],
   ['23880','13174','39470','17754','7793','18348'],['23880','13174','7793','18348','8854','46644'],
   asc(V['Mid']),asc(V['Late'])]
order=[None,v0,v0,v0,V['Campaign respec'],V['Early'],V['Mid'],V['Late']]

def skills_from(stepname, src='maxroll-army', volcano_note=True, drop=()):
  out=[]
  for grp in steps[stepname]['skills']:
    g=grp['gems']
    if not g: continue
    main_g=gname(g[0]['id']); rest=[gname(x['id']) for x in g[1:]]
    if main_g in drop: continue
    sk={'gem':main_g,'supports':[],'source':src}
    if main_g=='Spectre: {0}' or g[0]['id'].endswith('SkillGemBindSpectre'):
      sk['gem']='Bind Spectre'; sk['role']='Vaal Guard spectres: bind the one that throws Explosive Grenades (32 Spirit)'
    for r in rest:
      if gems.get(r,{}).get('support'): sk['supports'].append(r)
      else: sk.setdefault('casts',[]).append(r)
    if main_g=='Volcano' and volcano_note:
      sk['note']="The guide warns Volcano is bugged in 1.0 (long cast time): use Flame Wall in its place until GGG fixes it, and don't level Flame Wall past 5"
    out.append(sk)
  return out
print(json.dumps(skills_from('Act 2 & New Supports'),indent=0)[:600])
json.dump({'T':T,'A':A},open('/tmp/claude-0/s/497769222530/scratchpad/gen/targets.json','w'))
for i,(x,y) in enumerate(zip(T,A)): print(i,len(x),y)
print([s for s in steps])

# ---------- assemble ----------
def diff(prev, cur, hist):
  ref=[x for x in prev if x not in cur]
  pos={x:i for i,x in enumerate(hist)} if hist else {}
  add=[x for x in cur if x not in prev]
  add.sort(key=lambda x: pos.get(x, 10**6))
  # keep the guide's order, but never list a passive before one that leads to it
  held=set([x for x in prev if x not in ref]+['54447']); out=[]; todo=list(add)
  while todo:
    k=next((j for j,x in enumerate(todo) if adj.get(x,set())&held), 0)
    x=todo.pop(k); out.append(x); held.add(x)
  return ref, out

M='maxroll-army'; G='game-data'; PL='player'
def note(text, src=M, verified=False): return {'text':text,'source':src,'patch':'1.0.0','verified':verified}

stage_meta=[
 ('spread','Spread the rot','1–15'),
 ('army','Raise the army','15–30'),
 ('offerings','Demons and offerings','30–40'),
 ('vaal','Vaal Guard','40–45'),
 ('acts56','Acts 5 and 6','45–55'),
 ('early','Early maps','55–75'),
 ('mid','Mid maps','75–85'),
 ('late','Late maps','85–100'),
]
I_skills=[
 {'gem':'Contagion','supports':['Unleash'],'role':'Cast first on a pack, then Essence Drain the same enemy; both spread when it dies','source':M,
  'note':'The guide runs Contagion with Unleash in Act 1 and drops it once Raging Spirits arrive'},
 {'gem':'Essence Drain','supports':['Withering Touch','Arcane Surge','Swift Affliction I'],'role':'Main damage until Act 2','source':G,
  'note':"Not in the Maxroll guide (it doesn't use Essence Drain). Withering Touch and Arcane Surge are what you run now; Swift Affliction I is on the game's own recommended list for Essence Drain and fits your empty Dex support slot"},
 {'gem':'Skeletal Warrior','supports':['Last Gasp','Rage I'],'role':'Front line','source':M,
  'note':'The guide uses Last Gasp. Rage I (yours now) is on the game\'s recommended list for Skeletal Warrior; Sacrificial Lamb I is too, swap freely'},
 {'gem':'Skeletal Arsonist','supports':['Multishot I','Last Gasp'],'role':'Ranged fire skeleton: replaces Skeletal Sniper','source':M,
  'note':"Socket it in Skeletal Sniper's slot: Sniper isn't in this guide's campaign plan (an older plan of ours had it). Removing Sniper also frees its Spirit. The guide: \"You need to remove the extra Skeletal Warrior to free up Spirit to summon two Skeletal Arsonists.\" Its supports: Multishot I and Last Gasp."},
 {'gem':'Flame Wall','supports':['Arcane Surge','Rapid Casting I'],'role':'Fire spell: every cast also summons Raging Spirits','source':M,
  'note':"Guide: don't level Flame Wall past 5. You run Fortress I on it now, which is on the game's recommended list"},
 {'gem':'Raging Spirits','supports':['Last Gasp','Rapid Attacks I'],'role':'Spirit gem from The King in the Mists','source':M,
  'note':'Right-click its icon in the Skills panel to switch it on. Game text: fire spells you cast yourself also summon Raging Spirits'},
 {'gem':'Unearth','supports':['Brutality I'],'role':'Bone minions from corpses','source':M,
  'note':'The guide runs Unearth with no supports in Act 1 and Brutality II from Act 2; your Brutality I is fine'},
]
stage_skills=[I_skills, skills_from('Act 2 & New Supports'), skills_from('Act 3 & New Supports'), skills_from('Act 4 & Vaal Guard'),
  skills_from('Act 5 - 6'), skills_from('Early Vaal Guards'), skills_from('Mid Vaal Guards & Reavers'), skills_from('Late Plague Harvesters')]
stage_notes=[
 [{'text':"Contagion first, then Essence Drain on the same enemy. The game's own skill text: if the enemy dies while affected by Contagion, it spreads itself and other Chaos damage over time debuffs (Essence Drain's is one) to nearby enemies.",'source':'game-data','patch':'1.0.0','verified':True},
  note('When you equip a Rattling Sceptre, summon one extra Skeletal Warrior with the extra Spirit (activate it with the "+" in the skill gem tab).'),
  note('First Uncut Skill Gem (Level 3): Skeletal Arsonist. Remove the extra Skeletal Warrior to free Spirit for two Arsonists.'),
  note('Uncut Spirit Gem (Level 4) from The King in the Mists: Raging Spirits.'),
  note('Your passives here are the ones you have (14 at level 13). Stage II refunds six of them that the guide does not use.', 'murkwood')],
 [note('Switch from Essence Drain to the minion army here: Raging Spirits, Skeletal Arsonists and Unearth do the damage, Frost Bomb applies Exposure on rares and bosses.'),
  note('First Uncut Support Gem (Level 2): Minion Splash I, into Raging Spirits.'),
  note('After your first Ascendancy trial take Vassal of K\'Tash: socket Entangle and Thunderstorm into the Demon Magus, and level Entangle to 9 at most.'),
  note('Golden Tomb side quest in The Lost City has a higher Uncut Spirit Gem: use it to level Raging Spirits. Get Ravenous Swarm with any extra Uncut Spirit Gem (drop an Arsonist if you need the Spirit).'),
  note('First Lesser Jeweller\'s Orb goes on Raging Spirits.'),
  note('Refunds cost gold. Points per stage are approximate: worked out from the guide\'s own tree sizes, not stated by it.', 'murkwood')],
 [note('Second Ascendancy trial: Loyal Hellhound.'),
  note('Second Lesser Jeweller\'s Orb goes on Skeletal Arsonist. At level 35 add Bonestorm to the Demon Magus.'),
  note('Pain Offering (needs an Uncut Skill Gem of level 5): cast on bosses and rares to buff your minions.')],
 [note('End of Act 3, in Utzaal: you can replace the Arsonists with Vaal Guard spectres (Bind Spectre). Bind the one that throws Explosive Grenades; it costs 32 Spirit. Use the Arsonist supports on it. If it hurts performance, keep the Arsonists.')],
 [note('Cut Skeletal Clerics: they heal your other minions. Use one or two.'),
  note('Third Ascendancy trial: Altered Flesh. Use a Dousing Charm: all elemental damage can ignite you.'),
  note('This tree is the guide\'s respec for the rest of the campaign: refund what it lists, then take the new passives in order as you get points.')],
 [note('After the third trial, the guide respecs Loyal Hellhound into Beidat\'s Will (more Spirit, reserves 33% of Life). Take Loyal Hellhound again after the fourth trial (next stage).'),
  note('Curse: Elemental Weakness. Maxroll changes gems at level 60 here; the passives start at 55.')],
 [note('Fourth Ascendancy trial: Minion Life and Loyal Hellhound again.'), note('Maxroll changes gems at level 80; the passives start at 75.')],
 [note('Maxroll changes gems at level 92; the passives start at 85. Its "Min-Max" versions (Mageblood, +2 belt) are left out.')],
]
stages=[]
prevT=[]; prevA=[]
for i,(sid,name,lv) in enumerate(stage_meta):
  ref,add=diff(prevT,T[i],order[i] if i else P)
  aref,aadd=diff(prevA,A[i],A[i])
  st={'id':sid,'name':name,'levels':lv,'passives':add,'ascendancyNodes':aadd,'skills':stage_skills[i],'gear':[],'notes':stage_notes[i]}
  if ref or aref: st['refund']=ref+aref
  stages.append(st); prevT=T[i]; prevA=A[i]
b['stages']=stages
b['summary']=('Essence Drain and Contagion with skeletons through Act 1, then the Minion Army Infernalist from Maxroll: Raging Spirits, '
  'Skeletal Arsonists (later Vaal Guard spectres), the Demon Magus and Pain Offering, through to endgame. Every passive and gem is checked '
  'against the official tree and the 1.0 game files.')
b['uncut']=[
 {'kind':'skill','level':3,'pick':'Skeletal Arsonist','action':'make','why':'First Uncut Skill Gem (Level 3) in the guide','source':M},
 {'kind':'spirit','level':4,'pick':'Raging Spirits','action':'make','why':'The Uncut Spirit Gem (Level 4) from The King in the Mists','source':M},
 {'kind':'support','level':2,'pick':'Minion Splash I','action':'make','why':'First Uncut Support Gem (Level 2), into Raging Spirits','source':M},
 {'kind':'spirit','level':4,'pick':'Ravenous Swarm','action':'make','why':'Any extra Uncut Spirit Gem once Raging Spirits is in','source':M},
 {'kind':'skill','level':5,'pick':'Pain Offering','action':'make','why':'Buffs minions on bosses and rares from Act 3','source':M},
]
src={s['id']:s for s in b['sources']}
for k in ('p4wnyhof','deadrabb1t'):
  if k in src: src[k].update(seen='snippets')
if 'brief' in src: src['brief'].update(seen='snippets', title='Research brief (written from search results)')
src['player'].update(seen='full', title='Your character, from your photos (14 Dec 2026)', proof='docs/research/passives-2026-12-14.png')
src[M]={'id':M,'title':'Minion Army Infernalist Leveling and Endgame (Maxroll)','kind':'guide','author':'Helm Breaker',
  'url':'https://maxroll.gg/poe2/build-guides/minion-army-infernalist-build-guide','patch':'1.0.0','seen':'data','read':'2026-12-14',
  'proof':'docs/research/maxroll-pufby0g9.md'}
src[G]={'id':G,'title':"1.0 game files: gem tiers, descriptions and the game's own recommended supports",'kind':'data',
  'url':'https://github.com/repoe-fork/poe2','patch':'1.0.0','seen':'data','read':'2026-12-14','proof':'public/data/1.0.0/gems.json'}
src['murkwood']={'id':'murkwood','title':"Claude's planning notes (how the guide was fitted to your character; not from a guide)",'kind':'guide','patch':'1.0.0','seen':'full','read':'2026-12-14'}
b['sources']=list(src.values())
json.dump(b,open(R+'builds/witch-contagion-minions.json','w'),indent=2,ensure_ascii=False); open(R+'builds/witch-contagion-minions.json','a').write('\n')
for s in stages: print(s['name'], '+',len(s['passives']),'refund',len(s.get('refund',[])),'asc',s['ascendancyNodes'],'skills',len(s['skills']))
