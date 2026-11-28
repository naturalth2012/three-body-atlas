# 三体插件 · 第二轮增强计划

延续 `docs/ENHANCEMENT-PLAN.md` 的格式：每项走「需求分析 → 详细方案 → 审核方案 →
实施记录 → 结果审核」。

本轮的重点不是加功能，而是**接线与闭环**：上一轮结束时 23 个标签页、11 个工具、
25 条路由的覆盖面已经很宽，但存在「东西都在却找不到」的问题。

---

# 第一项：全局搜索界面

## 1.1 需求分析

**实测现状**：

- `engine.searchAll(q)` 健全，返回 `{ groups, total }`，`groups[].items` 带完整卡片
- 单次查询「罗辑」返回 **41 条**，覆盖 7 类（人物/地点/技术/术语/事件/主题/作品）
- 路由 `GET /plugins/three-body-atlas/search-all?q=` 已存在（`index.js:965`）
- **但客户端只调 `/bundle` 一条路由**，面板里没有任何搜索框

**问题**：23 个标签页里找一个人，只能逐个标签翻。这是当前最刺眼的缺口——
搜索引擎写好了、路由挂好了、索引建好了，就是没有输入框。

**为什么不是「再加一个标签页」**：第 24 个标签会让过载更严重。搜索应该是
**全局入口**，不占标签位。

**目标**：在面板顶部提供一个常驻搜索框，输入即搜，结果按类型分组，
点击直接打开对应档案。

**边界**：
- 复用 `/search-all` 路由，不在前端重写搜索逻辑（避免两套实现漂移）
- 不引入新依赖（无 fuzzy 库、无虚拟滚动库）
- 剧透层级要生效：结果受当前 tier 约束
- 空查询不发请求（避免打开面板就 41 条噪音）

## 1.2 详细执行方案

### 1.2.1 数据流

```
用户输入 → debounce 220ms → GET /search-all?q=<词>&maxTier=<层级>
        → { groups, total } → 按 kind 分组渲染 → 点击 → setDrawer({kind,id})
```

**关键**：走路由而非前端 `searchAll`，理由是后端已有 tier 过滤能力，
前端重算会变成第二份实现。

### 1.2.2 组件设计

```
SearchBar（常驻，在标签栏上方）
├── input（placeholder 随语言）
├── 结果面板（有输入时展开，覆盖在内容上方）
│   ├── 每类一个分组标题（人物 8 / 术语 10 …）
│   ├── 每项一行：名称 + 一句话摘要（截断）
│   └── 底部：共 N 条
└── Esc / 点击遮罩 → 关闭
```

**不新建标签页**，作为顶层浮层。

### 1.2.3 状态

```js
const [query, setQuery] = React.useState('')
const [results, setResults] = React.useState(null)
const [searching, setSearching] = React.useState(false)
```

- `query` 变化 → debounce → 请求
- 请求竞态：用递增序号丢弃过期响应（重要，否则快速输入会看到旧结果覆盖新的）
- 清空 `query` → 清空 `results`，不发请求

### 1.2.4 键盘与可达性

- `/` 或 `Ctrl+K` 聚焦搜索框（常见约定）
- `Esc` 关闭
- `↑`/`↓` 在结果间移动，`Enter` 打开
- 结果容器 `role="listbox"`，每项 `role="option"`

### 1.2.5 i18n

新增键（中英各一）：`searchPlaceholder`、`searchHint`、`searchEmpty`、
`searchNoResult`、`searchResults`、`searchClear`。

### 1.2.6 验证方式

1. 自检：`SearchBar` 组件存在且被渲染
2. 自检：请求带 `maxTier` 参数
3. 自检：debounce 存在（不是每次按键都发）
4. 自检：竞态保护（序号比对）
5. 自检：空查询不发请求
6. 自检：6 个 i18n 键中英成对
7. 单测：`flattenResults(groups)` 纯函数——把分组摊平成可键盘导航的一维列表
8. 人工：真实面板输入「罗辑」「黑暗森林」看分组与点击

## 1.3 审核方案

**问题一：走路由还是前端算？**
前端已有完整 `data`，本地算更快且无网络往返。

**但**：`searchAll` 在后端，前端重写就是第二份实现，会漂移（上一轮
`WORK_TIER` 镜像漂移已经吃过一次亏）。

**修正**：走路由。为了抵消延迟，加 debounce + 竞态保护。如果实测慢到影响体验，
再考虑把 `searchAll` 的结果索引下发给前端——但那是后续优化，不是第一版。

**问题二：搜索框放哪？**
放标签栏里会被 23 个标签淹没。

**修正**：独立一行，在标签栏**上方**，常驻可见。

**问题三：剧透层级怎么传？**
`/search-all` 目前只接 `q`，不接 `maxTier`。

**修正**：需要在路由侧加 `maxTier` 参数支持（`searchAll(q, { maxTier })`）。
先确认 `searchAll` 是否已支持——如果不支持，这是本项的必要改动。

**问题四：结果太多怎么办？**
「罗辑」41 条，全渲染会很长。

**修正**：每类默认显示 5 条 + 「展开该类」按钮。不加虚拟滚动（过度工程）。

**问题五：会不会和「随手问」标签重复？**
「随手问」是自然语言问答，搜索是关键词定位。

**修正**：不重复，但要在 UI 上区分——搜索框 placeholder 写「搜索人物、术语、事件…」，
「随手问」保持问答语义。

**审核结论**：方案可行。关键约束是**走路由不重写**、**必须传 maxTier**、
**竞态保护不能省**。

## 1.4 实施记录
**方案审核时的一个前提被实测推翻**：`engine.searchAll(query)` **只接一个参数**，
完全不处理 `maxTier`（`engine.js:138`）。`/search-all` 路由会**无视剧透层级**，
把第三部的人物返回给层级 1 的读者。

这是必须先补的地基——否则搜索框会成为新的剧透泄漏点，与上一轮闪卡
「只过滤答案不过滤干扰项」是同一类错误。

**实施过程中又踩到第二个坑**：第一版我用 `tierOf(kind, hit.record || payload)`，
但 `INDEX` 行**没有 `record` 字段**；退到 `payload` 时——只有 `character` 卡片带
`firstWork`，其余六类卡片只有 `{id,name,nameEn,kind,type,summary}`，算不出 tier。
改为新增 `rawRecord(kind, id)`，从 `*_BY_ID` 取原始记录。
`THEME_BY_ID` 不存在，主题用数组 `find` 兜底（8 条，扫描成本可忽略）。

**改动清单**：

| 文件 | 改动 |
|---|---|
| `engine.js` | `searchAll(query, { maxTier })` 加层级过滤 + `rawRecord()` + 补 `EVENT_BY_ID` 导入 |
| `index.js` | `/search-all` 路由透传 `maxTier` |
| `client.js` | `SearchBar` 组件（标题下、标签栏上）+ `flattenResults()` + 8 个 i18n 键 + CSS |
| `selfcheck.mjs` | 24 项断言 |

**几个实现决定**：

- **走路由不重写**：前端有完整 `data`，本地算更快。但 `searchAll` 在后端，
  前端重写就是第二份实现——上一轮 `WORK_TIER` 镜像漂移已经吃过一次亏。
- **不新建标签页**：已有 23 个，第 24 个只会加剧过载。搜索是入口不是地方。
- **竞态保护用单调序号**：快速输入会有多个请求在飞，最慢的不能覆盖最新的。
- **debounce 220ms**：够跳过多数中间键击，又不至于明显卡顿。

## 1.5 结果审核

| 验收项 | 结果 |
|---|---|
| `searchAll` 支持 maxTier | ✅ 层级 1 搜「程心」0 条，层级 3 搜 43 条 |
| 不传 maxTier 等同全开 | ✅ 41 = 41，没被当成层级 0 |
| 路由透传 maxTier | ✅ 断言 + 端到端验证 |
| 面板走路由不重写 | ✅ 断言无 `function searchAll` |
| debounce | ✅ 220ms |
| 竞态保护 | ✅ 序号比对 |
| 空查询不发请求 | ✅ |
| 键盘可达 | ✅ / 与 Ctrl+K、Esc、上下键、Enter |
| listbox/option 语义 | ✅ |
| `flattenResults` 纯函数 | ✅ 4 项单测 |
| 双语键 | ✅ 6 键中英成对 |
| 自检 | ✅ 1012 项通过（新增 24） |
| 25 条路由 | ✅ 全部正常 |
| **真实面板输入与点击** | ⏳ 待用户确认 |

**未验证项**：搜索面板在真实 WebView 里的位置、滚动、点击跳转。
脚本能测数据流和断言，测不了浮层有没有被其他元素遮住。

---

# 第二项：闪卡答错跳回条目

## 2.1 需求分析

**实测现状**：

- `buildCards` 生成的每张卡已带 `ref: record.id`（`client.js:1151`）
- 注释写明用途：「The atlas entry this card came from, so a wrong answer can be opened」
- **但 `QuizTab` 的签名是 `({ data, t, tier })`，没有 `onOpen`**
- 抽屉 `setDrawer({ kind, id })` 支持 character / place / tech / glossary

**问题**：答错之后，读者知道自己错了、也知道正确答案是什么，但**回不到那个条目**。
卡片里的 `ref` 字段是个死字段——埋了但没有消费者。

这让闪卡停留在「测验」，没形成「测 → 错 → 学 → 再测」的闭环。

**目标**：答错时提供一个「查看条目」入口，点击打开对应档案抽屉。

**边界**：
- 只改 `QuizTab` 与它的挂载点，不动 `buildCards`
- 不自动跳转（自动弹抽屉会打断答题节奏），必须是读者主动点
- 答对时不显示该入口（答对了不需要补课）

## 2.2 详细执行方案

### 2.2.1 数据流

```
卡片 card.ref（id）+ card.kind（'character'|'glossary'|'tech'）
  → 答错时渲染「查看条目」按钮
  → onClick → onOpen(card.kind, card.ref)
  → setDrawer({ kind, id })
```

**关键**：`card.kind` 是闪卡自己的类型名，与抽屉的 kind 一致
（character / glossary / tech 三种都在抽屉支持范围内）。

### 2.2.2 组件改动

```js
const QuizTab = ({ data, t, tier, onOpen }) => { ... }
```

答错区域增加一个按钮：

```js
!correct && onOpen ? h('button', {
  className: 'tba-chip',
  onClick: () => onOpen(card.kind, card.ref),
}, t('quizOpenEntry')) : null
```

### 2.2.3 挂载点

`tab === 'quiz' && h(QuizTab, { data, t, tier, onOpen: open })`

### 2.2.4 i18n

新增 `quizOpenEntry`（中：「查看这个条目」/ 英：「Open this entry」）。

### 2.2.5 验证方式

1. 自检：`QuizTab` 接受 `onOpen`
2. 自检：答错分支渲染 `onOpen(card.kind, card.ref)`
3. 自检：答对分支不渲染该按钮
4. 自检：挂载点传入 `onOpen: open`
5. 单测：每张卡的 `ref` 都能在对应数据里找到（无悬空 ref）
6. 单测：`card.kind` 在抽屉支持的 kind 集合内
7. 人工：答错一题，点按钮，看是否打开正确条目

## 2.3 审核方案

**问题一：会不会打断答题节奏？**
如果答错就自动弹抽屉，读者会被打断。

**修正**：只提供按钮，不自动打开。方案已写明。

**问题二：`card.ref` 会不会指向不存在的条目？**
`ref` 来自 `record.id`，理论上一定存在。但 `buildCards` 的池子可能被层级过滤，
需要确认 `ref` 指向的记录本身还在数据里。

**修正**：加断言「每张卡的 ref 都能在对应数据表里查到」。

**问题三：`card.kind` 与抽屉 kind 是否一致？**
闪卡 kind 是 `'character'|'glossary'|'tech'`，抽屉支持这四种（还有 place）。

**修正**：加断言 `card.kind` 必须在抽屉支持集合内。如果将来闪卡加了新类型
（比如 event），断言会立刻失败——这是好事。

**问题四：答对时要不要也给入口？**
答对说明记住了，不需要补课。但有人可能想深读。

**修正**：只答错时给。保持克制，避免界面上到处是按钮。

**审核结论**：方案可行，改动很小。关键是**不自动跳转**、**断言 ref 无悬空**。

## 2.4 实施记录

**实施前的核实**（方案 2.3 问题二、三）：119 张卡的 `ref` **零悬空**，
三种类型（character / glossary / tech）**全部在抽屉支持范围内**。
假设成立，方案可直接执行。

**改动只有四处**：

| 位置 | 改动 |
|---|---|
| `QuizTab` 签名 | 加 `onOpen` |
| 答错区域 | 加「↗ 查看这个条目」按钮 |
| 挂载点 | `h(QuizTab, { data, t, tier, onOpen: open })` |
| i18n | `quizOpenEntry` 中英各一 |

**两个克制的地方**：

- **不自动跳转**。答错就弹抽屉会打断连续答题，读者刚看完答案就被拉走。
  保持为按钮，读者自己决定要不要深读。
- **答对时不显示**。答对说明记住了，不需要补课；界面上到处是按钮反而吵。

## 2.5 结果审核

| 验收项 | 结果 |
|---|---|
| `QuizTab` 接受 onOpen | ✅ |
| 答错渲染跳转按钮 | ✅ |
| 答对不渲染 | ✅ 断言 `!correct && onOpen` |
| 挂载点传 onOpen | ✅ |
| 每张卡 ref 可解析 | ✅ 0/119 悬空 |
| 卡片类型都能被抽屉打开 | ✅ character/glossary/tech |
| 双语键 | ✅ |
| 自检 | ✅ 1020 项通过（新增 8） |
| **真实面板答错后点击** | ⏳ 待用户确认 |

**这个改动很小，但补上的是闭环的最后一段**：之前答错只知道自己错了，
现在能顺着 `ref` 回到原条目读完再回来。`ref` 字段从「埋了没用」变成「有消费者」。