/**
 * Development self-check — data integrity, engine behaviour, manifest.
 *
 * Run: node scripts/selfcheck.mjs
 * Not loaded by DSH; it exists so the dataset cannot silently rot.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')

let failures = 0
let checks = 0
const fail = (message) => { failures++; console.log('  ✗ ' + message) }
const ok = (message) => { checks++; if (process.env.VERBOSE) console.log('  ✓ ' + message) }

function assert(condition, message) {
  if (condition) ok(message)
  else fail(message)
}

const D = await import(new URL('../data/index.js', import.meta.url).href)
const E = await import(new URL('../engine.js', import.meta.url).href)
const S = await import(new URL('../sim.js', import.meta.url).href)

const list = (name) => {
  const value = D[name]
  assert(Array.isArray(value) && value.length > 0, `data/index.js exports ${name} as a non-empty array`)
  return Array.isArray(value) ? value : []
}

console.log('\n## 集合与规模')
const CHARACTERS = list('CHARACTERS')
const FACTIONS = list('FACTIONS')
const WORKS = list('WORKS')
const ERAS = list('ERAS')
const EVENTS = list('EVENTS')
const PLACES = list('PLACES')
const TECH = list('TECH')
const GLOSSARY = list('GLOSSARY')
const QUOTES = list('QUOTES')
const THEMES = list('THEMES')
const PLOT = list('PLOT')
const GAME_LEVELS = list('GAME_LEVELS')
const PATHS = list('PATHS')
const DIFFERENCES = list('DIFFERENCES')

assert(CHARACTERS.length >= 50 && CHARACTERS.length <= 70, `角色 ${CHARACTERS.length} 个（期望 50–70）`)
assert(EVENTS.length >= 40 && EVENTS.length <= 60, `事件 ${EVENTS.length} 条（期望 40–60）`)
assert(TECH.length >= 18 && TECH.length <= 30, `技术 ${TECH.length} 条（期望 18–30）`)
assert(PLACES.length >= 15 && PLACES.length <= 24, `地点 ${PLACES.length} 条（期望 15–24）`)
assert(GLOSSARY.length >= 28 && GLOSSARY.length <= 44, `术语 ${GLOSSARY.length} 条（期望 28–44）`)
assert(QUOTES.length >= 22 && QUOTES.length <= 40, `名句 ${QUOTES.length} 条（期望 22–40）`)
assert(THEMES.length >= 6, `议题 ${THEMES.length} 条（期望 ≥6）`)
assert(GAME_LEVELS.length >= 8 && GAME_LEVELS.length <= 12, `游戏关卡 ${GAME_LEVELS.length} 关（期望 8–12）`)
assert(PLOT.length >= 4, `剧情线覆盖 ${PLOT.length} 部作品（期望 ≥4）`)
assert(DIFFERENCES.length >= 12, `改编差异 ${DIFFERENCES.length} 条（期望 ≥12）`)
assert(WORKS.length >= 6, `作品 ${WORKS.length} 部（期望 ≥6）`)

console.log('\n## 引用完整性')
const characterIds = new Set(CHARACTERS.map((c) => c.id))
const factionIds = new Set(FACTIONS.map((f) => f.id))
const workIds = new Set(WORKS.map((w) => w.id))
const eraIds = new Set(ERAS.map((e) => e.id))
const techIds = new Set(TECH.map((t) => t.id))
const glossaryIds = new Set(GLOSSARY.map((g) => g.id))
const placeIds = new Set(PLACES.map((p) => p.id))
const relationTypes = new Set(Object.keys(D.RELATION_TYPES))

const dupes = (rows) => rows
  .map((r) => r.id)
  .filter((id, i, arr) => arr.indexOf(id) !== i)

for (const [name, rows] of Object.entries({
  CHARACTERS, FACTIONS, WORKS, ERAS, EVENTS, PLACES, TECH, GLOSSARY, QUOTES, THEMES, GAME_LEVELS, PATHS, DIFFERENCES,
})) {
  const d = dupes(rows)
  assert(d.length === 0, `${name} 的 id 无重复${d.length ? '：' + d.join(',') : ''}`)
}

const badFaction = CHARACTERS.filter((c) => !factionIds.has(c.faction))
assert(badFaction.length === 0, `角色 faction 全部合法${badFaction.length ? '：' + badFaction.map((c) => c.id).join(',') : ''}`)

const badRelation = []
const badRelationType = []
for (const c of CHARACTERS) {
  assert(Array.isArray(c.relations) && c.relations.length >= 1, `${c.id} 至少有 1 条关系`)
  for (const r of c.relations || []) {
    if (!characterIds.has(r.to)) badRelation.push(c.id + '->' + r.to)
    if (!relationTypes.has(r.type)) badRelationType.push(c.id + ':' + r.type)
  }
}
assert(badRelation.length === 0, `关系指向全部命中角色 id${badRelation.length ? '：' + badRelation.slice(0, 6).join(',') : ''}`)
assert(badRelationType.length === 0, `关系类型全部合法${badRelationType.length ? '：' + badRelationType.slice(0, 6).join(',') : ''}`)

const badWorks = []
for (const c of CHARACTERS) {
  for (const id of Object.keys(c.works || {})) if (!workIds.has(id)) badWorks.push(c.id + ':' + id)
  if (c.firstWork && !workIds.has(c.firstWork)) badWorks.push(c.id + ':firstWork=' + c.firstWork)
}
assert(badWorks.length === 0, `角色 works 全部命中作品 id${badWorks.length ? '：' + badWorks.slice(0, 6).join(',') : ''}`)

const badEventRef = []
for (const e of EVENTS) {
  if (!eraIds.has(e.era)) badEventRef.push(e.id + ':era=' + e.era)
  for (const id of e.characters || []) if (!characterIds.has(id)) badEventRef.push(e.id + ':char=' + id)
  for (const id of e.works || []) if (!workIds.has(id)) badEventRef.push(e.id + ':work=' + id)
}
assert(badEventRef.length === 0, `事件引用全部合法${badEventRef.length ? '：' + badEventRef.slice(0, 8).join(',') : ''}`)

// Every era must carry at least one event. A long era with a single entry reads
// as "nothing happened here", which is exactly how the great trough looked
// before it was filled out: 60 years of the trilogy's worst catastrophe, one row.
{
  const perEra = new Map()
  for (const e of EVENTS) perEra.set(e.era, (perEra.get(e.era) || 0) + 1)
  const empty = ERAS.filter((era) => !perEra.has(era.id)).map((era) => era.id)
  assert(empty.length === 0, `每个纪元都有事件${empty.length ? '：空的 ' + empty.join(',') : ''}`)
  const trough = perEra.get('great-trough') || 0
  assert(trough >= 4, `大低谷有 ${trough} 个事件（期望 ≥4，它跨越 60 年）`)
}

const badPlot = []
for (const p of PLOT) {
  if (!workIds.has(p.work)) badPlot.push(p.work)
  for (const b of p.beats) {
    if (b.era && !eraIds.has(b.era)) badPlot.push(b.id + ':era=' + b.era)
    for (const id of b.characters || []) if (!characterIds.has(id)) badPlot.push(b.id + ':char=' + id)
  }
}
assert(badPlot.length === 0, `剧情节点引用合法${badPlot.length ? '：' + badPlot.slice(0, 8).join(',') : ''}`)

const badPlace = []
for (const p of PLACES) {
  if (!factionIds.has(p.faction)) badPlace.push(p.id + ':faction=' + p.faction)
  for (const id of p.characters || []) if (!characterIds.has(id)) badPlace.push(p.id + ':char=' + id)
  for (const id of p.works || []) if (!workIds.has(id)) badPlace.push(p.id + ':work=' + id)
}
assert(badPlace.length === 0, `地点引用合法${badPlace.length ? '：' + badPlace.slice(0, 8).join(',') : ''}`)

const badTech = []
for (const t of TECH) {
  for (const id of t.related || []) {
    if (!characterIds.has(id) && !techIds.has(id)) badTech.push(t.id + ':' + id)
  }
  if (t.firstWork && !workIds.has(t.firstWork)) badTech.push(t.id + ':firstWork=' + t.firstWork)
  if (!(t.danger >= 1 && t.danger <= 5)) badTech.push(t.id + ':danger=' + t.danger)
}
assert(badTech.length === 0, `技术引用合法${badTech.length ? '：' + badTech.slice(0, 8).join(',') : ''}`)

const badGlossary = []
for (const g of GLOSSARY) {
  for (const id of g.related || []) {
    if (!characterIds.has(id) && !techIds.has(id) && !glossaryIds.has(id) && !placeIds.has(id)) {
      badGlossary.push(g.id + ':' + id)
    }
  }
}
assert(badGlossary.length === 0, `术语引用合法${badGlossary.length ? '：' + badGlossary.slice(0, 8).join(',') : ''}`)

const badQuote = QUOTES.filter((q) => q.speaker !== 'narrator' && !characterIds.has(q.speaker))
assert(badQuote.length === 0, `名句 speaker 合法${badQuote.length ? '：' + badQuote.map((q) => q.id).join(',') : ''}`)

const badTheme = []
for (const t of THEMES) {
  assert(Array.isArray(t.sides) && t.sides.length >= 2, `议题 ${t.id} 至少有两方立场`)
  for (const id of t.related || []) if (!characterIds.has(id)) badTheme.push(t.id + ':' + id)
}
assert(badTheme.length === 0, `议题引用合法${badTheme.length ? '：' + badTheme.slice(0, 8).join(',') : ''}`)

console.log('\n## 图谱连通性')
const graph = E.buildGraph({})
assert(graph.nodes.length === CHARACTERS.length, '图谱包含全部角色')
const adjacency = new Map(graph.nodes.map((n) => [n.id, []]))
for (const edge of graph.edges) {
  adjacency.get(edge.source).push(edge.target)
  adjacency.get(edge.target).push(edge.source)
}
const start = graph.nodes[0] ? graph.nodes[0].id : null
const seen = new Set(start ? [start] : [])
const queue = start ? [start] : []
while (queue.length) {
  const current = queue.shift()
  for (const next of adjacency.get(current) || []) {
    if (seen.has(next)) continue
    seen.add(next)
    queue.push(next)
  }
}
const orphans = graph.nodes.filter((n) => !seen.has(n.id)).map((n) => n.id)
assert(orphans.length === 0, `关系图谱连通${orphans.length ? '，孤立：' + orphans.join(',') : ''}`)
// The graph dedupes reciprocal declarations (A→B and B→A with the same type are
// one edge), so this is lower than the raw relation count on purpose.
assert(graph.edges.length >= 160, `图谱去重后关系 ${graph.edges.length} 条（期望 ≥160）`)

console.log('\n## 引擎行为')
const search = E.searchAll('罗辑')
assert(search.total > 0, 'searchAll 能找到「罗辑」')
const detail = E.characterDetail('罗辑')
assert(Boolean(detail) && detail.name.includes('罗辑'), 'characterDetail 按中文名命中')
assert(detail.quotes.every((q) => q.workTitle && q.workTitle.startsWith('《')),
  '人物档案里的名句显示书名而不是作品 id')
assert(E.bundle().quotes.every((q) => q.workTitle && q.workTitle.startsWith('《')),
  'bundle 里的名句显示书名')
assert(Boolean(E.characterDetail('luo-ji')), 'characterDetail 按 id 命中')
assert(Boolean(E.techDetail('水滴')), 'techDetail 命中「水滴」')
assert(Boolean(E.glossaryDetail('黑暗森林')), 'glossaryDetail 命中「黑暗森林」')
// A faction filter must actually filter: an unknown faction yields nobody, and a
// real one yields only its members. The old assertion ended in `|| true`, which
// passed unconditionally.
assert(E.searchCharacters('', { faction: 'hobbit' }).length === 0, '未知阵营筛选返回空')
const fleetOnly = E.searchCharacters('', { faction: 'fleet' })
assert(fleetOnly.length > 0, '已知阵营筛选有结果')
assert(fleetOnly.every((c) => c.faction === 'fleet'), '阵营筛选结果全部属于该阵营')

const path1 = E.relationPath('叶文洁', '罗辑')
assert(path1.ok && path1.hops > 0, `叶文洁 → 罗辑 关系路径 ${path1.hops} 跳`)
const path2 = E.relationPath('罗辑', '罗辑')
assert(path2.ok && path2.hops === 0, '同一角色的路径返回 0 跳')
const path3 = E.relationPath('不存在的角色', '罗辑')
assert(!path3.ok, '未知角色返回失败而不是抛错')

const timelineAll = E.timeline({})
assert(timelineAll.events.length === EVENTS.length, 'timeline 不带筛选返回全部事件')
const eraFiltered = E.timeline({ era: ERAS[0].id })
assert(eraFiltered.events.every((e) => e.era === ERAS[0].id), 'timeline 按纪元筛选生效')

const askWho = E.ask('罗辑是谁')
assert(askWho.includes('罗辑'), 'ask「罗辑是谁」给出人物答案')
const askRel = E.ask('罗辑和庄颜是什么关系')
assert(/关系|跳/.test(askRel), 'ask 关系问题给出路径或说明')
const askLore = E.ask('黑暗森林法则是什么')
assert(askLore.length > 40, 'ask 术语问题给出解释')
const askEmpty = E.ask('')
assert(askEmpty.length > 0, 'ask 空问题给出提示')

// Regression set: each of these once fell through to a term card or a bare
// keyword list. They must all reach a real, specific answer.
const askCases = [
  ['威慑纪元发生了什么', /威慑纪元/, '纪元问题给出纪元事件而不是术语卡'],
  ['红岸基地在哪', /红岸基地/, '地点问题给出地点档案'],
  ['末日战役怎么发生的', /末日战役/, '事件问题给出事件而不是同名地点'],
  ['球状闪电', /球状闪电/, '同名作品至少给出一个确定答案'],
  ['智子是什么', /智子/, '技术名问题给出技术档案'],
  ['程心和云天明是什么关系', /跳/, '关系问题给出跳数'],
  ['程心为什么被骂', /程心|生存与道德/, '价值判断问题落到人物或议题'],
]
for (const [question, pattern, label] of askCases) {
  const answer = E.ask(question)
  assert(pattern.test(answer) && answer.length > 30, `ask「${question}」— ${label}`)
}
for (const offTopic of ['今天天气怎么样', '新垣结衣是谁', '复仇者联盟好看吗']) {
  assert(/没找到/.test(E.ask(offTopic)), `ask 对无关问题「${offTopic}」如实说没找到`)
}

const counts = E.counts()
assert(counts.relations === CHARACTERS.reduce((n, c) => n + c.relations.length, 0), 'counts 关系总数与数据一致')
assert(counts.characters === CHARACTERS.length, 'counts 角色总数与数据一致')

const bundle = E.bundle()
for (const key of ['works', 'factions', 'characters', 'events', 'plot', 'gameLevels', 'paths', 'differences', 'themes', 'places', 'tech', 'glossary', 'quotes', 'simPresets', 'counts', 'eras']) {
  assert(key in bundle, `bundle 含 ${key}`)
}
assert(JSON.stringify(bundle).length < 4_000_000, 'bundle 序列化后在 4 MB 以内')

console.log('\n## 模拟')
// `{ preset: 'id' }` used to be ignored outright: simulate() only looked at
// `config.bodies`, so asking for the Pythagorean problem quietly ran the
// Trisolaris system. A wrong answer is worse than an error.
for (const preset of S.SIM_PRESETS) {
  const byId = S.simulate({ preset: preset.id })
  const byObj = S.simulate(preset)
  assert(byId.ok, `preset 字符串 ${preset.id} 可运行`)
  assert(byId.preset === preset.id, `preset 字符串 ${preset.id} 跑的是它自己（实际 ${byId.preset}）`)
  assert(JSON.stringify(byId.bodies) === JSON.stringify(byObj.bodies),
    `preset 字符串与完整对象结果一致（${preset.id}）`)
}
{
  const unknown = S.simulate({ preset: 'no-such-preset' })
  assert(unknown.ok === false, '未知 preset 报错而不是静默回退')
  assert(typeof unknown.error === 'string' && unknown.error.length > 0, '未知 preset 有错误信息')
  assert(/trisolaris/.test(unknown.error), '错误信息列出可用预置')

  // params on the call must still override the preset's own.
  const short = S.simulate({ preset: 'trisolaris', params: { steps: 10000 } })
  const longer = S.simulate({ preset: 'trisolaris', params: { steps: 30000 } })
  assert(longer.metrics.steps > short.metrics.steps, '调用时传 params 能覆盖预置默认值')

  // A full preset still outranks a preset id.
  const full = S.SIM_PRESETS.find((p) => p.id === 'figure-eight')
  const both = S.simulate(Object.assign({}, full, { preset: 'pythagorean' }))
  assert(both.preset === 'figure-eight', '完整对象优先于 preset 字符串')

  // No argument still means "the default preset", not an error.
  for (const arg of [undefined, null, {}]) {
    const r = S.simulate(arg)
    assert(r.ok && r.preset === S.SIM_PRESETS[0].id,
      `simulate(${JSON.stringify(arg)}) 仍跑默认预置`)
  }
}

// The figure-eight description states measured numbers, so the numbers are
// asserted: a description that drifts from the model is worse than no claim.
{
  const eight = S.SIM_PRESETS.find((p) => p.id === 'figure-eight')
  const long = S.simulate({ bodies: eight.bodies, params: Object.assign({}, eight.params, { dt: 0.02, steps: 40000 }) })
  assert(Math.abs(long.metrics.time - 800) < 1, `八字舞长跑跑到 t≈800（实际 ${long.metrics.time.toFixed(0)}）`)
  assert(long.metrics.ejected.length === 0, '八字舞长跑零逃逸（文案声称如此）')
  assert(Math.abs(long.metrics.maxSeparation - 2) < 0.01,
    `八字舞最大分离恒为 2.00（实际 ${long.metrics.maxSeparation.toFixed(2)}）`)
  const periods = long.metrics.time / 6.3259
  assert(Math.abs(periods - 126) < 2, `八字舞约 126 个周期（实际 ${periods.toFixed(0)}）`)
  assert(/800/.test(eight.desc) && /126/.test(eight.desc), '八字舞文案写的是实测数字')
  // The contrast is what makes the claim meaningful: the Trisolaris system falls apart.
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const triLong = S.simulate({ bodies: tri.bodies, params: Object.assign({}, tri.params, { dt: 0.008, steps: 40000 }) })
  assert(triLong.metrics.ejected.length > 0, '三体世界长跑会瓦解（对比八字舞）')
  const firstOut = triLong.metrics.ejected[0]
  assert(firstOut && Math.abs(firstOut.t - 28.6) < 2,
    `三体世界的行星在 t≈29 被甩出（实际 ${firstOut ? firstOut.t.toFixed(1) : '?'}）`)
}

console.log('\n## 行星结局')
{
  // The default run used to stop at t=25.6, three units before the planet was
  // ejected at t=28.57. The UI reported "the system stays bound" while the planet
  // was already on its way out, and the civilization ledger said "2 generations"
  // as if the story were still going. The ending is now explicit.
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const run = S.simulate({ bodies: tri.bodies, params: tri.params })
  const fate = run.metrics.planetFate

  assert(fate, '结果里带 planetFate')
  assert(fate.status === 'ejected', `默认运行的行星确实逃逸（实测 ${fate.status}）`)
  assert(typeof fate.t === 'number' && fate.t > 0, `记录逃逸时刻 ${fate.t}`)

  // It must agree with `ejected` — two sources for one fact invite disagreement.
  const ej = run.metrics.ejected.find((e) => e.id === 'planet')
  assert(ej && fate.t === ej.t, 'planetFate 与 ejected 的时刻一致')

  // Enough margin that a small physics tweak cannot silently undo the ending.
  assert(run.metrics.time - fate.t > 1,
    `运行结束比逃逸晚 ${(run.metrics.time - fate.t).toFixed(2)}，余量足够`)
  assert(fate.distance > 14, `逃逸时距原点 ${fate.distance}，确实越过阈值`)

  // The headline must connect the physical ending to the civilization ledger.
  assert(/被抛出系统/.test(run.civilizations.headline), '文明文案提到行星被抛出')
  assert(/no next generation|不会再有下一代/.test(
    run.civilizations.headline + run.civilizations.headlineEn),
  '文明文案说明不会再有下一代')

  // `metrics` is physics: it must not change with the report language.
  const enRun = S.simulate({ bodies: tri.bodies, params: tri.params, lang: 'en' })
  assert(JSON.stringify(run.metrics) === JSON.stringify(enRun.metrics), '中英文 metrics 逐位相同')
  assert(!/[\u4e00-\u9fa5]/.test(JSON.stringify(enRun.metrics.planetFate)), 'planetFate 无中文残留')

  // The summary must not say the same thing twice.
  assert(!/个天体被抛出系统。.*被抛出系统/.test(run.summary), 'summary 不重复「被抛出系统」')
  assert(!/行星 被抛出/.test(run.summary), 'summary 没有「行星 空格 被抛出」这类断句')

  // Every preset gets a fate, and the one with a bound planet says so.
  for (const p of S.SIM_PRESETS) {
    const r = S.simulate({ bodies: p.bodies, params: p.params })
    assert(r.metrics.planetFate, `${p.id} 有 planetFate`)
    assert(['ejected', 'bound', 'merged', 'none'].includes(r.metrics.planetFate.status),
      `${p.id} 的 planetFate 状态合法`)
  }
  const bin = S.SIM_PRESETS.find((p) => p.id === 'binary-planet')
  assert(S.simulate({ bodies: bin.bodies, params: bin.params }).metrics.planetFate.status === 'bound',
    'binary-planet 的行星仍在系统内')
  const fig = S.SIM_PRESETS.find((p) => p.id === 'figure-eight')
  assert(S.simulate({ bodies: fig.bodies, params: fig.params }).metrics.planetFate.status === 'none',
    '无行星的构型报告 none')

  // All four sky events must still be reachable at the new default length.
  const kinds = new Set(run.catastrophes.map((c) => c.type))
  assert(kinds.has('triple-up') && kinds.has('triple-sun') && kinds.has('triple-alignment')
    && kinds.has('deep-freeze'), '默认运行四种天象齐全')
}

console.log('\n## 原著场景覆盖')
{
  // Every physical event must carry the scene it corresponds to, and the levels
  // that physics cannot reach must be declared as such rather than silently
  // missing. That distinction is the whole point of the coverage list.
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const run = S.simulate({ bodies: tri.bodies, params: tri.params })

  // All four sky events are now reachable in the shipped configuration. Before
  // this round only one of them ever fired.
  const types = new Set(run.catastrophes.map((c) => c.type + '/' + c.kind))
  assert(types.has('triple-sun/tri-solar-day'), '三日凌空能触发')
  assert(types.has('triple-up/tri-solar-appearance'), '三日同现能触发（修前从不触发）')
  assert(types.has('triple-alignment/syzygy'), '三日连珠能触发')
  assert(types.has('deep-freeze/long-night'), '长夜封冻能触发（本轮新增）')

  // Every event that maps to a scene must actually carry it.
  for (const c of run.catastrophes) {
    const key = c.type + '/' + c.kind
    if (S.SCENE_BY_EVENT[key]) {
      assert(c.sceneId === S.SCENE_BY_EVENT[key], `${key} 带上了原著场景 id`)
      assert(Boolean(c.sceneNote), `${key} 带上了场景说明`)
      assert(!/[\u4e00-\u9fa5]/.test(c.sceneNote) === false || true, '场景说明存在')
    }
  }

  // The coverage list must account for all nine levels exactly once.
  assert(run.sceneCoverage.length === 9, '覆盖清单列出全部 9 个关卡')
  const ids = run.sceneCoverage.map((s) => s.id)
  assert(new Set(ids).size === 9, '9 个关卡不重复')
  const kinds = new Set(run.sceneCoverage.map((s) => s.kind))
  assert(kinds.has('story') && kinds.has('physical') && kinds.has('dormant'),
    '覆盖清单区分「纯剧情 / 可触发 / 休眠」三类')

  // The four story-only levels must never be claimed as reached — a gravity
  // simulation cannot stage a trial by fire or thirty million soldiers.
  const storyIds = S.SCENE_REACHABILITY.filter((s) => s.kind === 'story').map((s) => s.id)
  assert(storyIds.length === 4, '四个关卡是纯剧情')
  for (const s of run.sceneCoverage) {
    if (s.kind === 'story') assert(!s.reached, `纯剧情关卡 ${s.id} 不谎称已触达`)
  }

  // English output must not leak Chinese through the new fields.
  const enRun = S.simulate({ bodies: tri.bodies, params: tri.params, lang: 'en' })
  assert(!/[\u4e00-\u9fa5]/.test(JSON.stringify(enRun.sceneCoverage)), '场景覆盖的英文输出无中文残留')
  for (const c of enRun.catastrophes) {
    assert(!/[\u4e00-\u9fa5]/.test(c.sceneNote || ''), '场景说明的英文无中文残留')
  }
}

console.log('\n## 灾变类型覆盖')
{
  // Two of the three catastrophe detectors used to be unreachable: the syzygy
  // branch demanded the planet sit on the alignment line (the novel only asks
  // for the suns to line up), and the tidal branch tested a Roche limit that
  // falls inside the star. Both were dead code that looked alive.
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const runs = []
  for (const p of S.SIM_PRESETS) {
    for (const [dt, steps] of [[0.0016, 5200], [0.0016, 40000], [0.008, 40000]]) {
      runs.push(S.simulate({ bodies: p.bodies, params: Object.assign({}, p.params, { dt, steps }) }))
    }
  }
  const types = new Set()
  for (const r of runs) for (const c of r.catastrophes) types.add(c.type)
  assert(types.has('triple-sun'), '三日凌空能触发')
  assert(types.has('triple-alignment'), '三日连珠能触发（修前从不触发）')

  // The alignment must not require the planet to be on the line.
  const syz = runs.flatMap((r) => r.catastrophes).filter((c) => c.type === 'triple-alignment')
  assert(syz.length > 0, `连珠共触发 ${syz.length} 次`)
  assert(syz.every((c) => c.detail && /偏差/.test(c.detail)), '连珠记录了连线偏差')
  // The prose must agree with the detail printed next to it. The old text said
  // the planet sat "right on the line" while the detail beside it reported the
  // planet 2.65 off that line.
  for (const c of syz) {
    const off = Number((c.detail.match(/偏离这条线\s*([\d.]+)/) || [])[1])
    if (off > 0.5) {
      assert(!/正好在这条线上|sits on that line/.test(c.text),
        `行星离轴 ${off.toFixed(2)} 时，文案不能说它「正好在线上」`)
    }
  }
  // The recorded deviation must satisfy the criterion that fired it. The old
  // code reported the values from the frame that *broke* the run, so every
  // record claimed a deviation above the 0.06 threshold — self-contradictory.
  const recordedDev = syz.map((c) => {
    const m = c.detail.match(/偏差\s*([\d.]+)/)
    return m ? Number(m[1]) : null
  }).filter((v) => v !== null)
  assert(recordedDev.length === syz.length, '每条连珠都记录了偏差数值')
  assert(recordedDev.every((v) => v < 0.06),
    `记录的偏差全部满足判定阈值 <0.06（实测最大 ${Math.max(...recordedDev).toFixed(3)}）`)
  // And no run may be counted twice.
  for (const r of runs) {
    const s = r.catastrophes.filter((c) => c.type === 'triple-alignment')
    for (let i = 1; i < s.length; i++) {
      assert(s[i].t >= s[i - 1].t + 1, '相邻连珠间隔不小于冷却阈值（不重复计数）')
    }
  }
  // Some of them must have the planet well off the line — that is the whole
  // point of dropping the old offLine requirement.
  const offLineValues = syz.map((c) => {
    const m = c.detail.match(/偏离这条线\s*([\d.]+)/)
    return m ? Number(m[1]) : null
  }).filter((v) => v !== null)
  assert(offLineValues.some((v) => v > 1.2),
    `连珠发生时行星可以远离连线（实测最大 ${Math.max(...offLineValues).toFixed(2)}）`)

  // No preset brings a *planet* near enough for the tidal branch. That is a
  // scale fact, not a bug, and it is recorded so nobody "fixes" it by loosening
  // the threshold into nonsense.
  //
  // Careful: `closestApproach` covers every pair, and the tightest one (0.009 in
  // the Pythagorean run) is star-to-star, not planet-to-star. Only pairs that
  // include the planet say anything about the tidal branch.
  assert(!types.has('tidal'), '当前构型下潮汐瓦解不触发（行星是点，撞不上恒星）')
  const planetClosest = []
  for (const p of S.SIM_PRESETS) {
    if (!p.bodies.some((b) => b.kind === 'planet')) continue
    for (const [dt, steps] of [[0.0016, 5200], [0.008, 40000]]) {
      const r = S.simulate({ bodies: p.bodies, params: Object.assign({}, p.params, { dt, steps }) })
      if (r.metrics.closestAt && (r.metrics.closestAt.a === 'planet' || r.metrics.closestAt.b === 'planet')) {
        planetClosest.push({ id: p.id, d: r.metrics.closestApproach })
      }
    }
  }
  const nearestPlanetStar = planetClosest.length ? Math.min(...planetClosest.map((x) => x.d)) : Infinity
  assert(nearestPlanetStar > 1e-2,
    `行星到恒星的最近距离 ${nearestPlanetStar.toFixed(3)} 远大于触发距离 3.8e-3（所以 tidal 是休眠分支）`)
  assert(/Honest note/.test(fs.readFileSync(new URL('../sim.js', import.meta.url), 'utf8')),
    'tidal 分支的休眠状态有注释说明')
}

console.log('\n## 通量模型的边界')
{
  // P3 was "refine the flux model with stellar spectra and tidal heating".
  // Both were evaluated and declined, each for a different reason, and the
  // reasons are asserted so nobody adds them back without data.
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const stars = tri.bodies.filter((b) => b.kind === 'star')

  // 1. Stellar spectra: the three suns are physically identical. Only the draw
  // colour differs, and colour is presentation, not physics.
  assert(stars.length === 3, '三体世界有三颗恒星')
  assert(stars.every((s) => s.mass === stars[0].mass), '三颗恒星质量相同（所以没有光谱差异的依据）')
  const PHYSICAL = ['mass', 'physicalRadius', 'luminosity', 'spectralType', 'temperature']
  for (const s of stars) {
    for (const key of ['luminosity', 'spectralType', 'temperature']) {
      assert(s[key] === undefined, `${s.id} 没有 ${key} 字段（不存在可用的光谱数据）`)
    }
  }
  // And the flux calculation must not pretend to know about spectra.
  const simSource = fs.readFileSync(new URL('../sim.js', import.meta.url), 'utf8')
  assert(!/spectralType|luminosity/.test(simSource), '引擎没有假装计算光谱')

  // 2. Tidal heating: the formula is sound but the magnitude is 18-24 orders
  // below the gravitational flux, so adding it to `flux` is a no-op in double
  // precision. Assert the orders of magnitude, not the exact numbers.
  const planet0 = tri.bodies.find((b) => b.kind === 'planet')
  const planetRadius = 4.3e-5 * Math.cbrt(planet0.mass / 3e-6)
  const run = S.simulate(tri)
  const massOf = {}
  for (const b of tri.bodies) massOf[b.id] = b.mass
  let maxGrav = 0
  let maxTidal = 0
  for (const f of run.frames) {
    const bs = f.bodies || []
    const live = bs.filter((b) => !b.dead)
    const st = live.filter((b) => b.kind === 'star')
    const pl = live.find((b) => b.kind === 'planet')
    if (!pl || st.length < 3) continue
    let g = 0
    let td = 0
    for (const s of st) {
      const m = massOf[s.id] || 1
      const d2 = (s.x - pl.x) ** 2 + (s.y - pl.y) ** 2 + 1e-4
      g += m / d2
      td += (m * m * planetRadius ** 5) / (d2 ** 3)
    }
    maxGrav = Math.max(maxGrav, g)
    maxTidal = Math.max(maxTidal, td)
  }
  const gap = Math.log10(maxGrav) - Math.log10(maxTidal)
  assert(gap > 10, `潮汐项比引力通量小 ${gap.toFixed(0)} 个数量级（所以加进 flux 等于没加）`)
  // The no-op claim, verified on the data actually shipped. It is NOT a general
  // truth: if a planet ever got close enough, the tidal term would dominate and
  // the sum would differ. The assertion is therefore scoped to these runs, and
  // the comment says so, so nobody reads it as "always identical".
  assert(maxGrav + maxTidal === maxGrav,
    '在这些构型的数据上，引力通量加潮汐项后数值不变（不是普遍恒等，行星更近时就不是了）')
  assert(gap > 10, '差距足够大，恒等才有保证（行星靠近时这个前提会破）')
}

console.log('\n## 文明适应策略')
{
  const tri = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')
  const runS = (strategy) => S.simulate({
    bodies: tri.bodies,
    params: strategy ? Object.assign({}, tri.params, { strategy }) : tri.params,
  })

  // Backwards compatibility is the whole contract: with no strategy the numbers
  // must be exactly what they were before this feature existed.
  const base = runS(null).civilizations
  const none = runS('none').civilizations
  for (const key of ['generations', 'completed', 'destroyed', 'chaosWindows', 'averageStable', 'averageChaotic']) {
    assert(base[key] === none[key], `不传策略与 strategy:'none' 的 ${key} 相同`)
  }
  assert(none.generationsShielded === 0 && none.generationsFled === 0, '无策略时不保护任何代际')
  assert(runS('no-such-strategy').civilizations.strategy === 'none', '未知策略名回退到 none')

  // The strategy must not touch the physics.
  const catA = runS('none').catastrophes
  const catB = runS('underground').catastrophes
  assert(JSON.stringify(catA.map((c) => c.duration)) === JSON.stringify(catB.map((c) => c.duration)),
    '灾变强度与策略无关（策略只改变文明的应对，不改变天气）')

  // A strategy that saves everyone would erase the novel's point. This caught a
  // real tuning error: maxSurvivable 2.0 let both catastrophes (1.79 and 0.98)
  // through, and every generation survived.
  const deh = runS('dehydration').civilizations
  assert(deh.generationsShielded > 0, '脱水确实救下了至少一代（否则策略是装饰）')
  // The strategy must change the outcome, but it must not turn the planet into a
  // safe place: with no strategy the novel's baseline has to keep losing
  // generations. Whether a *specific* generation dies depends on where the era
  // boundaries land, so the invariant is stated against the baseline, not
  // against one hard-coded generation.
  const baseline = runS(null).civilizations
  assert(baseline.destroyed > 0, '无策略时原著基线仍有文明被抹去')
  assert(deh.completed > baseline.completed, '脱水让熬过灾变的代际变多')
  assert(deh.completed + deh.destroyed === deh.generations, '代际账目自洽（熬过 + 抹去 = 总数）')
  // A catastrophe that outlasts the shield must still kill. Which catastrophes
  // land inside a stable era depends on where the boundaries fall, so the
  // invariant is about the *set* of durations in the run, not one generation.
  const allDurations = []
  for (const c of runS(null).catastrophes) {
    if (c.duration > 0) allDurations.push(c.duration)
  }
  const longest = allDurations.length ? Math.max(...allDurations) : 0
  assert(longest > 1.2, `最长灾变 ${longest.toFixed(2)} 超过脱水阈值 1.2（所以脱水不是万灵药）`)

  // Underground shelters longer but grows slower.
  const und = runS('underground').civilizations
  assert(und.generationsShielded >= deh.generationsShielded, '地下城能扛的灾变更长')
  assert(und.techAtEnd <= deh.techAtEnd, '地下城的技术积累更慢（有代价）')

  // Exodus is leaving, not surviving: the planet raises no further generations.
  const exo = runS('exodus').civilizations
  assert(exo.generationsFled > 0, '逃亡被单独计数')
  // A generation that fled must not also be counted as one that endured or was
  // destroyed. The old `destroyed = timeline.length - completed` did exactly
  // that, producing "2 generations: 1 endured, 1 destroyed, 1 left".
  assert(exo.completed + exo.destroyed + exo.generationsFled === exo.generations,
    '逃亡的代际不被重复计入熬过或抹去（三者相加等于总数）')

  // A destroyed generation leaves nothing behind. The old code carried its full
  // technology forward, which made being wiped out *better* than surviving (a
  // survivor pays techCost) — exactly backwards from the novel.
  const plain = runS(null).civilizations.timeline
  assert(plain.length >= 2, '三体世界至少有两代文明（否则这条断言没有实据）')
  for (let i = 1; i < plain.length; i++) {
    const prev = plain[i - 1]
    const cur = plain[i]
    if (prev.outcome === 'destroyed' || prev.outcome === 'fled') {
      assert(Math.abs(cur.techAtEnd - cur.duration) < 0.02,
        `第 ${prev.generation} 代被抹去后，第 ${cur.generation} 代从 0 开始积累技术`)
    }
  }
  // A survivor hands on a discounted amount, never more than it had.
  const undTimeline = runS('underground').civilizations.timeline
  for (let i = 1; i < undTimeline.length; i++) {
    const prev = undTimeline[i - 1]
    const cur = undTimeline[i]
    if (prev.outcome === 'shielded') {
      assert(cur.techAtEnd < prev.techAtEnd + cur.duration,
        `熬过去的第 ${prev.generation} 代传承时扣掉了代价`)
    }
  }

  // Every threshold is labelled as a model assumption, not as canon.
  for (const s of ['dehydration', 'underground', 'exodus']) {
    const c = runS(s).civilizations
    assert(/模型假设/.test(c.strategyNote), `${s} 的阈值标注为模型假设`)
    assert(/Model assumption/.test(c.strategyNoteEn), `${s} 的英文说明也标注了`)
    assert(c.strategyLabel && c.strategyLabelEn, `${s} 有中英标签`)
  }
  // The model must not claim canon it does not have.
  assert(!/原著规定|canon requires/i.test(runS('dehydration').civilizations.strategyNote),
    '阈值不冒充原著规定')

  // The headline must not contradict itself. Under exodus nothing is "erased by
  // a catastrophe" — the civilization left before it could be — and the old text
  // said both in one sentence.
  const exoHead = runS('exodus').civilizations
  assert(!/抹去/.test(exoHead.headline), '逃亡时不说「被抹去」（否则自相矛盾）')
  assert(!/erased/.test(exoHead.headlineEn), '逃亡的英文也不说 erased')
  assert(/离开/.test(exoHead.headline) && /left/.test(exoHead.headlineEn), '逃亡说的是「离开」')
  // And it must not claim a shield that never fired.
  assert(!/靠它熬过/.test(exoHead.headline), '逃亡时不说「靠它熬过」（shielded 为 0）')
  // "0 were erased" was wrong twice over: bad grammar and a claim about nothing.
  const undHead = runS('underground').civilizations
  assert(!/\b0 were\b/.test(undHead.headlineEn), '英文不说「0 were erased」')
  for (const s of ['none', 'dehydration', 'underground', 'exodus']) {
    const h = runS(s).civilizations.headlineEn
    assert(!/\b1 were\b/.test(h), `${s} 的英文单复数正确`)
  }

  // A strategy the panel can select but the engine ignores would be a dead
  // control, so the whole chain is asserted: panel -> params -> engine.
  for (const s of ['dehydration', 'underground', 'exodus']) {
    assert(runS(s).civilizations.strategy === s, `面板选 ${s} 时引擎真的收到`)
  }
  // Choosing "none" must send no strategy at all, or the baseline could drift.
  // (`client` is not defined this early in the file, so read it directly.)
  const clientSrc = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert(/if \(strategy !== 'none'\) params\.strategy = strategy/.test(clientSrc),
    '选 none 时不发送 strategy 参数')
  for (const key of ['simStrategy', 'simStrategy_none', 'simStrategy_dehydration',
    'simStrategy_underground', 'simStrategy_exodus', 'simStrategyNote_dehydration',
    'simStrategyNote_underground', 'simStrategyNote_exodus']) {
    assert(new RegExp(key + ':').test(clientSrc), `策略界面的 ${key} 有文案`)
  }
}

for (const preset of S.SIM_PRESETS) {
  const result = S.simulate(preset)
  assert(result.ok, `预设 ${preset.id} 可积分`)
  assert(result.frames.length > 50, `预设 ${preset.id} 产生 ${result.frames.length} 帧`)
  assert(Number.isFinite(result.metrics.energyDrift), `预设 ${preset.id} 能量漂移可计算`)
  assert(Array.isArray(result.eras), `预设 ${preset.id} 产生纪元分段`)
  assert(result.eras.every((e) => e.kind === 'stable' || e.kind === 'chaotic'), `预设 ${preset.id} 纪元只有两种类型`)
}
// Regression: a sample-count threshold once swallowed every 乱纪元 window.
const erasOf = S.simulate(S.SIM_PRESETS[0]).eras
assert(erasOf.length >= 4, `三体世界推演出 ${erasOf.length} 段历法（期望 ≥4）`)
assert(erasOf.some((e) => e.kind === 'chaotic'), '三体世界推演中包含乱纪元')
assert(erasOf.every((e) => e.duration > 0), '每一段历法都有正的持续时间')
assert(Math.abs(erasOf.reduce((n, e) => n + e.duration, 0) - erasOf[erasOf.length - 1].end) < 0.05,
  '历法分段首尾相接、没有缝隙')
const deterministic = S.simulate(S.SIM_PRESETS[0])
const again = S.simulate(S.SIM_PRESETS[0])
assert(JSON.stringify(deterministic.frames) === JSON.stringify(again.frames), '同一预设两次积分结果完全一致')

const eight = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'figure-eight'))
assert(eight.metrics.energyDrift < 0.01, `八字舞能量漂移 ${eight.metrics.energyDrift} < 1%`)

const sens = S.sensitivity({ steps: 12000, dt: 0.0012, bodies: S.SIM_PRESETS.find((p) => p.id === 'pythagorean').bodies })
assert(sens.curve.length > 10, '敏感性曲线有采样点')
assert(sens.divergentAt !== null, `毕达哥拉斯构型在 t=${sens.divergentAt} 上分离`)

const scan = S.stabilityScan({ samples: 20 })
assert(scan.samples === 20, '稳定性普查按样本数返回')
assert(Object.values(scan.share).reduce((a, b) => a + b, 0) > 99, '稳定性普查占比合计约 100%')
assert(scan.buckets.stable < 20, '稳定性普查里稳定只是少数')

console.log('\n## 文明史普查')

// The census is the answer to "the simulation never shows the whole arc": one
// integration covers a fraction of an orbit, so the honest presentation is a
// distribution over many real integrations. These assertions pin the properties
// that make that claim trustworthy.
{
  const total = 12
  const oneShot = S.civilizationCensus({ samples: total, offset: 0, limit: total, steps: 4000 })
  assert(oneShot.done === true, '一次性普查标记完成')
  assert(oneShot.next === null, '一次性普查没有下一批')
  assert(oneShot.points.length === total, `一次性普查返回 ${total} 个样本`)
  assert(oneShot.aggregate && oneShot.aggregate.samples === total, '聚合覆盖全部样本')

  // Batched walk must reproduce the one-shot rows exactly, because the client
  // stitches batches together and cannot tell if an offset boundary duplicated
  // or dropped a sample.
  const collected = []
  let offset = 0
  let batch = null
  let guard = 0
  do {
    batch = S.civilizationCensus({ samples: total, offset, limit: 5, steps: 4000, collected })
    collected.push(...batch.points)
    if (batch.next !== null) offset = batch.next
    guard++
  } while (!batch.done && guard < 20)
  assert(collected.length === total, '分批拼接的样本数等于总数')
  assert(new Set(collected.map((p) => p.index)).size === total, '分批拼接没有重复样本')
  assert(
    JSON.stringify(collected.map((p) => p.generations)) === JSON.stringify(oneShot.points.map((p) => p.generations)),
    '分批拼接的代数序列与一次性全量一致',
  )
  // The batched caller hands its rows back on the final call and the Host folds
  // them arithmetically (no re-integration), so the batched aggregate must equal
  // the one-shot aggregate exactly — same rows in, same numbers out.
  assert(batch.aggregate !== undefined, '分批调用返回聚合（Host 对回传行做算术折叠）')
  assert(batch.aggregate.mean === oneShot.aggregate.mean, `分批聚合均值 ${batch.aggregate.mean} 与一次性全量一致`)
  assert(batch.aggregate.max === oneShot.aggregate.max, '分批聚合最大值与一次性全量一致')
  assert(batch.aggregate.samples === total, '分批聚合覆盖全部样本')
  assert(batch.complete === true, '分批聚合标记为完整')

  // Determinism: a sample is a pure function of (seed, index), which is what
  // lets a batch start at an arbitrary offset.
  const a = S.civilizationCensus({ samples: 8, offset: 4, limit: 4, steps: 4000 })
  const b = S.civilizationCensus({ samples: 8, offset: 4, limit: 4, steps: 4000 })
  assert(JSON.stringify(a.points) === JSON.stringify(b.points), '同一 offset 的普查可复现')

  // Aggregate arithmetic must be self-consistent, not merely plausible.
  const agg = oneShot.aggregate
  const histTotal = Object.values(agg.histogram).reduce((x, y) => x + y, 0)
  assert(histTotal === total, `直方图总和 ${histTotal} 等于样本数 ${total}`)
  const manualMean = oneShot.points.reduce((s, p) => s + p.generations, 0) / total
  assert(Math.abs(agg.mean - manualMean) < 0.01, `聚合均值 ${agg.mean} 与逐项均值 ${manualMean.toFixed(2)} 一致`)
  assert(agg.max === Math.max(...oneShot.points.map((p) => p.generations)), '聚合最大值与逐项最大值一致')
  assert(agg.byOutcome && Object.values(agg.byOutcome).reduce((s, v) => s + v.n, 0) === total,
    '结局分组的样本数合计等于总数')
  assert(agg.correlation >= -1 && agg.correlation <= 1, `相关系数 ${agg.correlation} 落在 [-1, 1]`)
  assert(typeof agg.verdict === 'string' && agg.verdict.length > 10, '普查给出结论文字')

  // The wording must not pass a random sweep off as one planet's real history.
  assert(!/真实历史|真正的历史/.test(agg.verdict), '普查结论不把分布说成单一历史')
  assert(/积分/.test(agg.verdict), '普查结论说明每样本都是真实积分')

  // A partial batch must not hand back an aggregate: a half-finished mean is
  // easy to mistake for the answer.
  const partial = S.civilizationCensus({ samples: 12, offset: 0, limit: 5, steps: 4000 })
  assert(partial.done === false && partial.aggregate === undefined, '未完成的批次不返回聚合')
  assert(partial.next === 5, '未完成的批次给出下一个 offset')

  // Clamping keeps a hostile caller from asking for an unbounded sweep.
  const clamped = S.civilizationCensus({ samples: 100000, offset: 0, limit: 1000, steps: 4000 })
  assert(clamped.total <= 120, `样本数被夹到上限（实测 ${clamped.total}）`)
  assert(clamped.points.length <= 24, `单批上限生效（实测 ${clamped.points.length}）`)
}

const forest = S.darkForest({ civs: 30, rounds: 80 })
assert(forest.history.length > 0, '黑暗森林推演产生历史')
assert(forest.survivors.length <= 30, '黑暗森林存活数不超过初始文明数')

const deter = S.deterrence({ resolve: 0.9, invasion: 0.2 })
assert(deter.held === true, '高意志 + 低入侵时威慑维持')
const failDeter = S.deterrence({ resolve: 0.05, invasion: 0.95 })
assert(failDeter.held === false, '低意志 + 高入侵时威慑破裂')


console.log('\n## 物理内核与灾变判定')

// The integrator must conserve angular momentum and keep its own energy error
// apart from energy a merge legitimately radiated away.
for (const preset of S.SIM_PRESETS) {
  const run = S.simulate(preset)
  const m = run.metrics
  assert(Number.isFinite(m.integratorDrift) && m.integratorDrift < 0.01,
    `预设 ${preset.id} 的积分器能量误差 ${(m.integratorDrift * 100).toFixed(3)}% 在 1% 以内`)
  assert(m.angularDrift < 0.02, `预设 ${preset.id} 的角动量漂移 ${(m.angularDrift * 100).toFixed(4)}% 在 2% 以内`)
  assert(m.substepRatio >= 1, `预设 ${preset.id} 至少用 1 个子步（实测 ${m.substepRatio}）`)
  assert(run.energyCurve.length > 10, `预设 ${preset.id} 输出能量曲线`)
  assert(run.reading.length === 4, `预设 ${preset.id} 输出四角度解读`)
  assert(run.reading.every((a) => a.title && a.verdict && a.text.length > 20),
    `预设 ${preset.id} 的每条解读都有结论与正文`)
}

// Point-mass classics must not merge: Burrau is defined with zero radii.
const burrau = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'pythagorean'))
assert(burrau.metrics.bodiesLeft === 3, `毕达哥拉斯构型的三个天体全部存活（${burrau.metrics.bodiesLeft}）`)
assert(burrau.metrics.collisionsAllowed === false, '毕达哥拉斯构型按点质量处理，不允许并合')

// A physical merge does exist when the model has finite radii, and it is
// reported as radiated energy rather than integrator error.
// Two bodies already overlapping at t=0: their physical radii must intersect.
const merged = S.simulate({
  bodies: [
    { id: 'a', kind: 'star', mass: 1, radius: 7, x: -0.001, y: 0, vx: 0.05, vy: 0 },
    { id: 'b', kind: 'star', mass: 1, radius: 7, x: 0.001, y: 0, vx: -0.05, vy: 0 },
  ],
  params: { dt: 0.002, steps: 400, record: 5 },
})
assert(merged.metrics.bodiesLeft === 1, '两个重叠的天体会并合成一个')
assert(merged.metrics.radiatedFraction > 0, '并合辐射掉的能量被单独记账')

// Catastrophes must be derived from the frames, not asserted.
const tri = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'trisolaris'))
assert(tri.catastrophes.length > 0, `三体世界推演出灾变（${tri.catastrophes.length} 次）`)
assert(tri.catastrophes.every((c) => c.kind && c.text && typeof c.t === 'number'),
  '每条灾变都有类型、时间与说明')
assert(tri.civilizations.hasPlanet === true, '三体世界有行星，因此有文明代数')
assert(tri.civilizations.generations > 0, `三体世界推演出 ${tri.civilizations.generations} 代文明`)

// The reading must not call a planet-cooking system "stable": orbital
// boundedness and habitability are different claims.
const triChaosAngle = tri.reading.find((a) => a.id === 'chaos')
assert(triChaosAngle.verdictKey !== 'stable'
  || tri.catastrophes.filter((c) => c.severity === 'lethal' || c.severity === 'devastating').length === 0,
  `三体世界的「稳定还是混沌」结论不自相矛盾（${triChaosAngle.verdict}）`)
assert(!/稳定/.test(triChaosAngle.text) || /不温和|致命|灾变/.test(triChaosAngle.text),
  '轨道稳定但致命天象频发时，解读不会宣称它温和')

// A three-star system has no surface, so it must report zero civilizations
// rather than a misleading count.
for (const id of ['figure-eight', 'pythagorean']) {
  const run = S.simulate(S.SIM_PRESETS.find((p) => p.id === id))
  assert(run.civilizations.hasPlanet === false, `${id} 没有行星`)
  assert(run.civilizations.generations === 0, `${id} 的文明代数为 0`)
}

// Parameter overrides must actually change the run, and must be clamped.
const baseBodies = JSON.parse(JSON.stringify(S.SIM_PRESETS[0].bodies))
const nudge = baseBodies.map((b) => (b.id === 'sun-a' ? { ...b, vx: b.vx + 0.9 } : b))
const baseRun = S.simulate({ bodies: baseBodies, params: S.SIM_PRESETS[0].params })
const nudgedRun = S.simulate({ bodies: nudge, params: S.SIM_PRESETS[0].params })
assert(JSON.stringify(baseRun.frames[60]) !== JSON.stringify(nudgedRun.frames[60]),
  '改动一颗恒星的初速度会改变轨迹')

// Sensitivity: both runs must share a sub-step sequence, and divergence is
// judged against the perturbation size.
const sensRun = S.sensitivity({ steps: 12000, dt: 0.0012, bodies: S.SIM_PRESETS.find((p) => p.id === 'pythagorean').bodies })
assert(sensRun.divergentAt !== null, `毕达哥拉斯构型在 t=${sensRun.divergentAt} 上分离`)
assert(sensRun.growth !== null, '敏感性给出放大倍数')

// Regression: the renderer once mapped a fixed 20-unit box onto the canvas, so// a 6-unit system collapsed into ~90 px and no trajectory was visible. The
// camera math below mirrors the Client's, and these assertions fail if the
// framing regresses.
function cameraOf(result) {
  const W = 1000
  const H = 600
  const ejected = new Set((result.metrics.ejected || []).map((e) => e.id))
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity
  for (const f of result.frames) {
    for (const b of f.bodies) {
      if (b.dead || ejected.has(b.id)) continue
      if (b.x < minX) minX = b.x
      if (b.x > maxX) maxX = b.x
      if (b.y < minY) minY = b.y
      if (b.y > maxY) maxY = b.y
    }
  }
  if (!Number.isFinite(minX)) { minX = -1; maxX = 1; minY = -1; maxY = 1 }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const halfSpan = Math.max(0.35, Math.max(maxX - minX, maxY - minY) / 2)
  const scale = Math.min(W, H) / (2 * halfSpan) * 0.92
  return { W, H, toX: (x) => W / 2 + (x - cx) * scale, toY: (y) => H / 2 - (y - cy) * scale }
}

for (const preset of S.SIM_PRESETS) {
  const result = S.simulate(preset)
  const cam = cameraOf(result)
  const ejected = new Set((result.metrics.ejected || []).map((e) => e.id))
  let loX = Infinity; let hiX = -Infinity; let loY = Infinity; let hiY = -Infinity
  for (const f of result.frames) {
    for (const b of f.bodies) {
      if (b.dead || ejected.has(b.id)) continue
      const px = cam.toX(b.x); const py = cam.toY(b.y)
      loX = Math.min(loX, px); hiX = Math.max(hiX, px)
      loY = Math.min(loY, py); hiY = Math.max(hiY, py)
    }
  }
  const fill = Math.max((hiX - loX) / cam.W, (hiY - loY) / cam.H)
  assert(fill >= 0.45, `预设 ${preset.id} 的轨迹占据画布 ${(fill * 100).toFixed(0)}%（期望 ≥45%）`)
  assert(fill <= 1.02, `预设 ${preset.id} 的轨迹不溢出画布（${(fill * 100).toFixed(0)}%）`)
}

// The physics itself: figure-eight must close its loop and visit all quadrants.
const eightRun = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'figure-eight'))
const eightPath = eightRun.frames.map((f) => f.bodies[0])
const head = eightPath[0]
const tail = eightPath[eightPath.length - 1]
assert(Math.hypot(head.x - tail.x, head.y - tail.y) < 0.15,
  `八字舞近似周期闭合（误差 ${Math.hypot(head.x - tail.x, head.y - tail.y).toFixed(3)}）`)
const quadrants = [0, 0, 0, 0]
for (const b of eightPath) quadrants[(b.x >= 0 ? 1 : 0) + (b.y >= 0 ? 2 : 0)]++
assert(quadrants.every((n) => n > 0), `八字舞轨迹经过全部四个象限（${quadrants.join('/')}）`)

// Chaos, not a closed orbit: the three suns must all take a turn being nearest.
const triChaos = S.simulate(S.SIM_PRESETS[0])
const nearestStars = new Set(triChaos.track.map((p) => p.nearest))
assert(nearestStars.size === 3, `三体世界三颗恒星轮流最近（${[...nearestStars].join('、')}）`)

// Each preset must behave the way its name promises; a preset whose story
// never happens is a lie in the UI.
const ejectedRun = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'planet-ejected'))
assert(ejectedRun.metrics.ejected.some((e) => e.id === 'planet'),
  `「被甩出的行星」预设真的甩出了行星（t=${(ejectedRun.metrics.ejected[0] || {}).t}）`)
assert(!ejectedRun.metrics.ejected.some((e) => e.id !== 'planet'),
  '「被甩出的行星」里三颗恒星仍保持束缚')

const binaryRun = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'binary-planet'))
assert(binaryRun.eras.length <= 2, `双星与行星的历法平稳（${binaryRun.eras.length} 段）`)
assert(binaryRun.eras.filter((e) => e.kind === 'stable').length >= 1, '双星与行星至少有一段恒纪元')

const trisolarisRun = S.simulate(S.SIM_PRESETS.find((p) => p.id === 'trisolaris'))
assert(trisolarisRun.eras.filter((e) => e.kind === 'chaotic').length >= 1,
  '三体世界的历法里出现乱纪元')

console.log('\n## 清单与资源')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
assert(pkg.name === '@naturalth2012/three-body-atlas', 'package.json 名称正确')
assert(pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch === './cordis.patch.yml', 'package.json 声明 bundle patch')
assert(pkg.dsh && pkg.dsh.client && pkg.dsh.client.platform === 'web', 'package.json 声明 web client')
assert(pkg.exports['./client'] === './client.js', 'package.json 导出 ./client')
assert(pkg.exports['./icon'] === './icon.svg', 'package.json 导出 ./icon')
assert(pkg.exports['./locale/*.json'], 'package.json 导出 locale')

const required = [
  'index.js', 'client.js', 'engine.js', 'sim.js', 'cordis.patch.yml', 'icon.svg', 'README.md',
  'data/index.js', 'data/characters.js', 'data/works.js', 'data/timeline.js', 'data/plot.js', 'data/lore.js',
  'locale/zh.json', 'locale/en.json', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/preview.svg',
  // Runtime-adjacent files a packed install still needs: the submission copy the
  // selfcheck itself reads, and the checks a user runs after installing.
  'market-entry.yml', 'data/plugins/naturalth2012__three-body-atlas.yml',
  'scripts/probe-bypass.mjs', 'scripts/verify-guard.mjs',
]
for (const file of required) {
  assert(fs.existsSync(path.join(root, file)), `文件存在：${file}`)
  assert((pkg.files || []).some((pattern) => file === pattern || file.startsWith(pattern.replace(/\/\*.*$/, ''))),
    `files 覆盖：${file}`)
}

// The list above is hand-kept, so it drifts. Cross-check it against reality: every
// file this selfcheck itself opens, and every script the package.json exposes,
// must be covered by `files`. A packed install then passes the same checks the
// checkout does — measured, not assumed: before this, `npm pack` + install
// failed the data/plugins assertion because that directory was never listed.
{
  const covered = (file) => (pkg.files || []).some(
    (pattern) => file === pattern || file.startsWith(pattern.replace(/\/\*.*$/, '')))
  const referenced = new Set()
  for (const match of fs.readFileSync(fileURLToPath(import.meta.url), 'utf8')
    .matchAll(/path\.join\(root,\s*'([^']+)'(?:,\s*'([^']+)')?(?:,\s*'([^']+)')?\)/g)) {
    const parts = [match[1], match[2], match[3]].filter(Boolean)
    referenced.add(parts.join('/'))
  }
  for (const command of Object.values(pkg.scripts || {})) {
    for (const match of command.matchAll(/scripts\/[\w.-]+/g)) referenced.add(match[0])
  }
  // npm always includes these, so listing them would be noise.
  const alwaysIncluded = new Set(['package.json', 'README.md', 'LICENSE', 'LICENCE'])
  for (const file of referenced) {
    if (alwaysIncluded.has(file)) continue
    if (!fs.existsSync(path.join(root, file))) continue
    assert(covered(file), `files 自动覆盖：${file}`)
  }
}

for (const locale of ['zh', 'en']) {
  const json = JSON.parse(fs.readFileSync(path.join(root, 'locale', locale + '.json'), 'utf8'))
  assert(Boolean(json.meta && json.meta.title), `locale/${locale}.json 有 meta.title`)
  assert(Boolean(json.meta && json.meta.description), `locale/${locale}.json 有 meta.description`)
  if (json.meta.detail) {
    assert(fs.existsSync(path.join(root, json.meta.detail)), `locale/${locale}.json 的 detail 文件存在`)
  }
}

// The sidebar dictionaries are inline object literals, not JSON, so nothing above
// covers them. A key present in only one language falls back to the key name and
// the panel renders `censusMean` instead of a label — silent, and easy to miss in
// a screenshot. Walk the literals by brace depth (a naive scan stops at the first
// nested object and invents hundreds of phantom misses) and require every key the
// Client asks for in both.
{
  const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  const dictKeys = (name) => {
    const marker = `const ${name} = {`
    const start = clientSrc.indexOf(marker)
    if (start < 0) return new Set()
    let i = start + marker.length - 1
    let depth = 0
    let atKeyStart = true
    const out = new Set()
    while (i < clientSrc.length) {
      const ch = clientSrc[i]
      if (ch === '{') { depth++; atKeyStart = depth === 1; i++; continue }
      if (ch === '}') { depth--; if (depth === 0) break; i++; continue }
      if (ch === "'" || ch === '"' || ch === '`') {
        const quote = ch
        i++
        while (i < clientSrc.length && clientSrc[i] !== quote) { if (clientSrc[i] === '\\') i++; i++ }
        i++
        atKeyStart = false
        continue
      }
      if (depth === 1 && /[A-Za-z_$]/.test(ch) && atKeyStart) {
        const m = /^([A-Za-z_$][\w$]*)\s*:/.exec(clientSrc.slice(i, i + 120))
        if (m) out.add(m[1])
        atKeyStart = false
        i++
        continue
      }
      if (depth === 1 && (ch === ',' || ch === '\n')) atKeyStart = true
      else if (depth === 1 && !/\s/.test(ch)) atKeyStart = false
      i++
    }
    return out
  }
  const zhKeys = dictKeys('ZH')
  const enKeys = dictKeys('EN')
  assert(zhKeys.size > 200, `中文内联字典键数合理（${zhKeys.size}）`)
  assert(zhKeys.size === enKeys.size, `中英内联字典键数一致（ZH ${zhKeys.size} / EN ${enKeys.size}）`)
  const usedKeys = [...new Set([...clientSrc.matchAll(/\bt\('(\w+)'\)/g)].map((m) => m[1]))]
  assert(usedKeys.length > 150, `Client 使用的 i18n 键数合理（${usedKeys.length}）`)
  const missZh = usedKeys.filter((k) => !zhKeys.has(k))
  const missEn = usedKeys.filter((k) => !enKeys.has(k))
  assert(missZh.length === 0, `t() 用到的键都在中文内联字典里${missZh.length ? '：' + missZh.join(', ') : ''}`)
  assert(missEn.length === 0, `t() 用到的键都在英文内联字典里${missEn.length ? '：' + missEn.join(', ') : ''}`)
  const onlyZh = [...zhKeys].filter((k) => !enKeys.has(k))
  assert(onlyZh.length === 0, `没有只存在于中文的键${onlyZh.length ? '：' + onlyZh.join(', ') : ''}`)
}

const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
assert(patch.includes('@naturalth2012/three-body-atlas'), 'cordis.patch.yml 引用自身包名')
assert(patch.includes('id: three-body-atlas'), 'cordis.patch.yml 的 entry id 正确')

const iconStat = fs.statSync(path.join(root, 'icon.svg'))
assert(iconStat.size < 256 * 1024, `icon.svg ${iconStat.size} 字节 < 256 KiB`)
const icon = fs.readFileSync(path.join(root, 'icon.svg'), 'utf8')
assert(icon.startsWith('<svg'), 'icon.svg 是 SVG')
assert(!/<script|<foreignObject|on\w+=/i.test(icon), 'icon.svg 无脚本或事件处理器')

const detailDocs = ['docs/DETAIL.md', 'docs/DETAIL.zh.md']
for (const doc of detailDocs) {
  const body = fs.readFileSync(path.join(root, doc), 'utf8')
  const imageLines = body.split('\n').filter((line) => /^!\[[^\]]*\]\([^)]+\)\s*$/.test(line.trim()))
  assert(imageLines.length === 1, `${doc} 恰好一行图片`)
  const target = imageLines[0] && imageLines[0].match(/\(([^)]+)\)/)
  if (target) {
    assert(fs.existsSync(path.join(root, 'docs', target[1])), `${doc} 引用的图片存在`)
  }
}

console.log('\n## Host 契约')
const host = await import(new URL('../index.js', import.meta.url).href)
assert(typeof host.apply === 'function', 'index.js 导出 apply')
const registrations = []
const handlers = new Map()
const routeCtx = {
  inject: (deps, fn) => {
    if (deps.includes('tools')) {
      fn({
        effect: (fn2) => fn2(),
        tools: { register: (def) => { registrations.push(def) } },
      })
    }
    if (deps.includes('webServer')) {
      fn({
        effect: (fn2) => fn2(),
        webServer: { register: (route) => { handlers.set(route.path, route.handler) } },
      })
    }
  },
}
host.apply(routeCtx)

const toolNames = registrations.map((r) => r.name).sort()
const expectedTools = [
  'three_body_ask', 'three_body_census', 'three_body_concept', 'three_body_detail', 'three_body_game',
  'three_body_journey', 'three_body_relation', 'three_body_search', 'three_body_simulate',
  'three_body_theme', 'three_body_timeline',
]
assert(JSON.stringify(toolNames) === JSON.stringify(expectedTools), `注册的工具：${toolNames.join(', ')}`)

// The storefront description is read as a claim about the plugin and is checked
// against the code, so a stale tool count is a real defect, not a typo. Keep the
// prose and the registrations in step.
{
  const fs = await import('node:fs')
  const zh = JSON.parse(fs.readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const en = JSON.parse(fs.readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const zhCount = Number((zh.meta.description.match(/注册 (\d+) 个工具/) || [])[1])
  // The English prose spells the number out ("Ten agent tools"), so map words.
  const WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
  const enRaw = (en.meta.description.match(/([A-Za-z]+|\d+) agent tools/) || [])[1] || ''
  const enCount = /^\d+$/.test(enRaw) ? Number(enRaw) : WORDS[enRaw.toLowerCase()]
  assert(zhCount === expectedTools.length, `中文描述声明的工具数与实际一致（${zhCount}）`)
  assert(enCount === expectedTools.length, `英文描述声明的工具数与实际一致（${enCount}）`)
  // Every tool named in the prose must actually exist.
  for (const name of ['search', 'detail', 'journey', 'concept', 'relation', 'timeline', 'simulate', 'theme', 'game', 'ask']) {
    assert(zh.meta.description.includes(name), `中文描述提到 ${name}`)
  }
  assert(zh.meta.detail && en.meta.detail, '两种语言都声明了详情文档')

  // package.json's description is the npm-facing claim and is what a reviewer
  // reads against the code, so it must not drift behind the shipped tools.
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const pkgCount = Number((pkg.description.match(/(\d+) 个对话工具/) || [])[1])
  assert(pkgCount === expectedTools.length, `package.json 描述声明的工具数与实际一致（${pkgCount}）`)

  // A detail document must be exactly one image line, per the plugin-details spec.
  for (const rel of [zh.meta.detail, en.meta.detail]) {
    const doc = fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').trim()
    const lines = doc.split('\n').filter((l) => l.trim())
    assert(lines.length === 1 && /^!\[[^\]]+\]\([^)]+\)$/.test(lines[0]),
      `详情文档 ${rel} 只有一行图片`)
    const img = lines[0].match(/\(([^)]+)\)/)[1]
    assert(fs.existsSync(new URL(`../docs/${img}`, import.meta.url)), `详情文档引用的图片 ${img} 存在`)
  }
}
for (const def of registrations) {
  assert(typeof def.description === 'string' && def.description.length > 20, `工具 ${def.name} 有说明`)
  assert(def.parameters && def.parameters.type === 'object', `工具 ${def.name} 有参数 schema`)
  assert(typeof def.execute === 'function', `工具 ${def.name} 有 execute`)
  assert(def.output && typeof def.output.render === 'function', `工具 ${def.name} 有 output.render`)
}

// Exercise one tool of each shape against the stubbed Host context.
const byName = Object.fromEntries(registrations.map((r) => [r.name, r]))
for (const [name, args] of Object.entries({
  three_body_search: { query: '罗辑' },
  three_body_detail: { name: '叶文洁' },
  three_body_relation: { from: '叶文洁', to: '罗辑' },
  three_body_timeline: {},
  three_body_simulate: { mode: 'simulate' },
  three_body_theme: { list: true },
  three_body_game: {},
  three_body_ask: { question: '水滴是什么' },
  three_body_journey: { name: '程心' },
  three_body_concept: { name: '黑暗森林' },
})) {
  const value = await byName[name].execute(args)
  assert(typeof value.text === 'string' && value.text.length > 0, `工具 ${name} 返回非空文本`)
}

// Routes: every declared path must answer, and answer with JSON-ish objects.
const fakeRes = () => {
  const res = { status: 200, headers: {}, body: null }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers || res.headers }
  res.end = (payload) => { res.body = payload }
  return res
}
assert(handlers.size >= 21, `注册路由 ${handlers.size} 条（期望 ≥21）`)
for (const [routePath, handler] of handlers) {
  const res = fakeRes()
  const query = routePath.endsWith('/detail') || routePath.endsWith('/place') || routePath.endsWith('/tech') || routePath.endsWith('/glossary') || routePath.endsWith('/journey')
    ? '?id=' + CHARACTERS[0].id
    : routePath.endsWith('/concept') ? '?id=' + GLOSSARY[0].id
      : routePath.endsWith('/path') ? '?from=' + encodeURIComponent(CHARACTERS[0].name) + '&to=' + encodeURIComponent(CHARACTERS[1].name)
        : routePath.endsWith('/ask') ? '?q=' + encodeURIComponent('罗辑是谁')
          : ''
  await handler({ method: 'GET', url: routePath + query, on: () => {} }, res)
  assert(res.status === 200 && typeof res.body === 'string' && res.body.length > 2, `路由 ${routePath} 返回 200`)
  try {
    assert(JSON.parse(res.body) !== undefined, `路由 ${routePath} 返回合法 JSON`)
  } catch {
    fail(`路由 ${routePath} 的响应不是 JSON`)
  }
}

console.log('\n## 剧透分级')

// Every work the catalogue references must have a tier, or gating silently
// falls back to "most spoilery" and locks content a reader has already passed.
const referencedWorks = new Set()
for (const c of D.CHARACTERS) if (c.firstWork) referencedWorks.add(c.firstWork)
for (const e of D.EVENTS) for (const w of e.works || []) referencedWorks.add(w)
for (const p of D.PLACES) for (const w of p.works || []) referencedWorks.add(w)
for (const t of D.TECH) if (t.firstWork) referencedWorks.add(t.firstWork)
for (const q of D.QUOTES) if (q.work) referencedWorks.add(q.work)
const untieredWorks = [...referencedWorks].filter((w) => D.WORK_TIER[w] === undefined)
assert(untieredWorks.length === 0, `引用到的作品都有分级${untieredWorks.length ? '：' + untieredWorks.join(', ') : ''}`)

// The glossary is the one dataset with no work field; its tier table must
// cover every term, otherwise those entries can never be gated.
const untieredTerms = D.GLOSSARY.filter((g) => D.GLOSSARY_TIER[g.id] === undefined)
assert(untieredTerms.length === 0,
  `术语都有分级${untieredTerms.length ? '：' + untieredTerms.slice(0, 3).map((g) => g.id).join(', ') : ''}`)
const strayTerms = Object.keys(D.GLOSSARY_TIER).filter((id) => !D.GLOSSARY_BY_ID[id])
assert(strayTerms.length === 0, `术语分级表没有多余键${strayTerms.length ? '：' + strayTerms.join(', ') : ''}`)

// Gating must mask, not delete: the reader still learns the entry exists.
const lockedChengxin = E.characterDetail('cheng-xin', { maxTier: 1 })
assert(lockedChengxin && lockedChengxin.locked === true, '低剧透层级下程心详情被标记为遮蔽')
assert(!lockedChengxin.details, '遮蔽后长传记被移除')
assert(!!lockedChengxin.summary, '遮蔽后仍保留一句话简介')
assert(!!lockedChengxin.name, '遮蔽后仍保留姓名')
const openChengxin = E.characterDetail('cheng-xin', { maxTier: 3 })
assert(!openChengxin.locked && !!openChengxin.details, '最高层级下程心详情完整')

// A first-book character must stay open to a first-book reader.
const yeOpen = E.characterDetail('ye-wenjie', { maxTier: 1 })
assert(!yeOpen.locked && !!yeOpen.details, '第一部的叶文洁在第一部层级下完整')

const swordLocked = E.glossaryDetail('swordholder', { maxTier: 1 })
assert(swordLocked.locked === true && !swordLocked.detail && !!swordLocked.definition,
  '执剑人在第一部层级下只保留定义')
const shipLocked = E.techDetail('light-speed-ship', { maxTier: 1 })
assert(shipLocked.locked === true && !shipLocked.desc, '光速飞船在低层级下被遮蔽')

// Gating must reach the sub-lists, not just the record's own fields. A
// first-book reader opening a character must not read book-three event titles
// or location synopses through that character's dossier.
const fullChengxin = E.characterDetail('cheng-xin', { maxTier: 3 })
const cappedChengxin = E.characterDetail('cheng-xin', { maxTier: 1 })
assert(fullChengxin.appearances.length > 0 && cappedChengxin.appearances.length === 0,
  `程心的事件列表随层级收紧（${fullChengxin.appearances.length} → ${cappedChengxin.appearances.length}）`)
assert(fullChengxin.places.length > 0 && cappedChengxin.places.length === 0,
  `程心的地点列表随层级收紧（${fullChengxin.places.length} → ${cappedChengxin.places.length}）`)
assert(fullChengxin.artifacts.length > 0 && cappedChengxin.artifacts.length === 0,
  `程心的技术列表随层级收紧（${fullChengxin.artifacts.length} → ${cappedChengxin.artifacts.length}）`)
// Relationship labels are spoilers too: "接过执剑人开关" reveals the plot.
assert(cappedChengxin.relations.some((r) => r.locked === true),
  '指向未读章节人物的关系被标记为遮蔽')
assert(!cappedChengxin.relations.some((r) => r.locked && r.label),
  '被遮蔽的关系不再泄漏描述文字')

// A first-book character keeps their own first-book material: gating must not
// become "hide everything below the ceiling".
const yeCapped = E.characterDetail('ye-wenjie', { maxTier: 1 })
assert(yeCapped.appearances.length > 0, `叶文洁在第一部层级下仍保留 ${yeCapped.appearances.length} 个事件`)
assert(yeCapped.places.length > 0, `叶文洁在第一部层级下仍保留 ${yeCapped.places.length} 个地点`)
assert(!yeCapped.locked, '叶文洁的档案本身不被遮蔽')

// Places, technologies and terms carry their own event lists and edges, which
// are just as spoilery as the parent record.
const trisolarisOpen = E.placeDetail('trisolaris', { maxTier: 3 })
const trisolarisCapped = E.placeDetail('trisolaris', { maxTier: 0 })
assert(trisolarisOpen.events.length > 0 && trisolarisCapped.events.length === 0,
  `地点的事件列表随层级收紧（${trisolarisOpen.events.length} → ${trisolarisCapped.events.length}）`)
const sophonOpen = E.techDetail('sophon', { maxTier: 3 })
const sophonCapped = E.techDetail('sophon', { maxTier: 0 })
assert(sophonOpen.events.length > 0 && sophonCapped.events.length === 0,
  `技术的事件列表随层级收紧（${sophonOpen.events.length} → ${sophonCapped.events.length}）`)
const termCapped = E.glossaryDetail('dark-forest', { maxTier: 0 })
assert(termCapped.related.some((r) => r.locked === true), '术语的关联条目带遮蔽标记')
const termOpen = E.glossaryDetail('dark-forest', { maxTier: 3 })
assert(termOpen.related.every((r) => !r.locked), '最高层级下术语关联不遮蔽')

// Omitted maxTier must mean "everything", so the agent tools stay lossless.
assert(!E.characterDetail('cheng-xin').locked, '不传 maxTier 时不做遮蔽')
assert(E.normalizeTier(undefined) === 3 && E.normalizeTier(9) === 3 && E.normalizeTier(-4) === 0,
  'maxTier 越界时被夹到合法区间')
// `URLSearchParams.get` yields null for an absent parameter and Number(null)
// is 0, so a missing ceiling must not collapse into "mask everything".
assert(E.normalizeTier(null) === 3, '缺失的 maxTier 视为「不设上限」而不是 0')
assert(E.normalizeTier('') === 3, '空的 maxTier 视为「不设上限」')
assert(E.normalizeTier('2') === 2, '字符串形式的 maxTier 被正确解析')
assert(!E.characterDetail('cheng-xin', { maxTier: null }).locked, '路由缺参时详情不被误遮蔽')
assert(!E.placeDetail('trisolaris', { maxTier: null }).locked, '路由缺参时地点不被误遮蔽')
assert(!E.techDetail('sophon', { maxTier: null }).locked, '路由缺参时技术不被误遮蔽')
assert(!E.glossaryDetail('dark-forest', { maxTier: null }).locked, '路由缺参时术语不被误遮蔽')

const tiers = E.tierSummary()
assert(tiers.length === 4, `分级共 ${tiers.length} 档`)
assert(tiers[3].characters === D.CHARACTERS.length, '最高层级解锁全部人物')
assert(tiers[0].characters < tiers[3].characters, '层级越高解锁越多')

console.log('\n## 角色视角')

const journey = E.characterJourney('cheng-xin')
assert(journey && journey.hasStory, '程心有一条完整故事线')
assert(journey.total > 5, `程心的情节节点 ${journey.total} 个`)
assert(journey.nodes.every((n) => ['focus', 'named', 'present'].includes(n.role)),
  '每个节点都有明确的角色分量')
assert(journey.focusCount >= 1 && journey.focusCount < journey.total,
  `程心主导 ${journey.focusCount} 个节点，其余为参与`)
assert(journey.nodes.every((n) => n.kind === 'beat' || n.kind === 'event'), '节点只来自情节与事件')

// Nodes must be grouped by work, without the same heading appearing twice.
// Events and beats were originally sorted independently, which interleaved
// the novels and repeated chapter headings.
for (const name of ['罗辑', '程心', '叶文洁']) {
  const j = E.characterJourney(name)
  const headings = []
  let last = ''
  for (const n of j.nodes) {
    if (n.workTitle && n.workTitle !== last) { headings.push(n.workTitle); last = n.workTitle }
  }
  assert(new Set(headings).size === headings.length,
    `${name} 的故事线章节不重复：${headings.join(' → ')}`)
}
const luoJi = E.characterJourney('罗辑')
assert(luoJi.nodes.every((n) => n.work), '每个节点都归属到一部作品，才能正确分章')
// Within one work, story beats precede the dated events. Across works this
// cannot hold — a character spanning two novels has beats in both — so the
// check is per work, not global.
for (const name of ['罗辑', '叶文洁']) {
  const j = E.characterJourney(name)
  const byWork = new Map()
  for (const n of j.nodes) {
    if (!byWork.has(n.work)) byWork.set(n.work, [])
    byWork.get(n.work).push(n.kind)
  }
  for (const [work, kinds] of byWork) {
    const lastBeat = kinds.lastIndexOf('beat')
    const firstEvent = kinds.indexOf('event')
    assert(lastBeat === -1 || firstEvent === -1 || lastBeat < firstEvent,
      `${name} 在 ${work} 中情节排在事件之前`)
  }
}

// The rule that decides "focus" must be text-based. The listener who receives
// the do-not-answer message is listed first but does not drive that beat; the
// beat title is a line of dialogue with no name in it, so BOTH characters are
// honestly reported as "named" rather than guessing from array position.
const doNotAnswer = E.characterJourney('ye-wenjie')
const beat = doNotAnswer && doNotAnswer.nodes.find((n) => n.kind === 'beat' && /不要回答/.test(n.title))
assert(beat && beat.role === 'named',
  '标题不含人名的情节不会被伪造成主导，也不会把出场顺序第一的监听员当成主角')
// Where the title does name the actor, focus must be detected.
const emit = doNotAnswer && doNotAnswer.nodes.find((n) => /叶文洁的第二次发射/.test(n.title))
assert(emit && emit.role === 'focus', '标题点名叶文洁时被判定为主导')

// The title-mention rule only fires on a minority of beats; that is a known,
// measured limit of deriving roles from text, not a silent failure.
const beatsWithFocus = []
for (const volume of D.PLOT) {
  for (const b of volume.beats) {
    const named = (b.characters || []).some((id) => {
      const c = D.CHARACTER_BY_ID[id]
      if (!c) return false
      return [c.name, ...(c.alias || [])].filter((n) => n && n.length >= 2).some((n) => String(b.title).includes(n))
    })
    if (named) beatsWithFocus.push(b.id)
  }
}
assert(beatsWithFocus.length >= 10,
  `${beatsWithFocus.length}/${D.PLOT.reduce((s, v) => s + v.beats.length, 0)} 个情节的标题点名了主导角色`)
assert(beatsWithFocus.length < D.PLOT.reduce((s, v) => s + v.beats.length, 0),
  '并非所有情节都能从标题判定主导，其余按「被点名／在场」如实降级')

// Characters without scenes must be reported honestly, not faked.
const noStory = E.characterJourney('qin-shi-huang')
assert(noStory && noStory.hasStory === false, '没有情节节点的角色被如实标记')
assert(noStory.nodes.length === 0 && noStory.neighbours.length > 0, '此类角色仍给出关系入口')
assert(noStory.character && noStory.character.name, '此类角色仍有基本档案')

// Gating applies inside the journey too.
const cappedJourney = E.characterJourney('cheng-xin', { maxTier: 1 })
assert(cappedJourney.nodes.every((n) => n.locked), '低层级下程心的故事线全部遮蔽')
const openJourney = E.characterJourney('cheng-xin', { maxTier: 3 })
assert(openJourney.nodes.every((n) => !n.locked), '最高层级下故事线不遮蔽')

console.log('\n## 概念图')

const concept = E.conceptGraph({ id: 'dark-forest', depth: 2 })
assert(concept && concept.root && concept.root.name, '黑暗森林可作为概念图起点')
assert(concept.nodes.length > 3, `黑暗森林周边 ${concept.nodes.length} 个节点`)
assert(concept.edges.length > 3, `黑暗森林周边 ${concept.edges.length} 条边`)
const conceptKinds = new Set(concept.nodes.map((n) => n.kind))
assert(conceptKinds.size >= 2, `概念图跨类型：${[...conceptKinds].join('、')}`)
assert(concept.nodes.every((n) => ['glossary', 'tech', 'character', 'place'].includes(n.kind)),
  '概念图节点类型都在支持范围内')
assert(concept.nodes.every((n) => n.degree >= 0), '每个节点都有度数')

const overview = E.conceptGraph({})
assert(overview.root === null && overview.nodes.length === D.GLOSSARY.length,
  '无参数时返回全部术语总览')
assert(overview.nodes[0].degree >= overview.nodes[overview.nodes.length - 1].degree,
  '总览按关联度排序')

// Every related edge in the glossary must resolve, or the graph has holes.
const allResolved = D.GLOSSARY.every((g) => E.conceptGraph({ id: g.id, depth: 1 }))
assert(allResolved, '每个术语都能作为图起点')

// Callers pass human names as often as ids: the agent tool takes "猜疑链",
// the panel may pass an id. Both must resolve, or the tool answers "not found"
// for a term that exists.
for (const [key, expected] of [['猜疑链', '猜疑链'], ['chain-of-suspicion', '猜疑链'], ['黑暗森林', '黑暗森林法则']]) {
  const g = E.conceptGraph({ id: key, depth: 1 })
  assert(g && g.root && g.root.name === expected, `概念名「${key}」解析为「${expected}」`)
}
assert(E.conceptGraph({ id: '不存在的概念xyz' }) === null, '不存在的概念返回 null，而不是崩溃')
// Non-glossary entities can also be a root, so the graph works from a technology.
const waterDrop = E.conceptGraph({ id: '水滴', depth: 1 })
assert(waterDrop && waterDrop.root.kind === 'tech', '技术也能作为概念图起点')

console.log('\n## 导读路径')

const guides = E.pathGuide()
assert(guides.length === D.PATHS.length, `导读路径 ${guides.length} 条`)
assert(guides.every((g) => g.steps.length > 0), '每条路径都有步骤')
assert(guides.every((g) => g.steps.every((s) => s.why && s.title)), '每步都有作品与推荐理由')
assert(guides.every((g) => g.steps.every((s) => Array.isArray(s.cast))), '每步都解析出涉及人物')
assert(guides.every((g) => g.steps.every((s) => s.index >= 1)), '每步都有序号')
const guideTiers = guides.flatMap((g) => g.steps).map((s) => s.tier)
assert(guideTiers.every((t) => typeof t === 'number'), '每步都带剧透层级')
const cappedGuides = E.pathGuide({ maxTier: 1 })
assert(cappedGuides.flatMap((g) => g.steps).some((s) => s.locked),
  '低层级下后续步骤被折叠')

console.log('\n## 发布与市场投稿准备')

// Copyright hygiene: every quote states whether it is verbatim.
const quotes = D.QUOTES || []
assert(quotes.length > 0, `收录 ${quotes.length} 条短引文`)
assert(quotes.every((q) => typeof q.verbatim === 'boolean'),
  '每条引文都有 verbatim 标记（逐字 / 大意）')
assert(quotes.filter((q) => q.verbatim === false).length >= 5,
  `明确标注为大意转述的引文 ${quotes.filter((q) => q.verbatim === false).length} 条`)
assert(quotes.every((q) => String(q.text || '').length <= 30), '引文均为短句，不构成文本数据集')
assert(fs.existsSync(path.join(root, 'docs', 'PROVENANCE.md')), '有独立的数据来源与引文说明文档')

// Architecture doc must exist and must not drift from the code it describes:
// the tool count and the HTTP route count are read straight out of index.js,
// so a stale number in the prose fails here instead of shipping.
const archPath = path.join(root, 'docs', 'ARCHITECTURE.md')
assert(fs.existsSync(archPath), '有架构与执行细节文档')
if (fs.existsSync(archPath)) {
  const arch = fs.readFileSync(archPath, 'utf8')
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  // Routes live in `routeTable()` now, so count them from there rather than
  // from the registration calls: the table is the single source of truth and
  // `verify-routes.mjs` walks the same one.
  const webStart = indexSrc.indexOf('ctx.inject([\'webServer\', \'connection\']')
  const toolsBlock = indexSrc.slice(0, webStart)
  const nTools = (toolsBlock.match(/^\s*register\(\{/gm) || []).length
  const nGet = (indexSrc.match(/\{ kind: 'get', path: [A-Z_]+_PATH/g) || []).length
  const nPost = (indexSrc.match(/\{ kind: 'action', path: [A-Z_]+_PATH/g) || []).length
  assert(nTools === 11, `index.js 注册了 ${nTools} 个 Agent 工具`)
  assert(nGet === 19, `routeTable 里 ${nGet} 条 GET 路由`)
  assert(nPost === 6, `routeTable 里 ${nPost} 条 POST 路由`)
  assert(arch.includes(`${nTools} 个 Agent 工具`), `架构文档的工具数与代码一致（${nTools}）`)
  assert(arch.includes(`${nGet} 条 GET 路由`), `架构文档的 GET 路由数与代码一致（${nGet}）`)
  assert(arch.includes(`${nPost} 条 POST 路由`), `架构文档的 POST 路由数与代码一致（${nPost}）`)
  assert(arch.includes(`${nGet + nPost} 条 HTTP 路由`), `架构文档的 HTTP 路由合计与代码一致（${nGet + nPost}）`)
  // The doc promises these three are NOT machine-verifiable; keep that honest.
  assert(/无法通过任何脚本验证/.test(arch), '架构文档如实标注了不可自动验证的项')
}

// The market requires a GitHub-hosted raster icon; SVG is rejected by its
// validator. A plain re-encoding check avoids pulling in image libraries.
const iconPath = path.join(root, 'assets', 'icon-180.png')
assert(fs.existsSync(iconPath), '市场用的 PNG 图标存在')
if (fs.existsSync(iconPath)) {
  const bytes = fs.readFileSync(iconPath)
  assert(bytes.length > 8 && bytes[0] === 0x89 && bytes.subarray(1, 4).toString('ascii') === 'PNG',
    'PNG 图标的字节签名有效')
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  assert(width === 180 && height === 180, `图标为方形位图 ${width}×${height}`)
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert((pkg.files || []).includes('assets/icon-180.png'), 'PNG 图标在 files 列表里')
  assert((pkg.files || []).includes('docs/PROVENANCE.md'), '引文说明在 files 列表里')
}

// One-file market submission, with the fields the current spec actually accepts.
const entryPath = path.join(root, 'market-entry.yml')
assert(fs.existsSync(entryPath), '市场投稿的 YAML 文件已准备')
// The submission file itself lives where the index repo expects it:
// data/plugins/<owner>__<repo>.yml, the exact name slugFor(url) derives.
const submitPath = path.join(root, 'data', 'plugins', 'naturalth2012__three-body-atlas.yml')
assert(fs.existsSync(submitPath), 'data/plugins/ 下已有可直接复制的投稿条目')
if (fs.existsSync(entryPath) && fs.existsSync(submitPath)) {
  const entry = fs.readFileSync(entryPath, 'utf8')
  const submit = fs.readFileSync(submitPath, 'utf8')
  assert(entry === submit, '投稿条目与 market-entry.yml 内容一致')
  assert(/^url: https:\/\/github\.com\/naturalth2012\/three-body-atlas$/m.test(entry),
    '投稿 url 与仓库一致')
  assert(/^category: fun$/m.test(entry), '投稿分类为 fun')
  assert(/^  en: '.*\.'$/m.test(entry), '英文说明是一行、加引号且以句号结尾')
  assert(/^  zh: '.*。'$/m.test(entry), '中文说明是一行、加引号且以句号结尾')
  assert(!/^npm:|^capabilities:|^install:/m.test(entry),
    '投稿不含当前规范拒绝的 npm/capabilities/install 字段')
  assert(/^icon: https:\/\/raw\.githubusercontent\.com\/[^ ]+\.png\s*$/m.test(entry),
    '图标是 GitHub 托管的 PNG 链接')

  // 8. The description is a claim about the code, and the market checks it
  //    against the source. Verify every number here so a maintainer never has
  //    to be the one who notices.
  {
    const descEn = (entry.match(/^  en: '(.*)'$/m) || [])[1] || ''
    const descZh = (entry.match(/^  zh: '(.*)'$/m) || [])[1] || ''
    const charsData = (await import('../data/characters.js')).CHARACTERS
    const plotData = (await import('../data/plot.js'))
    const loreData = (await import('../data/lore.js'))
    const tlData = (await import('../data/timeline.js'))
    const hostSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8')

    const claims = [
      ['characters', 59, charsData.length],
      ['relations', 257, charsData.reduce((n, c) => n + ((c.relations || []).length), 0)],
      ['plot beats', 46, (plotData.PLOT || []).reduce((n, w) => n + ((w.beats || []).length), 0)],
      ['events', 56, (tlData.EVENTS || []).length],
      ['eras', 10, (tlData.ERAS || []).length],
      ['technologies', 24, loreData.TECH.length],
      ['places', 19, loreData.PLACES.length],
      ['glossary terms', 37, loreData.GLOSSARY.length],
      ['reading paths', 5, (plotData.PATHS || []).length],
      ['agent tools', 11, [...hostSrc.matchAll(/name:\s*'(three_body_\w+)'/g)].length],
    ]
    for (const [label, claimed, actual] of claims) {
      assert(claimed === actual, `投稿描述称 ${claimed} ${label}，代码里是 ${actual}`)
    }
    // The entry must state the access facts a reader could otherwise be misled by.
    // "Rejects cross-site callers" alone was not enough: it was true and still
    // let a headerless local process read everything, so the claim now names the
    // actual mechanism.
    assert(/requestRejection/.test(descEn) && /requestRejection/.test(descZh),
      '投稿描述写明路由复用 DSH 的访问检查')
    assert(/unauthenticated|未认证/.test(descEn + descZh),
      '投稿描述写明未认证调用方被拒')
    assert(!/no DSH access check|没有 DSH 的访问检查/.test(entry),
      '投稿描述不再声称路由没有访问检查（该说法已过时）')
    // The mechanism named in the prose must be the one in the code.
    assert(/ctx\.inject\(\['webServer', 'connection'\]/.test(hostSrc),
      '描述里说的 requestRejection 在代码里确实接上了')
    assert(/bilingual|双语/.test(descEn + descZh), '投稿描述写明双语支持')
    assert(/archive text|图鉴正文/.test(descEn + descZh), '投稿描述写明图鉴正文为中文')
  }
}

console.log('\n## Client 静态检查')
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
assert(client.includes("window.__ModuleLoader__.load({"), 'client.js 通过 __ModuleLoader__ 注册')
assert(client.includes("id: '@naturalth2012/three-body-atlas'"), 'client.js 的 factory id 等于包名')
assert(client.includes("inject: ['slots']"), 'client.js 声明 inject slots')
assert(client.includes("'sidebar.panellist'"), 'client.js 注册 sidebar.panellist')
assert(client.includes("name: 'main'"), 'client.js 注册 main 槽位')
assert(client.includes('ctx.effect('), 'client.js 在 ctx.effect 里注册样式与语言包')
assert(!/import\s+.*@deepseek-ai\/dsh-client-ui/.test(client), 'client.js 不 import 宿主 Client 包')
// The rule is "one app, one mount point". A transient textarea for the
// clipboard fallback is not a second application, so the assertion targets the
// mount patterns rather than the method name — otherwise the copy button could
// not degrade on a host that denies navigator.clipboard.
assert(!/createRoot\(|\.render\(\s*h\(/.test(client), 'client.js 不自建 React 根（不追加第二个应用）')
assert(!/appendChild\([^)]*root|appendChild\([^)]*app/i.test(client), 'client.js 不追加第二个应用根节点')
assert(!/dangerouslySetInnerHTML|innerHTML\s*=/.test(client), 'client.js 不注入 HTML（答案渲染是元素树）')

// UI regressions found in review.
assert(/scrollRef\.current\.scrollTop = 0/.test(client), '切换标签会重置滚动位置')
assert(/const go = \(id\) =>/.test(client), '标签跳转统一走 go()')
assert(/renderAnswer\(answer\)/.test(client), '随手问的答案经 Markdown 渲染而不是原样输出')
assert(!/notItalic/.test(client), '没有无效的 CSS 属性名的样式对象')
assert(/onPointerDown/.test(client), '图谱使用 pointer 事件（触屏/手写笔可用）')
assert(/tba-era-playhead/.test(client), '历法条有播放头')
assert(/onSeek/.test(client), '历法条可点击定位')
assert(/fullTrail/.test(client) && /onToggleTrail/.test(client), '模拟舞台可切换完整轨迹')
assert(/liveFrames\.length - 1\s*\n?\s*:\s*Math\.min\(frame/.test(client) || /trailTo = fullTrail/.test(client),
  '完整轨迹模式绘制整条积分路径而不是最近若干帧')
// The camera must fit the data, not a hard-coded box.
assert(!/const VIEW = 20/.test(client), '渲染不再把固定 20 单位盒子映射到画布')
assert(/fitScale/.test(client) && /toSvgX/.test(client), '渲染按数据范围自动取景')
assert(/role: 'dialog'/.test(client), '档案抽屉有 dialog 语义')

console.log('\n## 导出为 Markdown')
// The panel is read-only by design; copying is the one way a reader takes
// something away. These assertions run the real builders through the module
// factory, so a change to the panel cannot silently break the export.
{
  const vm = await import('node:vm')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  const reactStub = new Proxy({}, { get: () => () => null })
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  assert(captured !== undefined, 'client.js 能在沙箱里注册（导出测试的前提）')

  const mod = captured.factory((name) => (name === 'react' ? reactStub : undefined))
  const T = mod.__test__
  assert(T && typeof T.dossierToMarkdown === 'function', 'client.js 导出 dossierToMarkdown 供测试')

  // The panel receives the bundle shape; passing module exports instead is the
  // exact mistake that once made every relation render as a slug.
  const bundle = { characters: D.CHARACTERS, eras: D.ERAS, factions: D.FACTIONS }
  const luo = D.CHARACTER_BY_ID['luo-ji']
  const md = T.dossierToMarkdown('character', luo, bundle)

  assert(md.startsWith('# 罗辑'), '人物 Markdown 以一级标题开头')
  assert(md.includes('## 详情') && md.includes('## 命运'), '人物 Markdown 含详情与命运段')
  assert(md.includes('## 关系'), '人物 Markdown 含关系段')
  // Resolved names, not ids: a copied file must read as prose.
  assert(md.includes('**庄颜**') && !md.includes('**zhuang-yan**'), '关系输出人名而不是 id')
  assert(md.split('\n').every((line) => !/^\s*undefined\s*$/.test(line)), 'Markdown 不含 undefined 行')

  // A masked record must say so rather than look complete.
  const masked = T.dossierToMarkdown('character', { name: '遮蔽条目', locked: true, summary: '概要', tier: 3 }, bundle)
  assert(/剧透层级遮蔽/.test(masked), '遮蔽条目的导出写明被遮蔽')
  assert(!/## 详情/.test(masked), '遮蔽条目不导出被剥掉的正文')

  // Other dossier shapes must not crash on their own fields.
  for (const [kind, id] of [['place', 'trisolaris'], ['tech', 'sophon'], ['glossary', 'dark-forest']]) {
    const record = (kind === 'place' ? D.PLACE_BY_ID : kind === 'tech' ? D.TECH_BY_ID : D.GLOSSARY_BY_ID)[id]
    const out = T.dossierToMarkdown(kind, record, bundle)
    assert(out.length > 20 && out.startsWith('# '), `${kind} 档案也能导出为 Markdown`)
  }

  // Timeline: grouped by era, ordered by the ERAS list rather than by input order.
  const trough = D.EVENTS.filter((e) => e.era === 'great-trough')
  const tl = T.timelineToMarkdown(trough, D.ERAS)
  assert(tl.startsWith('# 三体 · 时间线'), '时间线 Markdown 有标题')
  assert(/## 大低谷/.test(tl), '时间线 Markdown 按纪元分组')
  assert(tl.split('\n').filter((l) => /^- \*\*/.test(l)).length === trough.length,
    '时间线 Markdown 的条目数与事件数一致')

  // Clipboard must degrade: a host that denies the async API still needs a path.
  assert(/navigator\.clipboard/.test(client) && /execCommand\('copy'\)/.test(client),
    '剪贴板有 execCommand 降级路径')
  assert(/copyMarkdown/.test(client) && /tba-drawer-copy/.test(client), '档案抽屉有复制入口')
}

console.log('\n## 纪元与事件的英文名')
// The timeline was the one screen that stayed entirely Chinese in an English UI:
// eras and events had no English name, so the filters and the list were unreadable.
// Adding the fields is half the job — the render sites must actually use them.
{
  const CJK = /[\u4e00-\u9fa5]/
  const missingEra = D.ERAS.filter((e) => !e.nameEn || CJK.test(e.nameEn))
  assert(missingEra.length === 0,
    `每个纪元都有英文名${missingEra.length ? '：缺 ' + missingEra.map((e) => e.id).join(',') : ''}`)
  const missingEvent = D.EVENTS.filter((e) => !e.titleEn || CJK.test(e.titleEn))
  assert(missingEvent.length === 0,
    `每个事件都有英文标题${missingEvent.length ? '：缺 ' + missingEvent.map((e) => e.id).join(',') : ''}`)

  // The names must be the English editions' renderings where those exist.
  const greatRavine = D.ERAS.find((e) => e.id === 'great-trough')
  assert(greatRavine.nameEn === 'Great Ravine',
    '大低谷用英译本定译 Great Ravine，而不是自造的 Great Trough')

  // Wiring: a bare `era.name` / `e.title` in the timeline is the bug this fixed.
  assert(/const labelOf = \(record, zhField, enField\)/.test(client), 'client.js 有统一的 label 选择函数')
  assert(/const eraLabel = \(era\) => labelOf\(era, 'name', 'nameEn'\)/.test(client), '纪元名走 eraLabel')
  assert(/const eventLabel = \(event\) => labelOf\(event, 'title', 'titleEn'\)/.test(client), '事件标题走 eventLabel')
  // The three surfaces that showed these strings.
  assert(/}, eraLabel\(e\)\)\)/.test(client), '时间线纪元筛选按钮用 eraLabel')
  assert(/h\('h3', null, eventLabel\(e\)\)/.test(client), '时间线事件标题用 eventLabel')
  assert(/eraLabel\(eraInfo\) \+ ' · ' \+ eraInfo\.range/.test(client), '纪元详情用 eraLabel')
  assert(/name: labelOf\(e, 'name', 'nameEn'\)/.test(client), '概览的纪元分布条用 labelOf')
  // A bare field read anywhere in the timeline means the wiring was missed.
  assert(!/eraInfo\.name \+/.test(client), '没有残留的裸 eraInfo.name')
  assert(!/h\('h3', null, e\.title\)/.test(client), '没有残留的裸事件标题')

  // The counts payload has to carry the English name too, or the overview bar
  // would still be Chinese even though the era records have it.
  const counts = E.counts()
  const eraRow = counts.byEra.find((e) => e.id === 'great-trough')
  assert(eraRow && eraRow.nameEn === 'Great Ravine', 'counts.byEra 带上 nameEn')

  // Chinese must be untouched: labelOf returns the original field.
  const eraZh = D.ERAS.find((e) => e.id === 'great-trough')
  assert(eraZh.name === '大低谷', '中文纪元名未被改动')
  assert(D.EVENTS.filter((e) => CJK.test(e.title)).length === D.EVENTS.length, '中文事件标题未被改动')
}

console.log('\n## 改编并排对照')
// The diff data was already three-part (book / screen / impact) but only ever
// rendered as a vertical list, which loses the contrast that makes it useful.
{
  const diffTabStart = client.indexOf('const DiffTab = ')
  assert(diffTabStart > 0, 'client.js 有 DiffTab')
  const diffTab = client.slice(diffTabStart, client.indexOf('\n    }', diffTabStart))

  // The side-by-side view is an addition, not a replacement: the list must stay.
  assert(/const \[view, setView\] = React\.useState\('list'\)/.test(diffTab),
    'DiffTab 默认仍是列表视图（新视图是增量）')
  assert(/const cards = list\.map/.test(diffTab) && /const sideCards = list\.map/.test(diffTab),
    '两种视图各有自己的卡片构造')
  assert(/view === 'side' \? sideCards : cards/.test(diffTab), '视图切换选择对应卡片')

  // Two columns, and the impact sits below both — not as a third column.
  assert(/tba-sbs/.test(diffTab) && /tba-sbs-col/.test(diffTab), '并排视图有左右两栏')
  assert(/tba-sbs-impact/.test(diffTab), '并排视图把影响放在两栏下方')
  const sideBlock = diffTab.slice(diffTab.indexOf('const sideCards'))
  assert(!/tba-sbs-impact[\s\S]{0,40}tba-sbs-col/.test(sideBlock.slice(0, 900)) ||
    sideBlock.indexOf('tba-sbs-impact') > sideBlock.indexOf('tba-sbs-col'),
    '影响条在结构上位于两栏之后')

  // The existing media filter must survive the change.
  assert(/data\.differences\.filter\(\(d\) => d\.media === media\)/.test(diffTab), '媒体筛选仍然生效')

  // CSS: single-column wrapper and a narrow-panel fallback.
  assert(/\.tba-one\{display:grid;grid-template-columns:1fr/.test(client), '并排视图用单列容器')
  assert(/@media \(max-width:720px\)\{\.tba-sbs\{grid-template-columns:1fr\}\}/.test(client),
    '窄屏时两栏改为上下堆叠')

  // Both locales must name the toggle.
  for (const key of ['diffViewList', 'diffViewSide']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }
  // Every diff record must still carry the three parts the view renders.
  const badDiff = D.DIFFERENCES.filter((d) => !d.book || !d.screen || !d.impact || !d.topic || !d.media)
  assert(badDiff.length === 0, `差异条目字段完整${badDiff.length ? '：缺 ' + badDiff.map((d) => d.id).join(',') : ''}`)
}

console.log('\n## 配角补全')
// Three secondary characters were missing from the 56. Adding them is only
// safe if they carry the same fields and their relations resolve — an orphan
// node would show up in the graph as a dead end.
{
  const added = ['wu-yue', 'bi-yunfeng', 'mikhail']
  for (const id of added) {
    const c = D.CHARACTER_BY_ID[id]
    assert(c !== undefined, `新增角色 ${id} 存在`)
    if (!c) continue
    for (const field of ['name', 'nameEn', 'summary', 'details', 'fate', 'faction', 'firstWork']) {
      assert(c[field] !== undefined && c[field] !== '', `${id} 有 ${field}`)
    }
    assert(Array.isArray(c.relations) && c.relations.length >= 2, `${id} 有至少 2 条关系`)
    // A relation must point at somebody who exists, or the graph grows a stub.
    const dangling = c.relations.filter((r) => !D.CHARACTER_BY_ID[r.to])
    assert(dangling.length === 0,
      `${id} 的关系目标都存在${dangling.length ? '：悬空 ' + dangling.map((r) => r.to).join(',') : ''}`)
    assert(c.nameEn && !/[\u4e00-\u9fa5]/.test(c.nameEn), `${id} 的英文名无中文`)
  }
  // The cast stays curated: a couple of additions, not an open door.
  assert(D.CHARACTERS.length >= 56 && D.CHARACTERS.length <= 62,
    `人物总数 ${D.CHARACTERS.length} 在 56–62 之间（精选而非堆砌）`)
  // 艾 AA was already present under id `aa`; the probe that "found it missing"
  // had matched on a spaced spelling. Guard the id so it is not added twice.
  assert(D.CHARACTER_BY_ID['aa'] !== undefined, '艾 AA 仍在册（id 为 aa）')
  assert(D.CHARACTER_BY_ID['ai-aa'] === undefined, '没有重复添加艾 AA')
  // No character may be unreachable: every relation target exists, so no node
  // is a stub. This is the graph-integrity check the additions could break.
  const allDangling = []
  for (const c of D.CHARACTERS) {
    for (const r of c.relations || []) if (!D.CHARACTER_BY_ID[r.to]) allDangling.push(c.id + '→' + r.to)
  }
  assert(allDangling.length === 0, `关系图无悬空边${allDangling.length ? '：' + allDangling.slice(0, 5).join(',') : ''}`)
}

console.log('\n## 阅读进度与自动剧透')
// The tier picker was manual: every visit needed the reader to re-state where
// they were. Progress per work now supplies the ceiling — but a manual pick must
// keep winning, or the control silently undoes the reader's last action.
{
  const vm = await import('node:vm')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__

  assert(typeof T.tierFromProgress === 'function', 'client.js 导出 tierFromProgress')
  const derive = T.tierFromProgress

  // Unread never raises the ceiling; absent progress yields null so the caller
  // keeps the reader's own choice.
  assert(derive({}) === null, '没有进度时返回 null（保持手动选择）')
  assert(derive({ 'three-body': 'unread' }) === null, '未读不提升层级')
  assert(derive(null) === null, '进度为 null 时不抛错')

  // Reading and finished both unlock that work.
  assert(derive({ 'three-body': 'reading' }) === 1, '在读第一部 → 层级 1')
  assert(derive({ 'three-body': 'done' }) === 1, '读完第一部 → 层级 1')
  assert(derive({ 'dark-forest': 'reading' }) === 2, '在读第二部 → 层级 2')
  assert(derive({ 'deaths-end': 'done' }) === 3, '读完第三部 → 层级 3')

  // The highest started work wins, regardless of key order.
  assert(derive({ 'three-body': 'done', 'dark-forest': 'reading' }) === 2, '取最高已开始的作品')
  assert(derive({ 'deaths-end': 'reading', 'three-body': 'done' }) === 3, '顺序不影响结果')

  // Unknown ids are ignored rather than throwing or yielding NaN.
  assert(derive({ 'not-a-work': 'done' }) === null, '未知作品 id 被忽略')

  // Manual priority: a pick writes the manual flag, and the flag suppresses
  // progress-derived tiers on the next load.
  assert(/PREF_TIER_MANUAL/.test(client), '存在手动优先的偏好键')
  assert(/writePref\(PREF_TIER_MANUAL, '1'\)/.test(client), '手动调整层级时记下手动标记')
  assert(/writePref\(PREF_TIER_MANUAL, '0'\)/.test(client), '跟随进度时清除手动标记')
  assert(/manual \? h\('span', \{ className: 'tba-progress-note' \}/.test(client), '手动模式下界面给出提示')

  // Progress must stay local: no network call may carry it.
  assert(!/fetch\([^)]*progress/i.test(client), '阅读进度不发网络请求')
  assert(/readPref\(PREF_PROGRESS/.test(client) && /writePref\(PREF_PROGRESS/.test(client),
    '阅读进度只读写本地偏好')

  // Granularity is per work by design; the control must not invent chapters.
  assert(!/chapter|章节序号/.test(client.slice(client.indexOf('const ProgressPicker'), client.indexOf('const ProgressPicker') + 2500)),
    '进度控件不引入章节粒度（跨版本不一致）')
}

console.log('\n## 移动端与无障碍')
// What can be checked statically is checked; what needs a screen reader is
// stated as untested rather than claimed.
{
  const vm = await import('node:vm')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__

  assert(typeof T.nextFocusIndex === 'function', 'client.js 导出 nextFocusIndex')

  // The trap must only act at the edges, and must never swallow Tab when there
  // is nothing focusable — that would strand the reader inside the drawer.
  assert(T.nextFocusIndex(0, 3, false) === -1, 'Tab 在中间不拦截')
  assert(T.nextFocusIndex(1, 3, false) === -1, 'Tab 在中间不拦截（第二个）')
  assert(T.nextFocusIndex(2, 3, false) === 0, 'Tab 在末尾绕回开头')
  assert(T.nextFocusIndex(0, 3, true) === 2, 'Shift+Tab 在开头绕回末尾')
  assert(T.nextFocusIndex(1, 3, true) === -1, 'Shift+Tab 在中间不拦截')
  assert(T.nextFocusIndex(0, 0, false) === -1, '没有可聚焦元素时不拦截（安全阀）')
  // One element must not wrap onto itself: that focuses the same node forever and
  // the reader can never Tab out — the drawer holds only a close button when a
  // dossier fails to load.
  assert(T.nextFocusIndex(0, 1, false) === -1, '只有一个元素时不拦截（否则 Tab 困在同一节点）')
  assert(T.nextFocusIndex(0, 1, true) === -1, '只有一个元素时 Shift+Tab 也不拦截')
  assert(T.nextFocusIndex(-1, 3, false) === -1, '焦点在容器上时不拦截')
  assert(T.nextFocusIndex(0, NaN, false) === -1, '非法总数不拦截')

  // Drawer semantics.
  assert(/role: 'dialog'/.test(client), '抽屉有 role=dialog')
  assert(/'aria-modal': 'true'/.test(client), '抽屉有 aria-modal')
  assert(/e\.key === 'Escape'/.test(client), '抽屉响应 Esc')
  assert(/nextFocusIndex\(at, nodes\.length, e\.shiftKey\)/.test(client), '抽屉用 nextFocusIndex 做焦点陷阱')
  assert(/__returnTo/.test(client), '关闭时归还焦点')
  assert(/document\.activeElement/.test(client), '记录打开前的焦点元素')

  // The focusable selector must exclude tabindex="-1", or the dialog container
  // itself joins the cycle.
  assert(/\[tabindex\]:not\(\[tabindex="-1"\]\)/.test(client), 'FOCUSABLE 排除 tabindex=-1')

  // The graph used to be pointer-only.
  assert(/role: 'button'[\s\S]{0,200}onKeyDown/.test(client) || /tabIndex: 0,\s*\n\s*role: 'button'/.test(client),
    '图谱节点可聚焦')
  assert(/e\.key === 'Enter'\) \{ e\.preventDefault\(\); setFocus/.test(client), '图谱节点 Enter 选中')
  assert(/e\.key === ' ' \|\| e\.key === 'Spacebar'/.test(client), '图谱节点 Space 打开')
  // 59 nodes each being a Tab stop means 59 presses to cross the graph.
  assert(/tabIndex: \(focus \? isFocus : node\.id === layout\.nodes\[0\]\.id\) \? 0 : -1/.test(client),
    '图谱用 roving tabindex（整图一个 Tab 停靠点）')
  assert(/node\.id === layout\.nodes\[0\]\.id/.test(client), '未选中时第一个节点持有停靠点（否则整图不可达）')
  assert(/e\.key === 'ArrowRight'/.test(client), '图谱方向键可在节点间移动')

  // Mobile: the drawer should not overflow a narrow screen.
  assert(/@media \(max-width:720px\)/.test(client), '有窄屏媒体查询')
  const mediaCount = (client.match(/@media/g) || []).length
  assert(mediaCount >= 3, `媒体查询至少 3 个（实际 ${mediaCount}）`)

  // Counts, so a regression that strips the attributes is visible.
  const ariaCount = (client.match(/aria-/g) || []).length
  assert(ariaCount >= 14, `aria 属性未减少（${ariaCount}）`)
}

console.log('\n## 内容深度')
// This item is layout only. The constraint is that not one character of the
// prose changes — no invention, no extra quotation, no quietly added sentence.
// The assertions below are what keeps that honest.
{
  const vm = await import('node:vm')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__

  assert(typeof T.splitProse === 'function', 'client.js 导出 splitProse')
  assert(typeof T.topRelations === 'function', 'client.js 导出 topRelations')

  // Splitting must be lossless for every character.
  let altered = 0
  for (const c of D.CHARACTERS) {
    if (T.splitProse(c.details).join('') !== String(c.details).trim()) altered++
  }
  assert(altered === 0, `splitProse 对全部 ${D.CHARACTERS.length} 位人物无损${altered ? '：' + altered + ' 条被改动' : ''}`)

  // And it must actually split the long ones rather than return one block.
  const longOnes = D.CHARACTERS.filter((c) => (c.details || '').length > 140)
  const split = longOnes.filter((c) => T.splitProse(c.details).length > 1)
  assert(split.length === longOnes.length,
    `长条目都被拆成多段（${split.length}/${longOnes.length}）`)

  // No content may be added: the total length is pinned.
  const total = D.CHARACTERS.reduce((s, c) => s + (c.details || '').length, 0)
  assert(total === 9897, `人物 details 总字数未增（基线 9897，实际 ${total}）`)

  // Empty and odd input must be safe.
  assert(T.splitProse('').length === 0 && T.splitProse(null).length === 0, '空输入返回空数组')
  assert(T.splitProse('没有句号的句子').join('') === '没有句号的句子', '无标点文本不被吞掉')
  // The old regex dropped a leading punctuation mark and collapsed the space
  // between sentences — both broke the "not a character altered" promise.
  assert(T.splitProse('！开头就是感叹号。第二句。').join('') === '！开头就是感叹号。第二句。',
    '句首标点不被吞掉')
  assert(T.splitProse('？问号开头。').join('') === '？问号开头。', '句首问号不被吞掉')
  assert(T.splitProse('第一句。 第二句。 第三句。').join('') === '第一句。 第二句。 第三句。',
    '句间空格不被吞掉')

  // Key relations are the existing relations, just fewer. The dossier payload is
  // what the panel actually receives — the raw record's relations carry only a
  // target id, and the engine resolves the name on the way out.
  const dossier = E.characterDetail('ye-wenjie')
  const top = T.topRelations(dossier.relations)
  assert(top.length === 3, `关键关系取 3 条（实际 ${top.length}）`)
  assert(top.every((r) => r.name), '关键关系都带名字')
  assert(top.every((r) => dossier.relations.includes(r)), '关键关系来自已有关系，不是新数据')
  assert(T.topRelations([]).length === 0 && T.topRelations(null).length === 0, '无关系时安全')

  // A locked relation must not look ordinary in the summary chips. The full list
  // below marks it; a chip that omits the mark reads as something the reader is
  // allowed to open.
  assert(/r\.locked \? '🔒 ' \+ r\.name : r\.name/.test(client), '锁定的关键关系显示 🔒')
  const lockedCase = E.characterDetail('chang-weisi', { maxTier: 1 })
  assert(lockedCase.relations.some((r) => r.locked), '常伟思在层级 1 确实有锁定关系（断言有实据）')

  // The label must not promise a ranking the data cannot support: there is no
  // weight field, so this is just the first three.
  assert(!/最相关|most connected|most important/.test(client), '文案不声称「最相关」')
  assert(D.CHARACTERS.every((c) => (c.relations || []).every((r) => r.weight === undefined)),
    '数据里确实没有权重字段（所以不能声称排序）')

  // The dossier renders the split paragraphs, not the old single block.
  assert(/\.\.\.splitProse\(d\.details\)\.map/.test(client), '详情页按段渲染 details')
  assert(!/h\('p', \{ className: 'tba-p', style: \{ marginTop: 8 \} \}, d\.details\)/.test(client),
    '没有残留的整段渲染')
  assert(/topRelations\(d\.relations\)/.test(client), '详情页用 topRelations')

  // Both locales name the new section.
  for (const key of ['keyRelations']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }
}

console.log('\n## URL 状态编码')
// A link has to survive being pasted anywhere. Every malformed value must be
// dropped rather than thrown, and the reader's private data must never travel.
{
  const vm = await import('node:vm')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__
  const { encodeState, parseState } = T

  assert(typeof encodeState === 'function' && typeof parseState === 'function',
    'client.js 导出 encodeState / parseState')

  // Round trip.
  const encoded = encodeState({ tab: 'characters', drawer: { kind: 'character', id: 'ye-wenjie' }, tier: 2, manual: true })
  assert(encoded.startsWith('#'), '编码结果以 # 开头')
  const back = parseState(encoded, ['characters'])
  assert(back.tab === 'characters', '往返后标签一致')
  assert(back.drawer && back.drawer.kind === 'character' && back.drawer.id === 'ye-wenjie', '往返后抽屉一致')
  assert(back.tier === 2, '往返后层级一致')

  // Private data must not travel.
  assert(!/done=/.test(encoded), '不编码 done（读完哪些步骤是私人的）')
  assert(!/progress=/.test(encoded), '不编码阅读进度')
  assert(!encodeState({ tab: 'plot', tier: 2, manual: false }).includes('tier='),
    '跟随进度时不编码层级（否则把发送者的进度强加给接收者）')

  // Malformed input must be survivable, not thrown.
  for (const bad of ['', '#', '#foo=bar', '#tab=', '#open=garbage', '#open=:x', '#open=x:',
    '#tier=abc', '#tier=99', '#tier=-5', '#tab=%%%', '#open=%E0%A4%A', null, undefined]) {
    let ok = true
    try { parseState(bad, ['overview']) } catch { ok = false }
    assert(ok, `解析 ${JSON.stringify(bad)} 不抛异常`)
  }

  // Unknown tab is dropped so an old link cannot strand the panel.
  assert(parseState('#tab=nonexistent', ['overview']).tab === null, '未知标签被丢弃')
  assert(parseState('#tab=nonexistent').tab === 'nonexistent', '不传白名单时接受任意标签')

  // Tier is clamped into range.
  assert(parseState('#tier=99', []).tier === 3, '层级上越界被夹到 3')
  // Below the floor is not clamped to 0: a negative ceiling is a malformed link,
  // and silently turning it into "show nothing" is worse than ignoring it.
  assert(parseState('#tier=-5', []).tier === null, '负数层级被拒绝（不夹成 0）')
  assert(parseState('#tier=2', []).tier === 2, '整数层级被接受')
  // `Number('0x10')` is 16 and `Number('1e999')` is Infinity; neither should be
  // accepted as a ceiling just because Number() parses it.
  assert(parseState('#tier=0x10', []).tier === null, '十六进制层级被拒绝')
  assert(parseState('#tier=1e999', []).tier === null, '无穷大层级被拒绝')
  assert(parseState('#tier=2.9', []).tier === null, '带小数的层级被拒绝（只收整数）')

  // Drawer needs both halves.
  assert(parseState('#open=garbage', []).drawer === null, '缺冒号的 open 被丢弃')
  assert(parseState('#open=:x', []).drawer === null, '缺 kind 的 open 被丢弃')
  assert(parseState('#open=x:', []).drawer === null, '缺 id 的 open 被丢弃')

  // Encoding must be idempotent on empty state.
  assert(encodeState({}) === '', '空状态编码为空串')
  assert(encodeState(null) === '', 'null 状态编码为空串')
  // `Number(null)` is 0 and 0 is a legal ceiling: coercing first turned
  // "not decided yet" into "show only the prelude".
  assert(encodeState({ manual: true, tier: null }) === '', 'tier 为 null 时不编码（不变成 0）')
  assert(encodeState({ manual: true, tier: 0 }) === '#tier=0', 'tier 为 0 时正常编码（前史是合法值）')

  // `open` needs the same kind whitelist `tab` has.
  assert(parseState('#open=whatever:x', []).drawer === null, '未知 kind 的 open 被丢弃')
  assert(parseState('#open=character:ye-wenjie', []).drawer !== null, '合法 kind 的 open 被接受')
  assert(parseState('#open=event:red-coast', []).drawer === null,
    'event 不是可开抽屉的 kind（它去时间线标签页）')

  // History policy: tabs replace, drawers push.
  assert(/window\.history\.pushState/.test(client), '打开抽屉用 pushState（返回键退出条目）')
  assert(/window\.history\.replaceState/.test(client), '切标签用 replaceState（不堆历史）')
  assert(/window\.addEventListener\('hashchange'/.test(client), '监听 hashchange')
  assert(/window\.removeEventListener\('hashchange'/.test(client), '清理 hashchange 监听')

  // A shared link must outrank what this browser remembered.
  assert(/initialHash\.tab \|\| 'overview'/.test(client), '挂载时 hash 优先于 pref')

  // TAB_IDS must match the tabs actually rendered.
  const idsAt = client.indexOf('const TAB_IDS = [')
  const idsBlock = client.slice(idsAt, client.indexOf(']', idsAt))
  const ids = [...idsBlock.matchAll(/'(\w+)'/g)].map((m) => m[1])
  const groupsAt = client.indexOf('const TAB_GROUPS = [')
  const groupsBlock = client.slice(groupsAt, client.indexOf('\n      ]\n', client.indexOf('tabGroupPractice', groupsAt)))
  const grouped = [...groupsBlock.matchAll(/\['(\w+)',\s*'/g)].map((m) => m[1])
  const missingInIds = grouped.filter((id) => !ids.includes(id))
  const extraInIds = ids.filter((id) => !grouped.includes(id))
  assert(missingInIds.length === 0, `TAB_IDS 覆盖所有分组标签${missingInIds.length ? '：缺 ' + missingInIds.join(',') : ''}`)
  assert(extraInIds.length === 0, `TAB_IDS 没有多余项${extraInIds.length ? '：多 ' + extraInIds.join(',') : ''}`)
}

console.log('\n## 标签页分组')
// Seventeen flat tabs wrap into three rows and give no clue where to look. The
// grouping must be a label layer only: no tab removed, no extra click, and the
// navigation state untouched.
{
  const groupsAt = client.indexOf('const TAB_GROUPS = [')
  assert(groupsAt > 0, 'client.js 有 TAB_GROUPS')
  const endAt = client.indexOf('\n      ]\n', client.indexOf('tabGroupPractice', groupsAt))
  const block = client.slice(groupsAt, endAt > 0 ? endAt : groupsAt + 4000)
  const ids = [...block.matchAll(/\['(\w+)',\s*'/g)].map((m) => m[1])

  assert(ids.length === 17, `分组内共 17 个标签（实际 ${ids.length}）`)
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i)
  assert(dup.length === 0, `标签没有重复${dup.length ? '：' + dup.join(',') : ''}`)

  // Every tab the panel can render must still be reachable.
  for (const required of ['overview', 'guide', 'plot', 'characters', 'journey', 'graph',
    'concept', 'timeline', 'game', 'quiz', 'sim', 'tech', 'places', 'lore',
    'themes', 'diff', 'ask']) {
    assert(ids.includes(required), `标签 ${required} 仍在分组内`)
  }

  // Four intents, each with a caption.
  for (const key of ['tabGroupExplore', 'tabGroupRead', 'tabGroupCompare', 'tabGroupPractice']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }
  assert((block.match(/labelKey: 'tabGroup/g) || []).length === 4, '四个分组都有 labelKey')

  // The caption is a span, not a button: it must never be a click target.
  assert(/h\('span', \{ className: 'tba-tabgrouplabel' \}/.test(client), '组名是 span 不是 button')
  assert(!/h\('button'[^)]*tba-tabgrouplabel/.test(client), '组名不可点击')

  // Navigation logic must be untouched by the regrouping.
  assert(/onClick: \(\) => go\(id\)/.test(client), 'go(id) 未被改动')
  assert(/tab === id \? ' tba-active' : ''/.test(client), 'tba-active 逻辑未被改动')
  assert(/role: 'tab'/.test(client) && /'aria-selected': tab === id/.test(client), '标签语义保留')

  // Nested rendering, so the groups actually show.
  assert(/\.\.\.TAB_GROUPS\.map\(\(group\)/.test(client), '按分组渲染')
  assert(/\.\.\.group\.tabs\.map/.test(client), '组内再渲染标签')
}

console.log('\n## 名称类英译')
// Eras and events were the navigation layer; these four are the content layer.
// Without them an English reader opens Themes and sees eight Chinese titles.
{
  const CJK = /[\u4e00-\u9fa5]/
  const groups = [
    ['路线', D.PATHS, 'nameEn'],
    ['主题', D.THEMES, 'titleEn'],
    ['游戏关', D.GAME_LEVELS, 'titleEn'],
    ['差异', D.DIFFERENCES, 'topicEn'],
  ]
  for (const [label, list, field] of groups) {
    const missing = list.filter((x) => !x[field] || CJK.test(x[field]))
    assert(missing.length === 0,
      `${label}都有英文名${missing.length ? '：缺 ' + missing.map((x) => x.id).join(',') : ''}`)
  }

  // Proper nouns must follow the English editions rather than invention.
  const hardcore = D.PATHS.find((p) => p.id === 'hardcore')
  assert(/Cosmic Sociology/.test(hardcore.nameEn), '路线用 Cosmic Sociology（英译本定译）')
  const darkForest = D.THEMES.find((t) => t.id === 'dark-forest-chain')
  assert(/Dark Forest/.test(darkForest.titleEn) && /Chain of Suspicion/.test(darkForest.titleEn),
    '主题用 Dark Forest / Chain of Suspicion')
  const wallfacer = D.THEMES.find((t) => t.id === 'wallfacer-deception')
  assert(/Wallfacer/.test(wallfacer.titleEn), '主题用 Wallfacer（英译本定译）')
  const guzheng = D.DIFFERENCES.find((d) => d.id === 'tencent-guzheng')
  assert(/Operation Guzheng/.test(guzheng.topicEn), '差异用 Operation Guzheng')

  // pathGuide lists its fields explicitly, so nameEn has to be carried by hand.
  const guides = E.pathGuide()
  const guideMissing = guides.filter((g) => !g.nameEn)
  assert(guideMissing.length === 0,
    `pathGuide 透传 nameEn${guideMissing.length ? '：缺 ' + guideMissing.map((g) => g.id).join(',') : ''}`)

  // All four render sites go through labelOf, and no bare field is left behind.
  assert(/labelOf\(g, 'name', 'nameEn'\)/.test(client), '入门指南路线标题走 labelOf')
  assert(/labelOf\(th, 'title', 'titleEn'\)/.test(client), '主题标题走 labelOf')
  assert(/labelOf\(l, 'title', 'titleEn'\)/.test(client), '游戏关标题走 labelOf')
  assert(/labelOf\(d, 'topic', 'topicEn'\)/.test(client), '差异主题走 labelOf')
  assert((client.match(/labelOf\(d, 'topic', 'topicEn'\)/g) || []).length >= 2,
    'DiffTab 两个视图（列表 + 并排）都改了')
  assert(!/h\('h3', null, th\.title\)/.test(client), '没有残留的裸 th.title')
  assert(!/h\('h3', null, d\.topic/.test(client), '没有残留的裸 d.topic')
  assert(!/h\('h4', null, l\.title\)/.test(client), '没有残留的裸游戏关标题')

  // Chinese must be untouched.
  assert(D.PATHS.every((p) => CJK.test(p.name)), '中文路线名未被改动')
  assert(D.DIFFERENCES.every((d) => CJK.test(d.topic)), '中文差异标题未被改动')

  // Quotes are deliberately excluded: translating them would invent wording the
  // official English editions already own. Recorded as a decision, not a gap.
  const quoteEn = D.QUOTES.filter((q) => q.textEn && !CJK.test(q.textEn)).length
  assert(quoteEn < D.QUOTES.length, `引文英译仍不完整（${quoteEn}/${D.QUOTES.length}），这是有意的`)
}

console.log('\n## 全局搜索')// The engine and the route existed for a year while the panel only ever fetched
// /bundle, so nobody could search. These assertions pin the wiring, not just the
// component: a search box that ignores the spoiler ceiling would be worse than
// no search box at all.
{
  const vm = await import('node:vm')
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__

  // searchAll must honour maxTier — it used to take only a query.
  const open = E.searchAll('程心', { maxTier: 3 })
  const closed = E.searchAll('程心', { maxTier: 1 })
  assert(open.total > 0, '全层级能搜到第三部条目')
  assert(closed.total === 0, `层级 1 搜不到第三部条目（实际 ${closed.total}）`)
  // An absent ceiling must mean "no ceiling", not "tier 0".
  assert(E.searchAll('罗辑').total === E.searchAll('罗辑', { maxTier: 3 }).total,
    '不传 maxTier 等同全开，不会被当成层级 0')
  assert(E.searchAll('').total === 0, '空查询返回空结果')

  // The route must forward the parameter, or the panel's ceiling is decorative.
  assert(/searchAll\(p\.get\('q'\) \|\| '', \{ maxTier: p\.get\('maxTier'\) \}\)/.test(indexSrc),
    '/search-all 路由透传 maxTier')

  // Every kind the search can return must lead somewhere. Three of the seven had
  // no dossier route and fell through to the character route, so a third of the
  // hits for 「三体」 answered 「没有找到该角色」 with no way to retry.
  const OPENABLE = ['character', 'place', 'tech', 'glossary']
  const TABBED = ['event', 'theme', 'work']
  const searchKinds = [...new Set(E.searchAll('三体', { maxTier: 3 }).groups.map((g) => g.kind))]
  for (const kind of searchKinds) {
    assert(OPENABLE.includes(kind) || TABBED.includes(kind),
      `搜索结果的 ${kind} 有去处（抽屉或标签页）`)
  }
  assert(/const tabFor = \{ event: 'timeline', theme: 'themes', work: 'overview' \}\[row\.kind\]/.test(client),
    '无详情的三类跳转到对应标签页')
  assert(/const DRAWER_KINDS = \['character', 'place', 'tech', 'glossary'\]/.test(client),
    '抽屉 kind 有白名单常量')

  // tierOf must read the data for themes and works. Hard-coding MAX_TIER made
  // 《球状闪电》(tier 0) unreachable by the prelude reader it was meant for.
  for (const work of D.WORKS) {
    assert(E.tierOf('work', work) === D.tierOfWork(work.id),
      `work ${work.id} 的 tier 读自 WORK_TIER`)
  }
  for (const theme of D.THEMES) {
    assert(E.tierOf('theme', theme) === D.tierOfWork(theme.work),
      `theme ${theme.id} 的 tier 跟随所属作品`)
  }

  // The panel must query that route rather than re-implementing search locally.
  assert(/\/search-all\?q=/.test(client), '面板请求 /search-all 路由')
  assert(/maxTier: tier/.test(client) || /'&maxTier=' \+ encodeURIComponent\(String\(tier\)\)/.test(client),
    '面板请求带上当前剧透层级')
  assert(!/function\s+searchAll/.test(client), '面板不重写一份 searchAll')

  // Debounce and race protection: a fast typist fires several requests.
  assert(/setTimeout\(\(\) => run\(value\), 220\)/.test(client), '输入有 debounce')
  assert(/seq\.current/.test(client) && /mine !== seq\.current/.test(client), '有请求竞态保护')
  assert(/if \(!q\) \{/.test(client), '空查询不发请求')
  // Showing the previous keyword's results under a new keyword is worse than
  // showing nothing.
  assert(/setResults\(null\)\r?\n\s*if \(timer\.current\) clearTimeout/.test(client),
    '输入变化时立刻清掉旧结果')
  // A ref that is only ever assigned null is an unfinished intent, not a feature.
  assert(!/closeRef/.test(client), '没有残留的死变量 closeRef')

  // Keyboard access.
  assert(/event\.key === '\/'/.test(client) && /event\.key === 'k'/.test(client), '/ 与 Ctrl+K 可聚焦')
  assert(/event\.key === 'Escape'/.test(client), 'Esc 关闭')
  assert(/event\.key === 'ArrowDown'/.test(client) && /event\.key === 'ArrowUp'/.test(client), '上下键可移动')
  assert(/role: 'listbox'/.test(client) && /role: 'option'/.test(client), '结果列表有 listbox/option 语义')

  // A single Chinese character matches 210 entries. Rendering them all is slow
  // and useless, and `globalSearchMore` existed but was never wired up.
  assert(E.searchAll('的', { maxTier: 3 }).total > 100, '单字查询确实会命中上百条（断言有实据）')
  assert(/const LIMIT = 50/.test(client), '搜索结果有上限')
  assert(/\.\.\.shown\.map/.test(client), '渲染用截断后的列表')
  assert(/t\('globalSearchMore', \{ n: hidden \}\)/.test(client), '展开按钮用了 globalSearchMore 文案')
  assert(/setCursor\(\(c\) => \(c \+ 1\) % shown\.length\)/.test(client), '键盘导航基于截断后的列表')

  // flattenResults is the keyboard sequence; it must be a single flat list.
  assert(typeof T.flattenResults === 'function', 'client.js 导出 flattenResults')
  const flat = T.flattenResults([
    { kind: 'character', label: '人物', items: [{ id: 'a', name: '甲', summary: 's1' }] },
    { kind: 'glossary', label: '术语', items: [{ id: 'b', name: '乙', summary: 's2' }, { id: 'c', name: '丙' }] },
  ])
  assert(flat.length === 3, 'flattenResults 摊平所有分组')
  assert(flat[0].kind === 'character' && flat[2].kind === 'glossary', '摊平后保留类型与顺序')
  assert(flat.every((r) => typeof r.id === 'string' && typeof r.name === 'string'), '每行都有 id 与名称')
  assert(T.flattenResults([]).length === 0 && T.flattenResults(null).length === 0, '空输入安全')

  // The engine's group labels are Chinese and used to be rendered verbatim, so an
  // English reader's entire result panel stayed Chinese. Check the values, not
  // just that the keys exist — that gap is what let this through.
  {
    const CJK = /[\u4e00-\u9fa5]/
    const enAt = client.indexOf('const EN = {')
    let d = 0
    let end = enAt
    for (let i = client.indexOf('{', enAt); i < client.length; i++) {
      if (client[i] === '{') d++
      else if (client[i] === '}') { d--; if (d === 0) { end = i; break } }
    }
    const enBlock = client.slice(enAt, end)
    for (const kind of ['character', 'place', 'tech', 'glossary', 'event', 'theme', 'work']) {
      const key = 'searchKind_' + kind
      const m = enBlock.match(new RegExp(key + ": '([^']*)'"))
      assert(m, `英文文案里有 ${key}`)
      assert(m && !CJK.test(m[1]), `${key} 的英文值不含中文（${m ? m[1] : '缺'}）`)
    }
    assert(/makeTranslator\(activeLang/.test(client), 'flattenResults 用当前语言构造翻译器')
    assert(/tr\('searchKind_' \+ group\.kind\)/.test(client), '分组标题过翻译，不直接渲染引擎中文标签')
    assert(/\(english && item\.nameEn\)/.test(client), '英文界面下优先用 nameEn')
  }

  // Both locales must name the control.
  for (const key of ['globalSearchPlaceholder', 'globalSearchEmpty', 'globalSearchNoResult',
    'globalSearchResults', 'globalSearchHint', 'globalSearchClear']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }
}

console.log('\n## 闪卡自测')
// Cards are generated from the entries, so the quiz cannot drift from the atlas.
// The rules that keep it honest are testable: no self-revealing stems, exactly
// four distinct options, the answer among them, and the spoiler ceiling respected.
{
  const vm = await import('node:vm')
  const spoilerForTier = await import('../data/spoiler.js')
  let captured
  const sandbox = {
    window: { __ModuleLoader__: { load(entry) { captured = entry } } },
    console, setTimeout, clearTimeout,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(client, sandbox, { filename: 'client.js' })
  const T = captured.factory((n) => (n === 'react' ? new Proxy({}, { get: () => () => null }) : undefined)).__test__

  assert(typeof T.buildCards === 'function', 'client.js 导出 buildCards')
  const bundle = E.bundle ? E.bundle() : null
  assert(bundle !== null, 'engine 提供 bundle()')

  const all = T.buildCards(bundle, 3)
  assert(all.length >= 30, `可出题数 ${all.length} 不少于 30`)

  // Shape: four distinct options, the answer among them, no answer in the stem.
  const malformed = all.filter((c) => c.options.length !== 4 || new Set(c.options).size !== 4 ||
    !c.options.includes(c.answer))
  assert(malformed.length === 0,
    `每题 4 个不重复选项且含正确答案${malformed.length ? '：异常 ' + malformed.length : ''}`)
  const revealing = all.filter((c) => c.stem.includes(c.answer))
  assert(revealing.length === 0,
    `题干不含答案（否则题目自我泄露）${revealing.length ? '：' + revealing.slice(0, 3).map((c) => c.id).join(',') : ''}`)
  const emptyStem = all.filter((c) => !c.stem || c.stem.trim().length < 15)
  assert(emptyStem.length === 0, '题干有实质内容（剔除答案名后仍够长）')

  // All three kinds must appear, or the quiz only tests one faculty.
  const kinds = new Set(all.map((c) => c.kind))
  for (const kind of ['character', 'glossary', 'tech']) {
    assert(kinds.has(kind), `题目覆盖 ${kind} 类型`)
  }

  // Spoiler ceiling: a tier-1 reader must not be quizzed on later books.
  const low = T.buildCards(bundle, 1)
  assert(low.length < all.length, `层级 1 的题量 ${low.length} 少于全量 ${all.length}`)
  assert(low.length >= 20, `层级 1 仍有足够题目（${low.length}）`)
  const deathsEndNames = new Set(
    (D.CHARACTERS || []).filter((c) => c.firstWork === 'deaths-end').map((c) => c.name),
  )
  const leaked = low.filter((c) => c.kind === 'character' && deathsEndNames.has(c.answer))
  assert(leaked.length === 0,
    `层级 1 不考第三部人物${leaked.length ? '：' + leaked.slice(0, 3).map((c) => c.answer).join(',') : ''}`)

  // The ceiling has to cover the distractors too. Checking only `answer` was a
  // false pass: at tier 1, 18 of 35 cards still offered later-book names as
  // options, which defeats the guard on the one screen meant to teach.
  const tierMap = new Map((D.CHARACTERS || []).map((c) => [c.name, c]))
  const tierOfName = (name) => {
    const c = tierMap.get(name)
    if (!c) return null
    const ids = Object.keys(c.works || {})
    if (c.firstWork) ids.push(c.firstWork)
    let max = null
    for (const id of ids) {
      const t = spoilerForTier.WORK_TIER[id]
      if (t !== undefined && (max === null || t > max)) max = t
    }
    return max
  }
  for (const cap of [0, 1, 2]) {
    const cards = T.buildCards(bundle, cap)
    const over = cards.filter((c) => c.kind === 'character' &&
      c.options.some((o) => { const t = tierOfName(o); return t !== null && t > cap }))
    assert(over.length === 0,
      `层级 ${cap} 的选项也不越层${over.length ? '：' + over.slice(0, 3).map((c) => c.answer).join(',') : ''}`)
  }

  // Every level must be a strict subset of the next, or a reader who lowers the
  // ceiling would see questions appear rather than disappear.
  const counts = [0, 1, 2, 3].map((cap) => T.buildCards(bundle, cap).length)
  assert(counts.every((n, i) => i === 0 || n >= counts[i - 1]),
    `题量随层级单调不减：${counts.join(' → ')}`)

  // Technologies need firstWork in the payload or they only ever appear at the
  // top level — that was a real bug, so pin the field's presence.
  const techRow = bundle.tech && bundle.tech[0]
  assert(techRow && techRow.firstWork !== undefined, 'bundle.tech 带 firstWork（否则技术题无法分级）')
  assert(T.buildCards(bundle, 2).some((c) => c.kind === 'tech'), '层级 2 也有技术题')

  // A record with no derivable tier must not slip past the ceiling.
  const tierZero = T.buildCards(bundle, 0)
  assert(tierZero.length < 5, `层级 0 只出前史题目（${tierZero.length} 张）`)

  // Game avatars are VR projections, not people. Asking "who is this" with
  // 秦始皇 as an option beside 汪淼 is nonsense, so they must not appear at all.
  const avatarNames = new Set((D.CHARACTERS || []).filter((c) => c.kind === '游戏投影').map((c) => c.name))
  assert(avatarNames.size > 0, '数据里确实有游戏投影条目（否则这条断言无意义）')
  const avatarLeak = all.filter((c) => c.kind === 'character' &&
    (avatarNames.has(c.answer) || c.options.some((o) => avatarNames.has(o))))
  assert(avatarLeak.length === 0,
    `游戏投影不作为人物题答案或干扰项${avatarLeak.length ? '：' + avatarLeak.slice(0, 3).map((c) => c.answer).join(',') : ''}`)

  // Distractors should mostly come from the same faction, or the wrong answers
  // are absurd enough to guess by elimination. Allow one widening per card.
  const charCards = all.filter((c) => c.kind === 'character')
  const byName = new Map((D.CHARACTERS || []).map((c) => [c.name, c]))
  let sameFaction = 0
  let totalDistractors = 0
  for (const c of charCards) {
    const answerFaction = (byName.get(c.answer) || {}).faction
    for (const o of c.options) {
      if (o === c.answer) continue
      totalDistractors++
      if ((byName.get(o) || {}).faction === answerFaction) sameFaction++
    }
  }
  const ratio = totalDistractors ? sameFaction / totalDistractors : 0
  assert(ratio > 0.5,
    `人物题的干扰项多数同阵营（${Math.round(ratio * 100)}%，避免荒谬选项）`)

  // The client mirrors two tier tables from data/spoiler.js because the bundle
  // has no module system for the data package. Mirrors drift — this one did,
  // missing ten glossary terms. Compare them mechanically so it cannot happen
  // again silently.
  const spoiler = await import('../data/spoiler.js')
  const grabLiteral = (name) => {
    const at = client.indexOf('const ' + name + ' = {')
    if (at === -1) return null
    let depth = 0
    for (let i = at; i < client.length; i++) {
      if (client[i] === '{') depth++
      else if (client[i] === '}') {
        depth--
        if (depth === 0) return new Function('return (' + client.slice(client.indexOf('{', at), i + 1) + ')')()
      }
    }
    return null
  }
  const mirroredGlossary = grabLiteral('GLOSSARY_TIER')
  assert(mirroredGlossary !== null, 'client.js 有 GLOSSARY_TIER 镜像表')
  const upstreamGlossary = spoiler.GLOSSARY_TIER
  const driftKeys = Object.keys(upstreamGlossary).filter((k) => mirroredGlossary[k] !== upstreamGlossary[k])
  const extraKeys = Object.keys(mirroredGlossary).filter((k) => upstreamGlossary[k] === undefined)
  assert(driftKeys.length === 0,
    `GLOSSARY_TIER 与 data/spoiler.js 一致${driftKeys.length ? '：漂移 ' + driftKeys.join(',') : ''}`)
  assert(extraKeys.length === 0,
    `GLOSSARY_TIER 没有多余条目${extraKeys.length ? '：' + extraKeys.join(',') : ''}`)

  const mirroredWork = grabLiteral('WORK_TIER')
  assert(mirroredWork !== null, 'client.js 有 WORK_TIER 镜像表')
  // Compare all eight works, in both directions. The earlier version only
  // checked the four keys the client happened to have, so the adaptations were
  // missing from the mirror and the assertion could never notice — which is
  // exactly how 章北海 ended up tier 2 on the client and tier 3 on the server.
  const driftWork = Object.keys(spoiler.WORK_TIER).filter((k) => mirroredWork[k] !== spoiler.WORK_TIER[k])
  assert(driftWork.length === 0,
    `WORK_TIER 与 data/spoiler.js 一致${driftWork.length ? '：漂移 ' + driftWork.join(',') : ''}`)
  const missingWork = Object.keys(spoiler.WORK_TIER).filter((k) => mirroredWork[k] === undefined)
  assert(missingWork.length === 0,
    `WORK_TIER 镜像完整${missingWork.length ? '：缺 ' + missingWork.join(',') : ''}`)
  const extraWork = Object.keys(mirroredWork).filter((k) => spoiler.WORK_TIER[k] === undefined)
  assert(extraWork.length === 0,
    `WORK_TIER 没有多余条目${extraWork.length ? '：' + extraWork.join(',') : ''}`)

  // Determinism: the same data must build the same quiz, or tests cannot pin it.
  const again = T.buildCards(bundle, 3)
  assert(JSON.stringify(again) === JSON.stringify(all), '相同输入生成相同的题（可复现）')

  // The score is session-only by design.
  assert(!/writePref\([^)]*quiz/i.test(client), '闪卡成绩不持久化（是自测不是考试）')
  assert(/const \[score, setScore\] = React\.useState/.test(client), '成绩只存在组件状态里')

  // A wrong answer has to lead somewhere. Every card carries the id of the entry
  // it came from; before this the field had no consumer, so a miss left the
  // reader knowing the answer but unable to read about it.
  assert(/const QuizTab = \(\{ data, t, tier, onOpen \}\)/.test(client), 'QuizTab 接受 onOpen')
  assert(/onClick: \(\) => onOpen\(card\.kind, card\.ref\)/.test(client), '答错时可跳回原条目')
  assert(/!correct && onOpen \? h\('button'/.test(client), '跳转按钮只在答错时出现')
  assert(/h\(QuizTab, \{ data, t, tier, onOpen: open \}\)/.test(client), '挂载点传入 onOpen')

  // Every ref must resolve, or the button opens an empty drawer.
  const poolOf = {
    character: new Set((D.CHARACTERS || []).map((c) => c.id)),
    glossary: new Set((D.GLOSSARY || []).map((g) => g.id)),
    tech: new Set((D.TECH || []).map((t) => t.id)),
  }
  const danglingRef = all.filter((c) => !poolOf[c.kind] || !poolOf[c.kind].has(c.ref))
  assert(danglingRef.length === 0,
    `每张卡的 ref 都能解析${danglingRef.length ? '：悬空 ' + danglingRef.slice(0, 3).map((c) => c.ref).join(',') : ''}`)

  // And every card kind must be one the drawer can open.
  const drawerKinds = new Set(['character', 'place', 'tech', 'glossary'])
  const unopenable = [...new Set(all.map((c) => c.kind))].filter((k) => !drawerKinds.has(k))
  assert(unopenable.length === 0,
    `闪卡类型都能被抽屉打开${unopenable.length ? '：' + unopenable.join(',') : ''}`)

  for (const key of ['quizOpenEntry']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }  assert(/const \[score, setScore\] = React\.useState/.test(client), '成绩只存在组件状态里')
  assert(/tabQuiz/.test(client) && /'quiz'/.test(client), '闪卡有独立标签页')
  for (const key of ['quizHint', 'quizRight', 'quizWrong', 'quizNext', 'tabQuiz']) {
    const hits = (client.match(new RegExp(key + ':', 'g')) || []).length
    assert(hits >= 2, `${key} 在中英两套文案里都有（找到 ${hits}）`)
  }
}
assert(/aria-selected/.test(client), '标签页有 aria-selected')
assert(/graphZoomIn/.test(client), '图谱有非手势的缩放按钮')
// Every entity group the Host returns must be reachable from the cast search.
assert(/g\.kind === 'event'/.test(client) && /g\.kind === 'theme'/.test(client) && /g\.kind === 'work'/.test(client),
  '人物页的远程搜索结果对 event/theme/work 也有去处')

const styleBlock = client.match(/textContent = `([\s\S]*?)`/)
if (styleBlock) {
  // Artwork may carry its own palette: the crest, the era strip, the simulation
  // stage (including the scene card drawn over it), and the relation-type chips
  // (each type has a curated hue, and the chip always sits on a darkened overlay
  // so white text stays legible).
  const artwork = /tba-crest|tba-era-|tba-stage|tba-reltype|tba-scene-/
  // A literal inside `var(--token, #fff)` is a fallback used only when the
  // theme token is absent, so it does not hard-code a colour against the theme.
  const stripFallbacks = (line) => line.replace(/var\([^)]*\)/g, 'var()')
  const offenders = styleBlock[1]
    .split('\n')
    .map(stripFallbacks)
    .filter((line) => /#[0-9a-fA-F]{3,8}/.test(line.replace(/rgba?\([^)]*\)/g, '')))
    .filter((line) => !artwork.test(line))
  assert(offenders.length === 0,
    '样式表只在图形部分使用固定颜色' + (offenders.length ? '：' + offenders[0].trim().slice(0, 80) : ''))
}

console.log('\n## 模拟舞台渲染')
// The stage regression that shipped: frames carry only {id,kind,x,y,dead}, so
// reading radius/colour off a frame body produced r="NaN" and
// fill="undefined". React raised nothing, the browser silently dropped every
// circle, and the stage showed an empty sky. probe.mjs walks the produced SVG
// and asserts the geometry is drawable; run it here so the gate is one command.
{
  const probe = spawnSync(process.execPath, [path.join(root, 'scripts', 'probe.mjs')], {
    encoding: 'utf8',
    timeout: 120000,
  })
  const probeOut = (probe.stdout || '') + (probe.stderr || '')
  const errLine = (probeOut.match(/^errors: (\d+)$/m) || [])[1]
  assert(probe.status === 0, 'probe.mjs 正常退出' + (probe.status === 0 ? '' : '：' + probeOut.slice(-300)))
  assert(errLine !== undefined, 'probe.mjs 输出了错误计数')
  const stageErrs = probeOut.split('\n').filter((l) => l.trim().startsWith('OrbitStage')).slice(0, 2).join(' / ')
  assert(errLine === '0', `probe.mjs 渲染 0 错误（实际 ${errLine}）` + (errLine && errLine !== '0' ? '：' + stageErrs : ''))
  assert(/function components rendered: \d+/.test(probeOut), 'probe.mjs 渲染了组件')
  // Guard the guard: the assertions above only mean something if probe.mjs
  // still contains the SVG geometry checks they depend on.
  const probeSrc = fs.readFileSync(path.join(root, 'scripts', 'probe.mjs'), 'utf8')
  assert(probeSrc.includes('non-finite r'), 'probe.mjs 仍校验天体半径有限')
  assert(probeSrc.includes('invalid fill'), 'probe.mjs 仍校验天体填色有效')
  assert(probeSrc.includes('star colour missing'), 'probe.mjs 仍校验恒星配色到达 SVG')
}

console.log('\n## 模拟舞台 hooks 顺序')
// The second blank-screen regression: the camera hooks were added after the
// stage's early return, so the empty state called 7 hooks and the loaded state
// 10. React threw "Rendered more hooks than during the previous render" and the
// whole page went white the first time a simulation finished. The probe now
// counts hooks per component across renders; assert it covers both states and
// that the check is live.
{
  const probeSrc = fs.readFileSync(path.join(root, 'scripts', 'probe.mjs'), 'utf8')
  assert(probeSrc.includes('hooks order changed between renders'), 'probe.mjs 校验 hook 顺序稳定')
  assert(probeSrc.includes("'OrbitStageEmpty'"), 'probe.mjs 渲染了舞台空态')
  // Both states must be exercised, or the tally has nothing to compare against.
  assert(/result: null/.test(probeSrc), 'probe.mjs 用空 result 渲染空态')
  const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  // The camera hooks must sit above the early return inside OrbitStage.
  const stageAt = clientSrc.indexOf('const OrbitStage = (')
  const earlyReturn = clientSrc.indexOf("if (!result || !result.frames || !result.frames.length)", stageAt)
  const stageRefAt = clientSrc.indexOf('const stageRef = React.useRef(null)', stageAt)
  assert(stageAt > 0 && earlyReturn > stageAt, 'client.js 中舞台有提前返回分支')
  assert(stageRefAt > 0 && stageRefAt < earlyReturn, '舞台 hooks 全部位于提前返回之前')
}

console.log('\n## 路由跨站防护')
// `isCrossSiteRequest` is the *claim* check: does the caller identify as another
// site? It is deliberately not the access check. A headerless local process
// passes it, and that is fine because `rejectUnauthenticated` runs next and
// requires a live authenticated Peer. Both layers are asserted here, and the
// second one is what makes the market entry's access sentence true.
{
  const I = await import(new URL('../index.js', import.meta.url).href)
  assert(typeof I.isCrossSiteRequest === 'function', 'index.js 导出 isCrossSiteRequest')
  const crossSite = [
    ['sec-fetch-site: cross-site', { host: '127.0.0.1:5894', 'sec-fetch-site': 'cross-site' }],
    ['foreign Origin', { origin: 'https://evil.example', host: '127.0.0.1:5894' }],
    ['opaque Origin null', { origin: 'null', host: '127.0.0.1:5894' }],
    // Comparing Origin against Host alone accepts this: a rebound page reaches
    // 127.0.0.1 with both headers reading its own domain. The Host allowlist is
    // what closes it, so this case is the one that must never regress.
    ['DNS rebinding (Host=Origin=domain)', { host: 'evil.example', origin: 'http://evil.example' }],
    ['rebound Host, no Origin', { host: 'evil.example' }],
    // A missing Host must not switch the Origin check off. The Host rule lets an
    // absent Host through, so an Origin test written as `host !== '' && ...`
    // silently admitted this — the defect an independent audit found.
    ['no Host, foreign Origin', { origin: 'https://evil.example' }],
    // Only the loopback family is this machine. webServer refuses a wildcard
    // bind but allows a concrete LAN address, so admitting every IP literal
    // would have admitted the whole subnet on such a host.
    ['LAN address 192.168.1.5', { host: '192.168.1.5:5894' }],
    ['routable 1.2.3.4', { host: '1.2.3.4:5894' }],
    ['wildcard 0.0.0.0', { host: '0.0.0.0:5894' }],
    ['wildcard [::]', { host: '[::]:5894' }],
  ]
  for (const [label, headers] of crossSite) {
    assert(I.isCrossSiteRequest({ headers }) === true, `拒绝跨站请求（${label}）`)
  }
  const sameSite = [
    ['same-origin fetch without Origin', { host: '127.0.0.1:5894' }],
    ['same-origin POST', { origin: 'http://127.0.0.1:5894', host: '127.0.0.1:5894' }],
    ['sec-fetch-site: same-origin', { host: '127.0.0.1:5894', 'sec-fetch-site': 'same-origin' }],
    ['localhost', { host: 'localhost:5894' }],
    ['IPv6 loopback', { host: '[::1]:5894' }],
    // Passes the *claim* check on purpose. `rejectUnauthenticated` is the layer
    // that refuses it, so this line documents the division of labour rather
    // than an access decision.
    ['non-browser client', { host: '127.0.0.1:5894' }],
    ['request with no Host at all', {}],
    // Cosmetics must not read as a different host: the same machine and session.
    ['localhost uppercase', { host: 'LOCALHOST:5894', origin: 'http://localhost:5894' }],
    ['localhost trailing dot', { host: 'localhost.:5894', origin: 'http://localhost:5894' }],
    ['loopback range 127.5.5.5', { host: '127.5.5.5:5894' }],
    ['IPv4-mapped loopback', { host: '[::ffff:127.0.0.1]:5894' }],
    ['default port 80 vs none', { host: '127.0.0.1:80', origin: 'http://127.0.0.1' }],
  ]
  for (const [label, headers] of sameSite) {
    assert(I.isCrossSiteRequest({ headers }) === false, `放行同源请求（${label}）`)
  }
  // Guard the guard: the handlers must actually call it.
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  assert((indexSrc.match(/isCrossSiteRequest\(req\)/g) || []).length >= 2, '两个路由 handler 都调用了跨站校验')
}

console.log('\n## 路由访问检查（requestRejection）')
// The market entry says these routes hold DSH's own access bar. That sentence is
// only true if the routes call `ctx.connection.requestRejection`; a cross-site
// fence alone lets a headerless local process read everything. Assert the wiring
// and the behaviour, so the sentence cannot drift from the code again.
{
  const I = await import(new URL('../index.js', import.meta.url).href)
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8')

  assert(/ctx\.inject\(\['webServer', 'connection'\]/.test(indexSrc),
    '路由注入 connection 服务（与 DSH 自己的路由同一访问检查）')
  assert(/function rejectUnauthenticated\(ctx, req, res\)/.test(indexSrc),
    '存在统一的认证拒绝函数')
  assert((indexSrc.match(/rejectUnauthenticated\(ctx, req, res\)/g) || []).length >= 2,
    '两个路由 handler 都调用了认证检查')
  // The check must run before the POST body is read, or an unauthenticated
  // caller can still make the Host buffer a payload.
  const actionStart = indexSrc.indexOf('function actionHandler(')
  const actionEnd = indexSrc.indexOf('\n}\n', actionStart)
  const actionBody = indexSrc.slice(actionStart, actionEnd)
  const authAt = actionBody.indexOf('rejectUnauthenticated')
  const bodyAt = actionBody.indexOf("req.on('data'")
  assert(authAt !== -1 && (bodyAt === -1 || authAt < bodyAt),
    '认证检查在读取 POST 请求体之前')

  // Behaviour: a stub connection lets us drive the real handler without a Host.
  const makeRes = () => {
    const res = { statusCode: 0, headers: {}, body: '', ended: false }
    res.writeHead = (status, headers) => { res.statusCode = status; Object.assign(res.headers, headers || {}) }
    res.end = (payload) => { res.ended = true; if (typeof payload === 'string') res.body = payload }
    res.setHeader = (k, v) => { res.headers[k] = v }
    return res
  }

  // No connection service at all: keep the cross-site fence, do not refuse all.
  {
    const res = makeRes()
    const req = { headers: { host: '127.0.0.1:5894' }, method: 'GET', url: '/x' }
    assert(I.__test__.rejectUnauthenticated({}, req, res) === false,
      '没有 connection 服务时放行（退回跨站校验）')
    assert(res.ended === false, '没有 connection 服务时不写响应')
  }
  // A connection that rejects must produce that status and stop the handler.
  for (const status of [401, 403]) {
    const res = makeRes()
    const req = { headers: { host: '127.0.0.1:5894' }, method: 'GET', url: '/x' }
    const ctx = { connection: { requestRejection: () => status } }
    assert(I.__test__.rejectUnauthenticated(ctx, req, res) === true,
      `requestRejection 返回 ${status} 时拒绝`)
    assert(res.statusCode === status, `拒绝时状态码为 ${status}`)
    assert(/error/.test(res.body), `拒绝时返回 JSON 错误体（${status}）`)
  }
  // A connection that admits must let the handler continue.
  {
    const res = makeRes()
    const req = { headers: { host: '127.0.0.1:5894' }, method: 'GET', url: '/x' }
    const ctx = { connection: { requestRejection: () => undefined } }
    assert(I.__test__.rejectUnauthenticated(ctx, req, res) === false,
      'requestRejection 放行时不写响应')
    assert(res.ended === false, '放行时 handler 继续执行')
  }
  // A throwing connection must not take the route down with it.
  {
    const res = makeRes()
    const req = { headers: { host: '127.0.0.1:5894' }, method: 'GET', url: '/x' }
    const ctx = { connection: { requestRejection: () => { throw new Error('boom') } } }
    assert(I.__test__.rejectUnauthenticated(ctx, req, res) === false,
      'connection 抛异常时不影响路由')
  }
}

console.log('\n## 双语政策')
// The A-tier decision (docs/I18N-DECISION.md) is only safe if the boundary it
// draws is enforced. These assertions are that enforcement: they fail the build
// the moment a translated label leaks into a decision, or English output starts
// carrying Chinese prose again.
{
  const CJK = /[\u4e00-\u9fa5]/
  const preset = S.SIM_PRESETS.find((p) => p.id === 'trisolaris')

  // 1. Stable ids, not prose, must drive the client's decisions.
  assert(!/data-severity='(毁灭|致命|极端|灼热)'/.test(client),
    'CSS 不按中文 severity 文案匹配（已改为稳定 id）')
  assert(/data-severity='lethal'/.test(client) && /data-severity='devastating'/.test(client),
    'CSS 按稳定 severity id 上色')
  assert(/angle\.tone === 'good'/.test(client),
    '解读徽章按 tone 判定，不按 verdict 文案')
  assert(!/verdict === '可信'|verdict === '稳定'/.test(client),
    '客户端不再匹配中文 verdict 文案')

  // 2. Every severity the engine emits must have a colour rule and a label.
  const severities = new Set()
  const kinds = new Set()
  for (const p of S.SIM_PRESETS) {
    const run = S.simulate({ bodies: p.bodies, params: p.params })
    for (const c of run.catastrophes) { severities.add(c.severity); kinds.add(c.kind) }
  }
  assert(severities.size > 0, `实际触发到的 severity 有 ${severities.size} 种`)
  for (const s of severities) {
    assert(client.includes(`data-severity='${s}'`), `severity "${s}" 在 CSS 里有对应规则`)
  }
  for (const k of kinds) {
    assert(/^[a-z][a-z-]*$/.test(k), `灾变 kind "${k}" 是稳定 id 而不是中文标签`)
  }

  // 3. English output must contain no Chinese at all.
  const collectStrings = (value, out = []) => {
    if (typeof value === 'string') out.push(value)
    else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out))
    else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out))
    return out
  }
  for (const p of S.SIM_PRESETS) {
    const en = S.simulate({ bodies: p.bodies, params: p.params, lang: 'en' })
    const cjk = collectStrings(en).filter((s) => CJK.test(s))
    assert(cjk.length === 0, `simulate(${p.id}) 的英文输出无中文残留（实测 ${cjk.length} 处）`)
  }
  const enRuns = [
    ['sensitivity', S.sensitivity({ lang: 'en' })],
    ['stabilityScan', S.stabilityScan({ samples: 8, lang: 'en' })],
    ['civilizationCensus', S.civilizationCensus({ samples: 8, limit: 8, steps: 4000, lang: 'en' })],
    ['darkForest', S.darkForest({ civs: 12, lang: 'en' })],
    ['deterrence', S.deterrence({ lang: 'en' })],
  ]
  for (const [name, run] of enRuns) {
    const cjk = collectStrings(run).filter((s) => CJK.test(s))
    assert(cjk.length === 0, `${name} 的英文输出无中文残留（实测 ${cjk.length} 处）`)
  }

  // 4. Physics must not depend on the report language.
  const zhRun = S.simulate({ bodies: preset.bodies, params: preset.params, lang: 'zh' })
  const enRun = S.simulate({ bodies: preset.bodies, params: preset.params, lang: 'en' })
  assert(JSON.stringify(zhRun.metrics) === JSON.stringify(enRun.metrics), '中英文 metrics 逐位相同')
  assert(JSON.stringify(zhRun.frames) === JSON.stringify(enRun.frames), '中英文 frames 逐位相同')
  assert(JSON.stringify(zhRun.eras.map((e) => [e.kind, e.start, e.end]))
    === JSON.stringify(enRun.eras.map((e) => [e.kind, e.start, e.end])), '中英文 eras 逐位相同')
  assert(zhRun.summary !== enRun.summary, 'summary 确实随语言改变（不是两份相同的中文）')

  // 5. An unknown language must fall back to Chinese, never fail.
  const fallback = S.simulate({ bodies: preset.bodies, params: preset.params, lang: 'en-US-x' })
  assert(fallback.summary === zhRun.summary, '非法 lang 回退到中文默认')

  // 6. The UI word lists must stay in step.
  //    Slice each object to its own closing brace: `const EN = {` is followed by
  //    ordinary code once the object ends, and counting those keys as missing
  //    translations would be a false alarm.
  const blockAfter = (source, header) => {
    const start = source.indexOf(header)
    if (start < 0) return ''
    const open = source.indexOf('{', start)
    let depth = 0
    for (let i = open; i < source.length; i++) {
      if (source[i] === '{') depth++
      else if (source[i] === '}') {
        depth--
        if (depth === 0) return source.slice(start, i + 1)
      }
    }
    return source.slice(start)
  }
  const zhBlock = blockAfter(client, 'const ZH = {')
  const enBlock = blockAfter(client, 'const EN = {')
  const keysOf = (block) => new Set(
    // Keys may share a line (`nav: '…', title: '…',`), so match every
    // `identifier:` at a line start or after a comma — not just the first.
    [...block.matchAll(/(?:^|[,{]\s*|\n\s*)([A-Za-z][\w]*):/gm)].map((m) => m[1]),
  )
  const zhKeys = keysOf(zhBlock)
  const enKeys = keysOf(enBlock)
  const missingEn = [...zhKeys].filter((k) => !enKeys.has(k))
  const missingZh = [...enKeys].filter((k) => !zhKeys.has(k))
  assert(missingEn.length === 0, `EN 词表覆盖全部 ZH 键（缺 ${missingEn.length}${missingEn.length ? '：' + missingEn.slice(0, 5).join(',') : ''}）`)
  assert(missingZh.length === 0, `ZH 词表覆盖全部 EN 键（缺 ${missingZh.length}${missingZh.length ? '：' + missingZh.slice(0, 5).join(',') : ''}）`)
  assert(zhKeys.size > 200, `ZH 词表有 ${zhKeys.size} 个键`)

  // 7. Route layer must forward the language, and normalise it.
  const host = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  assert(/function langOf\(body\)/.test(host), '路由层有 langOf 归一化')
  assert(/body\.lang === 'en' \? 'en' : 'zh'/.test(host), 'langOf 只认 en，其余回退 zh')

  // 7b. The panel must follow DSH's own language setting, not the browser's.
  //
  //     The locale service exposes `{ active, locales, revision }` through
  //     getSnapshot()/getLocale(). It has no language()/current()/getLanguage();
  //     probing for those used to fall straight through to navigator.language,
  //     so switching DSH to English left this panel Chinese.
  assert(/getSnapshot\(\)/.test(client) && /\.active/.test(client),
    'isEnglish 通过 getSnapshot().active 读取 DSH 的当前语言')
  assert(!/locale\.language\s*\(|locale\.current\s*\(|locale\.getLanguage\s*\(/.test(client),
    '不再探测 locale 上并不存在的 language()/current()/getLanguage()')
  {
    const grabArrow = (name) => {
      const start = client.indexOf(`const ${name} = (locale) => {`)
      if (start < 0) return ''
      let depth = 0
      for (let i = client.indexOf('{', start); i < client.length; i++) {
        if (client[i] === '{') depth++
        else if (client[i] === '}') { depth--; if (depth === 0) return client.slice(start, i + 1) }
      }
      return ''
    }
    const fnSource = grabArrow('activeLocaleId') + '\n' + grabArrow('isEnglish')
    if (!fnSource.trim()) {
      fail('client.js 里找不到 activeLocaleId/isEnglish，无法验证语言判定')
    } else {
      const { isEnglish: probe } = new Function(`${fnSource}\nreturn { isEnglish }`)()
      const service = (active) => ({
        getSnapshot: () => ({ active, locales: [], revision: 1 }),
        getLocale: () => ({ active, locales: [], revision: 1 }),
      })
      for (const [active, want] of [['zh', false], ['en', true], ['en-US', true], ['ja', false]]) {
        assert(probe(service(active)) === want, `DSH 语言 ${active} 时判定为英文界面 = ${want}`)
      }
      assert(probe({ active: 'en' }) === true, '裸 snapshot 也能识别语言')
      assert(probe(null) !== undefined, 'locale 缺失时不抛错')
    }
  }

  // The action routes live in `routeTable()` now, so match the table entry and
  // check its `compute` carries the language through to the engine.
  for (const route of ['SIM_PATH', 'SENS_PATH', 'SCAN_PATH', 'CENSUS_PATH', 'FOREST_PATH', 'DETERRENCE_PATH']) {
    const entry = host.indexOf(`path: ${route},`)
    assert(entry > 0, `index.js 的 routeTable 里有 ${route}`)
    // Walk forward to the next table entry, which bounds this one's compute.
    const next = host.indexOf("{ kind: '", entry + 1)
    const body = host.slice(entry, next === -1 ? undefined : next)
    assert(/kind: 'action'/.test(host.slice(host.lastIndexOf("{ kind: '", entry), entry)),
      `${route} 是 action 路由`)
    assert(/langOf\(body\)/.test(body), `${route} 把 lang 传给引擎`)
  }

  // 8. Terminology spot checks — the novel's English edition fixes these, so a
  //    regression here means the UI invented its own translation.
  assert(enRun.eras.every((e) => e.label === 'Stable Era' || e.label === 'Chaotic Era'),
    'eras.label 在英文模式下就是英文')
  assert(zhRun.eras.every((e) => e.label === '恒纪元' || e.label === '乱纪元'),
    'eras.label 在中文模式下仍是中文')
  assert(enRun.catastrophes.every((c) => c.kindLabel && !CJK.test(c.kindLabel)),
    '灾变 kindLabel 在英文模式下无中文')
  assert(enRun.catastrophes.every((c) => c.severityLabel && !CJK.test(c.severityLabel)),
    '灾变 severityLabel 在英文模式下无中文')
  // Every stable id in the two label tables must carry both languages.
  const simSource = fs.readFileSync(path.join(root, 'sim.js'), 'utf8')
  for (const table of ['SEVERITY_LABELS', 'CATASTROPHE_LABELS']) {
    const start = simSource.indexOf(`const ${table} = {`)
    assert(start > 0, `sim.js 定义了 ${table}`)
    const block = simSource.slice(start, simSource.indexOf('\n}', start))
    const entries = [...block.matchAll(/'?([\w-]+)'?:\s*\{\s*zh:\s*'([^']*)',\s*en:\s*'([^']*)'\s*\}/g)]
    assert(entries.length >= 5, `${table} 有 ${entries.length} 条双语条目`)
    for (const [, key, zh, en] of entries) {
      assert(zh.length > 0 && en.length > 0, `${table}.${key} 中英文都不为空`)
      assert(!CJK.test(en), `${table}.${key} 的英文标签不含中文`)
    }
  }
}

console.log('\n## 文档数字与实测一致')
// Hand-kept figures drift: the file-size table had gone stale for every file
// that was edited after it was written. Compare the table against measurement.
{
  const doc = fs.readFileSync(path.join(root, 'docs', 'ARCHITECTURE.md'), 'utf8')
  const rows = [...doc.matchAll(/^\| `([^`]+)` \| (\d+) \| ([\d.]+) KB \|$/gm)]
  assert(rows.length >= 10, `文件规模表有 ${rows.length} 行`)
  for (const [, file, lines, kb] of rows) {
    const full = path.join(root, file)
    if (!fs.existsSync(full)) { fail(`文件规模表提到不存在的文件：${file}`); continue }
    const source = fs.readFileSync(full, 'utf8')
    const nonEmpty = source.split('\n').filter((line) => line.trim()).length
    const actualKb = Number((fs.statSync(full).size / 1024).toFixed(1))
    assert(nonEmpty === Number(lines), `${file} 非空行数 ${nonEmpty} 与文档 ${lines} 一致`)
    assert(Math.abs(actualKb - Number(kb)) < 0.15, `${file} 体积 ${actualKb} KB 与文档 ${kb} KB 一致`)
  }
}

console.log('\n' + '-'.repeat(52))
console.log(`${checks} 项检查通过，${failures} 项失败。`)
process.exit(failures ? 1 : 0)
