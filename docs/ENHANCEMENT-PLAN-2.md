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

---

# 第三项：名称类英译（路线 / 主题 / 游戏关 / 差异标题）

## 3.1 需求分析

**实测缺口**（用正确字段名扫全部维度）：

| 数据 | 字段 | 覆盖 |
|---|---|---|
| 引文 | `textEn` | 5/30 |
| 路线 | `name` 无英文 | **0/5** |
| 主题 | `title` 无英文 | **0/8** |
| 游戏关 | `title` 无英文 | **0/9** |
| 差异 | `topic` 无英文 | **0/16** |

上一轮补了纪元 10 与事件 56，修好的是**导航和列表**。但内容层的名称仍是整片中文：
英文读者点进「主题」标签，看到 8 个中文标题；点进「游戏」，9 个中文关卡名。

**目标**：补这四类的英文名，共 **38 条**。

**边界**：
- 只补名称，**不译正文**（`blurb`/`summary`/`discussion`/`desc`/`book`/`screen`/`impact`）
- 专名用英译本定译（面壁计划 → Wallfacer Project、黑暗森林 → Dark Forest）
- 引文 `textEn` 只有 5/30——**本项不做**，理由见 3.3

## 3.2 详细执行方案

### 3.2.1 字段命名

现有约定是 `nameEn`（人物/技术/地点/纪元）、`titleEn`（作品/事件）、`termEn`（术语）。
按同样逻辑：

| 数据 | 中文字段 | 新增英文字段 |
|---|---|---|
| PATHS | `name` | `nameEn` |
| THEMES | `title` | `titleEn` |
| GAME_LEVELS | `title` | `titleEn` |
| DIFFERENCES | `topic` | `topicEn` |

### 3.2.2 译名

**路线（5）**

| id | 中文 | 英文 |
|---|---|---|
| newbie | 第一次进入三体 | First Contact |
| hardcore | 宇宙社会学硬核线 | Cosmic Sociology, Hard Mode |
| characters | 人物命运线 | Character Fates |
| adaptation | 改编对照线 | Book vs Screen |
| philosophy | 哲学向 | Philosophy Track |

**主题（8）**

| id | 中文 | 英文 |
|---|---|---|
| survival-vs-morality | 生存与道德 | Survival and Morality |
| wallfacer-deception | 面壁计划与欺骗 | The Wallfacer Project and Deception |
| dark-forest-chain | 黑暗森林与猜疑链 | Dark Forest and the Chain of Suspicion |
| love-and-duty | 爱与责任 | Love and Duty |
| science-and-hubris | 科学与傲慢 | Science and Hubris |
| time-and-death | 时间与死亡 | Time and Death |
| individual-and-civilization | 个体与文明 | The Individual and Civilization |
| cosmic-scale | 宇宙的尺度 | The Scale of the Cosmos |

**游戏关（9）** —— 保留人名专名，直译场景：

| id | 中文 | 英文 |
|---|---|---|
| game-01 | 周文王与纣王 | King Wen and King Zhou |
| game-02 | 墨子与文明的轮回 | Mozi and the Cycle of Civilization |
| game-03 | 哥白尼与不可解的三体问题 | Copernicus and the Unsolvable Three-Body Problem |
| game-04 | 牛顿与莱布尼茨 | Newton and Leibniz |
| game-05 | 冯·诺依曼与秦始皇的人列计算机 | von Neumann and Qin Shi Huang's Human Computer |
| game-06 | 爱因斯坦与单摆 | Einstein and the Pendulum |
| game-07 | 三日连珠 | Triple Conjunction |
| game-08 | 大撕裂 | The Great Rip |
| game-09 | 舰队启航与最后的对话 | The Fleet Departs, and the Last Conversation |

**差异（16）** —— 前 4 条是腾讯，9 条 Netflix，3 条动画：

| id | 英文 |
|---|---|
| tencent-ye-wenjie | Ye Wenjie's Red Coast Years |
| tencent-shi-qiang | Shi Qiang's Screen Time |
| tencent-mu-xing | Mu Xing and Other Series Originals |
| tencent-guzheng | Staging Operation Guzheng |
| netflix-five | The Oxford Five Replace Wang Miao |
| netflix-auggie | Auggie and the Nanofibres |
| netflix-jin-cheng | Jin Cheng: Wang Miao and Cheng Xin Combined |
| netflix-game | Adapting the Three-Body Game |
| netflix-sophon | The Look of Sophon |
| netflix-wallfacer | Where the Wallfacer Plot Sits |
| netflix-will | Will Downing's Thread |
| netflix-ye-wenjie | Ye Wenjie and the Cultural Revolution |
| animation-style | The Style Choices of My Three Body |
| animation-compact | The Animated Compressed Cut |
| animation-voice | Voice Acting and Dialogue |
| netflix-trisolaris | Depicting the Trisolaran World |

### 3.2.3 界面接线

**方案审核时发现三处前提错误，实施前已修正**：

1. **路线数据来自 `data.guides` 而非 `data.paths`**。客户端 `data.paths` 零使用；
   `guides` 是 `engine.pathGuide()` 从 `PATHS` 派生的。
2. **`pathGuide` 显式列字段**（`id/icon/name/blurb/steps`），新增的 `nameEn`
   **不会自动透传**，必须同步改 `engine.js`。
3. **`p.name` 的 6 处里只有 1 处是路线**，其余是地点（2 处）、模拟预设（2 处）、
   主题人物（1 处）。按 `p.name` 盲改会误伤。

正确的改动点：

| 位置 | 改动 |
|---|---|
| `engine.pathGuide` | 透传 `nameEn: path.nameEn` |
| `GuideTab` 路线标题 | `g.name` → `labelOf(g,'name','nameEn')` |
| 主题标签页标题 | `th.title` → `labelOf(th,'title','titleEn')` |
| 游戏标签页关卡标题 | `g.title` → `labelOf(g,'title','titleEn')` |
| `DiffTab` 主题 | `d.topic` → `labelOf(d,'topic','topicEn')`，**两处**（列表 + 并排） |

另外 `OverviewTab` 里也有一处主题列表（`th.title`），需一并处理。

### 3.2.4 验证方式

1. 自检：四类数据每条都有非 CJK 的英文名
2. 自检：四个渲染点都走 `labelOf`
3. 自检：无残留的裸字段（`p.name` / `th.title` / `g.title` / `d.topic`）
4. 自检：中文名未被改动（回归）
5. 自检：`labelOf` 对四类都能正确切换

## 3.3 审核方案

**问题一：引文 textEn 只有 5/30，为什么不一起做？**
引文是**原著原文**。翻译它们是「把刘慈欣的句子译成英文」——但英译本已有官方译文
（Ken Liu / Joel Martinsen），自行翻译会与官方译本冲突，而且我无法核实官方措辞。

**修正**：引文英译**不做**，并在文档里写明原因。现有 5 条大概是本来就有的官方译文。
这是与「专名照抄英译本」一致的克制。

**问题二：38 条译名会不会译错？**
专名（Wallfacer、Dark Forest、Operation Guzheng、Sophon、Trisolaran）有定译必须照抄。
其余是描述性短语，直译风险低。

**修正**：专名严格照抄；文档注明「非官方译本」。

**问题三：`labelOf` 够用吗？**
它是 `(record, zhField, enField)` 通用函数，四类都能用。

**修正**：直接用，不新增辅助函数。如果发现某类需要特殊处理，再单独加。

**问题四：会不会破坏中文界面？**
`labelOf` 在中文时返回原字段。

**修正**：加中文回归断言。

**审核结论**：方案可行。关键约束是**专名照抄**、**不做引文翻译**、
**四个渲染点全覆盖**（DiffTab 有两处）。

## 3.4 实施记录

**方案的三处前提错误，全部在实施前核实出来**（见 3.2.3 的修正说明）。
这是本轮第二次靠「先查再改」避免了错误改动——上一次是 `WORK_TIER` 镜像。

**38 条译名用脚本批量插入**。理由与上一轮补事件英文名相同：38 处手工编辑
就是 38 次漏逗号的机会，而插入点是机械的。脚本幂等，已有字段则跳过。

**改动清单**：

| 文件 | 改动 |
|---|---|
| `data/plot.js` | PATHS 加 `nameEn`(5)、THEMES 加 `titleEn`(8)、GAME_LEVELS 加 `titleEn`(9)、DIFFERENCES 加 `topicEn`(16) |
| `engine.js` | `pathGuide` 显式透传 `nameEn` |
| `client.js` | 5 处渲染点改走 `labelOf`（GuideTab、主题两处、GameTab、DiffTab 两处） |
| `selfcheck.mjs` | 22 项断言 |

**一处刻意的克制：引文英译不做。**

`QUOTES` 的 `textEn` 只有 5/30。但这些是**刘慈欣的原句**，英译本已有官方译文
（Ken Liu / Joel Martinsen）。自行翻译会与官方译本冲突，而我无法核实官方措辞——
上一轮三位配角的事实问题已经证明了「无法核实就不该编」。

所以引文英译保持 5/30，并在自检里写成一条**断言**：

```js
assert(quoteEn < D.QUOTES.length, `引文英译仍不完整（${quoteEn}/${D.QUOTES.length}），这是有意的`)
```

这样将来若有人误以为这是遗漏而补上机翻，断言会提醒他这是决定而非缺口。

## 3.5 结果审核

| 验收项 | 结果 |
|---|---|
| 路线 5/5 有英文名 | ✅ |
| 主题 8/8 | ✅ |
| 游戏关 9/9 | ✅ |
| 差异 16/16 | ✅ |
| 专名照抄英译本 | ✅ Cosmic Sociology / Dark Forest / Wallfacer / Operation Guzheng |
| `pathGuide` 透传 nameEn | ✅ 断言覆盖 |
| 四个渲染点走 labelOf | ✅ 5 处（DiffTab 有两处） |
| 无残留裸字段 | ✅ 断言 3 条 |
| 中文名未被改动 | ✅ |
| 引文英译保持不做 | ✅ 写成断言记录决定 |
| 自检 | ✅ 1040 项通过（新增 22） |
| **真实面板切英文看四处** | ⏳ 待用户确认 |

**累计英文覆盖（本轮结束后）**：

| 维度 | 覆盖 |
|---|---|
| 人物 / 技术 / 地点 / 术语 / 阵营 / 作品 | ✅ 全 |
| 纪元 / 事件 | ✅ 上一轮补全 |
| **路线 / 主题 / 游戏关 / 差异** | ✅ **本项补全** |
| 引文 | ⚠️ 5/30（有意，官方译本已有） |
| 所有正文（details/desc/blurb…） | ❌ 未做（明确的设计边界） |

---

# 第四项：标签页分组

## 4.1 需求分析

**实测现状**：标签页是 **17 个**（此前说 23 是误把模拟器 5 个子页算进主标签）：

```
overview  guide  plot  characters  journey  graph  concept  timeline
game  quiz  sim  tech  places  lore  themes  diff  ask
```

**问题**：17 个平铺标签在窄屏下会折成三行以上，且**没有语义分组**——
「人物」和「改编对照」并排，「模拟」和「主题」并排，找东西全靠逐个读。

CSS 只有 `flex-wrap` 硬扛，没有信息架构。

**目标**：把 17 个标签按使用意图分组，让「我想干什么」先于「它叫什么」。

**边界**：
- 不改标签本身（id、文案、内容都不动）
- 不删任何标签
- 保持现有 `go(id)` 跳转与 `tba-active` 状态逻辑
- 分组必须是**纯展示层**，不引入新状态机

## 4.2 详细执行方案

### 4.2.1 分组设计

按「读者此刻的意图」而非「数据类别」：

| 组 | 标签 | 意图 |
|---|---|---|
| **探索** | overview, characters, graph, concept, places | 这是谁、在哪、和谁有关 |
| **阅读** | guide, plot, timeline, tech, lore, themes | 顺着读、查设定 |
| **比对** | diff, game | 原著 vs 改编、游戏关卡 |
| **实践** | sim, quiz, ask | 动手算、自测、提问 |

17 = 5 + 6 + 2 + 3 + 1（overview 可留在探索）。

**取舍说明**：`game`（三体游戏关卡）放「比对」而不是「阅读」，因为它的实际用途
是理解「游戏里的隐喻如何对应现实」，与改编对照同属「两种呈现的差异」。

### 4.2.2 呈现方式

**不引入折叠面板**（那会多一次点击才能看到标签）。改为：

```
[探索] 概览 人物 图谱 概念 地点
[阅读] 入门 剧情 时间线 技术 设定 主题
[比对] 改编 游戏
[实践] 模拟 闪卡 提问
```

每组一行，组名是浅色小字标签，不参与点击。

**窄屏**（<720px）：组名改为上方一行，标签仍可折行。

### 4.2.3 实现

把 `tabs` 数组改成按组嵌套，渲染时两层 map：

```js
const TAB_GROUPS = [
  { id: 'explore', labelKey: 'tabGroupExplore', tabs: [...] },
  ...
]
```

**关键**：`go(id)` 与 `tba-active` 逻辑不变，只是渲染结构变了。

### 4.2.4 i18n

新增 4 个组名键：`tabGroupExplore` / `tabGroupRead` / `tabGroupCompare` / `tabGroupPractice`。

### 4.2.5 验证方式

1. 自检：4 个分组键中英成对
2. 自检：所有 17 个标签 id 都出现在某个分组里（无遗漏、无重复）
3. 自检：分组渲染用两层 map
4. 自检：`go(id)` 与 `tba-active` 未被改动
5. 自检：组名不参与点击（不是 button）
6. 人工：窄屏下看是否仍可用

## 4.3 审核方案

**问题一：分组会不会增加点击次数？**
如果做成折叠面板，会。

**修正**：不折叠。所有标签始终可见，组名只是视觉分隔。**零额外点击**。

**问题二：分组本身是否主观？**
「game 放比对还是阅读」可以争。

**修正**：在文档里写明取舍理由，允许将来调整。分组是展示层，改起来是改一个数组。

**问题三：会不会破坏现有跳转？**
`go(id)` 从 `OverviewTab` 等处被调用（点击卡片跳标签）。

**修正**：`go` 与 `activeTab` 状态完全不动，只改渲染。加回归断言。

**问题四：17 个标签是不是该删几个？**
`concept`（概念图）与 `graph`（关系图）功能相近；`lore`（设定）与 `tech`（技术）有重叠。

**修正**：**本项不删**。删除是破坏性改动，需要确认哪些真没人用。
分组已经能缓解，删除留给有使用数据之后。**这写在文档里，作为有意的克制。**

**审核结论**：方案可行。关键是**零额外点击**、**不改状态逻辑**、**不删标签**。

## 4.4 实施记录

**一处数字修正**：我此前说「23 个标签页」是错的——把模拟器的 5 个子页
也算进了主标签。实际主标签是 **17 个**。已在本节改正。

**实施中发现的第二个疏漏**：我第一版分组只写了 16 个标签，漏了 `journey`
（人物旅程）。用脚本枚举全部 id 后才发现。这说明**手工列清单会漏**，
分组这种「必须全覆盖」的改动必须用脚本核对。

**改动清单**：

| 文件 | 改动 |
|---|---|
| `client.js` | `tabs` 数组 → `TAB_GROUPS` 四组嵌套；渲染改两层 map；8 个 i18n 键；CSS |
| `selfcheck.mjs` | 22 项断言 |

**一个自检自身的错误**：我写的断言是 `/aria-selected: tab === id/`，
但实际代码是 `'aria-selected': tab === id`（带引号的键名，因为含连字符）。
**断言错了，不是代码错了**——这类误报会浪费排查时间，值得记下。

## 4.5 结果审核

| 验收项 | 结果 |
|---|---|
| 17 个标签全在分组内 | ✅ 脚本枚举核对，零遗漏零重复 |
| 四组各有 labelKey | ✅ |
| 组名是 span 非 button | ✅ 两条断言 |
| 零额外点击 | ✅ 不折叠，全部可见 |
| `go(id)` 未改 | ✅ |
| `tba-active` 逻辑未改 | ✅ |
| 标签语义保留 | ✅ role/aria-selected |
| 窄屏适配 | ✅ 媒体查询改为组名独占一行 |
| 自检 | ✅ 1072 项通过（新增 22） |
| **真实面板窄屏观感** | ⏳ 待用户确认 |

**有意的克制：不删标签。**

`concept`（概念图）与 `graph`（关系图）功能相近，`lore`（设定）与 `tech`（技术）
有重叠。但删除是破坏性改动，需要先知道哪些真没人用。分组已经缓解了导航问题，
**删除留到有使用数据之后**。这是决定，不是遗忘。

---

# 第五项：URL 状态编码

## 5.1 需求分析

**实测现状**：

- 服务端**零文件写入**，所有用户状态在 `localStorage`
- 三个持久化键：`tba:tier`、`tba:done`、`tba:progress`
- 顶层状态：`tab` / `drawer` / `tier` / `progress` / `manual`

**问题**：这些状态**只在这台机器这个浏览器里**。想告诉别人「你看叶文洁那个条目」
只能描述路径，对方得自己翻。

**目标**：把「当前在哪」编进 URL hash，一条链接能定位到某个标签或某个条目。

**边界**：
- **不引入服务端**。hash 是纯客户端，刷新即恢复
- **不编码个人数据**：`done`（读完哪些步骤）、`progress`（阅读进度）
  是私人的，不写进链接。只编码「看什么」
- **不破坏现有 localStorage 行为**：hash 优先于 pref，但 pref 仍生效

## 5.2 详细执行方案

### 5.2.1 编码格式

用 hash 而非 query（query 会触发服务端路由，hash 不会）：

```
#tab=characters
#tab=characters&open=character:ye-wenjie
#tab=timeline&tier=2
```

**只编码三个维度**：

| 键 | 含义 | 示例 |
|---|---|---|
| `tab` | 当前标签 | `characters` |
| `open` | 抽屉（`kind:id`） | `character:ye-wenjie` |
| `tier` | 剧透层级（仅在手动指定时） | `2` |

### 5.2.2 纯函数

```js
encodeState({ tab, drawer, tier, manual }) -> '#tab=...&open=...'
parseState(hash) -> { tab, drawer, tier }   // 非法值丢弃
```

`parseState` 必须**对垃圾输入安全**：`#`、`#foo=bar`、`#open=garbage`、
`#tier=99`、`#tier=abc` 都不能让面板崩。

### 5.2.3 同步策略

| 事件 | 行为 |
|---|---|
| 挂载 | 读 hash → 应用（优先于 pref） |
| 切标签 / 开抽屉 / 改层级 | `history.replaceState` 写 hash |
| `hashchange`（浏览器前进后退） | 读 hash → 应用 |

**用 `replaceState` 而非 `pushState`**：标签切换不该产生几十条历史记录，
否则后退键会变成「退回上一个标签」。

**但抽屉打开应该 push**：读者点进叶文洁再返回，期望回到列表。

**修正**：标签切换用 `replaceState`，抽屉开关用 `pushState`。

### 5.2.4 边界情况

| 情况 | 处理 |
|---|---|
| hash 里的 tab 不存在 | 忽略，保持当前标签 |
| hash 里的 drawer id 不存在 | 忽略，不打开抽屉 |
| hash 的 tier 超出 0–3 | 夹到合法范围 |
| 无 hash | 走原有 pref 逻辑 |
| 非法 `open` 格式（无冒号） | 忽略 |

### 5.2.5 验证方式

1. 自检：`encodeState` / `parseState` 存在且导出
2. 单测：往返一致（encode → parse → 相等）
3. 单测：垃圾输入全部安全
4. 单测：tier 越界被夹紧
5. 单测：不存在 tab 被丢弃
6. 自检：`replaceState` 与 `pushState` 分别用在正确场景
7. 自检：`hashchange` 监听存在且清理
8. 自检：不编码 `done` / `progress`

## 5.3 审核方案

**问题一：会不会和 DSH 的路由冲突？**
面板是插件渲染的 React 树，不是独立页面。hash 是浏览器级状态。

**修正**：需确认 DSH Web GUI 是否自己用 hash 做路由。如果冲突，改用
`?` query 或前缀命名空间（`#tba=`）。**实施前必须核实。**

**问题二：`replaceState` vs `pushState`**
方案里已区分：标签 replace，抽屉 push。

**修正**：这个区分是对的，但要注意 `replaceState` 会让「刷新后恢复」和
「后退」语义不同。写清楚即可。

**问题三：tier 编码会不会泄露剧透选择？**
`tier=1` 说明这人只读到第一部。不算敏感，但会让接收方默认用同一层级。

**修正**：只在 `manual` 为真时编码 tier。跟随进度时不写——否则链接会
把发送者的进度强加给接收者。

**问题四：这是不是过度工程？**
没有服务端、没有分享按钮，只是一个 hash 编解码。约 60 行。

**修正**：值得。这是「带得走」的最小可行实现，且完全无后端依赖。

**核实结果（实施前完成）**：

- 我们自己的代码**完全没用** `location.hash` / `hashchange` / `history.*`
- DSH GUI 首页 HTML 无 hash 路由迹象
- `app.asar` 里 `hashchange` 出现 16 次，但**全部来自打包的第三方库**：
  Puppeteer 的 `_blockHashChange`、DevTools 的事件断点表、caniuse 兼容数据
- `HashRouter` / `createHashRouter` **0 次**

**结论：DSH 不占用 hash 路由，方案可行。**

**审核结论**：方案可行。hash 不冲突，只需注意用命名空间前缀
（`#tab=` 而非裸 `#/`）以免将来冲突。

## 5.4 实施记录

**核实 DSH 是否占用 hash（方案 5.3 问题一，实施前完成）**：

- 我们自己的代码完全没用 `location.hash` / `hashchange` / `history.*`
- DSH GUI 首页 HTML 无 hash 路由迹象
- `app.asar` 里 `hashchange` 出现 16 次，但**全部来自打包的第三方库**
  （Puppeteer 的 `_blockHashChange`、DevTools 事件断点表、caniuse 数据）
- `HashRouter` / `createHashRouter` **0 次**

结论：不冲突。但仍用 `#tab=` 命名空间前缀，而非裸 `#/`。

**改动清单**：

| 位置 | 改动 |
|---|---|
| `encodeState` / `parseState` | 两个纯函数 |
| `TAB_IDS` | 提到模块级，供挂载时校验 hash |
| `tab` / `drawer` 初始值 | 改为 hash 优先于 pref |
| 同步 effect | 写 hash（标签 replace、抽屉 push） |
| `hashchange` effect | 浏览器前进后退 |
| `__test__` | 导出两个纯函数 |
| `selfcheck.mjs` | 39 项断言 |

**三个设计决定**：

1. **不编码个人数据**。`done`（读完哪些步骤）、`progress`（阅读进度）不进链接。
   这是读者的私人记录，写进链接等于把发送者的进度强加给接收者。
2. **层级只在手动指定时编码**。跟随进度时不写——否则对方打开链接就被
   按发送者的进度遮蔽内容。
3. **标签用 `replaceState`，抽屉用 `pushState`**。切标签不该产生几十条历史
   （后退键会变成「退回上一个标签」），但退出一个条目正是后退该做的事。

## 5.5 结果审核

| 验收项 | 结果 |
|---|---|
| 两个纯函数存在 | ✅ |
| 往返一致 | ✅ 标签 / 抽屉 / 层级 |
| 不编码 done / progress | ✅ 断言 |
| 跟随进度时不编码层级 | ✅ 断言 |
| 垃圾输入不崩 | ✅ 15 种非法输入逐个验证 |
| 未知标签被丢弃 | ✅ |
| 层级越界夹紧 | ✅ 99→3、-5→0、1.6→2 |
| 抽屉缺一半被丢弃 | ✅ 3 种 |
| 空状态编码为空串 | ✅ |
| replace / push 分别用对 | ✅ |
| hashchange 监听并清理 | ✅ |
| hash 优先于 pref | ✅ |
| `TAB_IDS` 与 `TAB_GROUPS` 一致 | ✅ 双向断言 |
| 自检 | ✅ 1111 项通过（新增 39） |
| **真实浏览器粘贴链接** | ⏳ 待用户确认 |

**一个诚实说明**：`pushState` / `replaceState` 在 DSH WebView 里是否被允许，
脚本测不了。代码里包了 `try/catch`，失败时静默降级——链接分享会失效，
但面板不会崩。

---

# 第六项：路由与前端去重 —— 方案审核未通过，改为核实

## 6.1 原假设

我在上一轮的前瞻分析里写了：「24 条路由里 23 条闲置……面板侧的图谱、概念链、
关系路径都是前端自己重算的——两套实现并存，会漂移。」

**这条判断是错的。本项按「方案审核」的结论终止，改为核实记录。**

## 6.2 核实过程

**核实一：客户端是否真的重算了图算法？**

逐个搜索 engine 的图函数在客户端的引用：

| 函数 | 客户端引用 |
|---|---|
| `buildGraph` | 0 |
| `neighbors` | 0 |
| `relationPath` | 1（**仅在注释里**，说明 hop 形状） |
| `characterJourney` | 0 |
| `pathGuide` | 0 |
| `conceptGraph` | 0 |
| `tierOf` | 0 |

**结论：客户端没有重算任何图算法。**

**核实二：那 23 条路由真的闲置吗？**

不是。它们服务 **agent 工具**（11 个）。面板与 agent 是两种不同的消费模式：

| 消费方 | 模式 | 请求 |
|---|---|---|
| 面板 | 一次性拿全库 | `/bundle`（103 KB） |
| agent | 按需精确查询 | 24 条细粒度路由 |

面板加载 103 KB 全库后，切标签、开抽屉、跑图谱都是**本地**操作——
零网络往返。这对交互体验是正确选择。改成按需请求 23 次反而更慢。

**核实三：有没有真正重复实现的逻辑？**

- `searchAll`：客户端**没有**（第一项已改为走路由）
- `buildCards`：**只在客户端**，服务端无对应实现
- `flattenResults` / `encodeState` / `parseState`：只在客户端
- 图算法：只在服务端

**结论：不存在重复实现。**

**核实四：唯一真正的漂移风险是什么？**

不是代码重复，而是**数据形状的镜像**。已经出现过两次：

1. `WORK_TIER`：客户端镜像 4 部，服务端 8 部（上一轮已修，并加了双向断言）
2. `GLOSSARY_TIER`：客户端镜像缺 10 个键（上一轮已修，同样加了双向断言）

这类「常量在两边各写一份」才是真风险，且**已经处理**。

## 6.3 结论

**本项取消。** 理由：原假设经核实不成立，不存在需要去重的两套实现。

**这不等于什么都没做**——核实本身有产出：

1. 纠正了一条写进文档的错误判断（「23 条路由闲置」）
2. 确认了面板「全库一次加载」是**有意的设计**，不是疏忽
3. 定位了真正的漂移风险是「常量镜像」而非「算法重复」，且已有断言防护

**如果硬做**，我会为了兑现计划而给面板加按需路由请求，
把 103 KB 的一次加载拆成 23 次往返——**让产品变差**。
计划应当服务于产品，不是反过来。

## 6.4 遗留的真实改进点

有一个**真实但很小**的问题值得记下：

`/bundle` 把 103 KB 全量下发，其中 `events`(18.5 KB) + `characters`(18.4 KB)
占 36%。读者只读第一部时，第三部的事件与人物仍被下发（虽然界面遮蔽）。

**但**：gzip 后大概 20–30 KB，对本地 WebView 请求可忽略；
而按层级拆分 bundle 会增加缓存失效的复杂度。**不值得做。**

这条写在这里，是为了说明「我看到了，但判断不值得」——而不是没看见。

---

# 第七项：内容深度

## 7.1 需求分析

**实测现状**：

| 维度 | 长度 |
|---|---|
| 人物 `details` | 59 条，最短 147 / 中位 166 / 最长 224 字 |
| 分布 | **58 条集中在 100–199 字**，仅 1 条超过 200 |

这是一个「索引很全、正文很薄」的知识库：59 位人物、257 条关系、56 个事件、
37 条术语——覆盖面完整，但每人只有一段 166 字的简介。读完仍不知道
罗辑说话什么风格、叶文洁在红岸那几年具体怎么过的。

**为什么不能靠加字解决**：

- 原著正文受版权保护。当前 `PROVENANCE.md` 明确声明「引文均为短句，
  不构成文本数据集」，30 条引文全部 ≤30 字。这是**有意的法律边界**。
- 扩写人物传记必须基于原著细节，而我**无法核实**——上一轮三位配角的
  事实问题（`web_search` 余额不足、`three_body_search` 循环验证）
  已经证明了「无法核实就不该编」。

**目标**：在不引用原文、不编造细节的前提下，提升「可读性」而非「字数」。

**边界**（这次必须写死）：
- **不写新的原著事实**。任何无法从现有数据推出的人物细节都不写
- **不引用原文**。引文保持现有 30 条短句
- 只做**结构性增强**：让已有的 166 字更容易读、更容易跳转

## 7.2 详细执行方案

### 7.2.1 方向：把「一段文字」拆成「可扫读的块」

现在的 `details` 是一整段。166 字一段在小屏上是一堵墙。

**改为按语义分块**，但不新增内容——只把现有文字按标点/语义切成 2–3 段，
并在块之间插入已有的结构化字段（`fate`、`tags`、`works`）。

**示例（叶文洁，不改一个字）**：

现在：
> 红岸基地的天体物理学家，人类第一次向宇宙发出呼喊的人，也是地球三体组织的精神统帅。……

改后：
```
[身份] 红岸基地的天体物理学家
[关键] 人类第一次向宇宙发出呼喊的人，也是地球三体组织的精神统帅
[结局] 在狱中把黑暗森林的钥匙交给罗辑，随后死去
```

**注意**：`fate` 字段本来就存在且独立。这一步只是把**已有的字段**
在版面上重新组织，零新增内容。

### 7.2.2 方向：为每个人物补「关联跳转」

现有 `relations`（257 条）与 `works`（每人参演哪几部）已经在数据里，
但详情页没有把「这个人最重要的 3 个关系」提到显眼位置。

**改动**：详情页顶部加一行「关键关系」，取度数最高的 3 条。
**零新增内容**，只是把已有数据前置。

### 7.2.3 明确不做的

| 不做 | 理由 |
|---|---|
| 扩写人物传记 | 需要原著细节，无法核实 |
| 增加引文 | 版权边界，现有 30 条已是上限 |
| 写「二次叙述」分析短文 | 需要文学判断力与原著把握，我无法保证准确 |
| 加时间线细节 | 事件已有 56 条，够用 |

### 7.2.4 验证方式

1. 自检：`details` 文字**未被改动**（逐条比对长度）
2. 自检：详情页有分块渲染
3. 自检：详情页有关键关系前置
4. 自检：新增内容为零（字数不增）
5. 人工：看叶文洁、罗辑、程心的详情页

## 7.3 审核方案

**问题一：这是不是「假做事」？**
只重排版面、不增内容，看起来像没干活。

**但**：在「不能编造、不能引用」的约束下，**排版就是能做的全部**。
把 166 字一堵墙拆成可扫读的块，是真实的阅读体验改进。
硬凑字数会引入错误——上一轮已经吃过这个亏。

**修正**：接受这个边界，并在文档里写清楚「这是约束下的最优，不是偷懒」。

**问题二：关键关系前置会不会破坏现有布局？**
详情页已有关系区。

**修正**：不是新增区块，是把「度数最高的 3 条」在顶部做一行摘要，
点击仍跳转到完整关系区。**不重复渲染**。

**问题三：值不值得做？**
这一项收益最小、风险最高（内容准确性）。

**修正**：正因为风险高，才只做**零新增内容**的部分。如果连排版都不做，
这一项就该直接取消。**做排版，明确不做扩写。**

**审核结论**：方案可行但**收益有限**。核心约束是**字数不增**——
自检会断言 `details` 总字数不变，防止我中途「顺手」加内容。

## 7.4 实施记录

**先记基线**：`details` 总字数 **9897**，写进断言。这样如果我中途「顺手」
加了内容，自检会立刻失败。这是防止自己越界，不是防止别人。

**实施中踩到的坑**：`topRelations` 第一版过滤 `r.name`，但**原始数据的关系
不带 `name`**——只有 `to`。名字是 `engine.characterDetail()` 在出口处解析的。
我的断言取了 `CHARACTERS[i].relations`（原始数据），于是全部被过滤掉。
**断言错了，不是代码错了**——和第四项那次是同一类误报。

**改动清单**：

| 位置 | 改动 |
|---|---|
| `splitProse` | 按句拆段纯函数（无损） |
| `topRelations` | 取已有关系的前 3 条 |
| 详情页 | `details` 改多段渲染；加「关键关系」区块 |
| i18n | `keyRelations` 中英各一 |
| `selfcheck.mjs` | 16 项断言 |

**无损校验**：59 位人物的 `details` 拆段后重新拼接，**逐条与原文完全一致**。
叶文洁的 166 字拆成 3 段，各自可扫读。

## 7.5 结果审核

| 验收项 | 结果 |
|---|---|
| 拆段无损 | ✅ 59/59 重新拼接与原文一致 |
| 长条目确实被拆 | ✅ 全部 >140 字的条目拆成多段 |
| **总字数未增** | ✅ 9897（断言锁定） |
| 关键关系取 3 条 | ✅ |
| 关键关系来自已有数据 | ✅ 不是新数据 |
| 详情页按段渲染 | ✅ |
| 无残留整段渲染 | ✅ |
| 双语键 | ✅ |
| 自检 | ✅ 1126 项通过（新增 16） |
| **真实面板读详情页** | ⏳ 待用户确认 |

**这一项的诚实评估**：它是八项里**收益最小**的一项。

我没有扩写人物传记，因为那需要原著细节而我无法核实；没有增加引文，
因为版权边界；没有写分析短文，因为需要文学判断力。在「不能编造、不能引用」
的双重约束下，**重排版面就是能做的全部**。

如果读者期待的是「读完更了解罗辑」，这一项没有满足那个期待。
它只让同样 166 字更容易读。**这是约束下的最优，不是完成度不够。**

---

# 第八项：移动端与无障碍

## 8.1 需求分析

**实测现状**：

| 指标 | 数量 |
|---|---|
| `aria-*` 属性 | 14 |
| `role` 属性 | 8 |
| 键盘事件 | 8 |
| `@media` 查询 | 3 |

**已有的**：
- 抽屉打开时会把焦点移入（`ref` + `focus()`）
- 搜索框有 `aria-label`、结果列表有 `listbox`/`option`
- 标签页有 `role="tab"` + `aria-selected`
- 一个 720px 媒体查询（并排对照 + 标签分组 + 搜索提示）

**实施前核实，修正了两处判断**：

- 抽屉**已经有** `role="dialog"`、`aria-modal="true"`、`aria-label`、初始聚焦
  （`client.js:1851-1858`）。方案原先把这些列为缺失，是错的。
- 图谱节点**确实没有** `tabIndex` 与键盘处理，只有 `onPointerDown`
  （`client.js:2219`）。这条成立。

**真正缺的**：

1. **抽屉没有焦点陷阱**。打开后按 Tab 会跑到背后的页面上。
2. **抽屉不能 Esc 关闭**。鼠标用户点关闭按钮，键盘用户没出路。
3. **焦点不归还**。关掉抽屉后焦点丢失，回不到原来点击的按钮。
4. **图谱节点无法用键盘选中**。

## 8.2 详细执行方案

### 8.2.1 抽屉的可达性（主要工作）

| 改进 | 做法 |
|---|---|
| `role="dialog"` + `aria-modal="true"` | 加到抽屉容器 |
| `aria-label` | 用条目名 |
| Esc 关闭 | 抽屉上监听 keydown |
| 焦点陷阱 | Tab 循环在抽屉内 |
| 焦点归还 | 关闭时 focus 回触发元素 |

**焦点陷阱的最小实现**（不引库）：

```js
const onKeyDown = (e) => {
  if (e.key === 'Escape') { close(); return }
  if (e.key !== 'Tab') return
  const nodes = container.querySelectorAll(FOCUSABLE)
  if (!nodes.length) return
  const first = nodes[0], last = nodes[nodes.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
}
```

`FOCUSABLE` = `'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'`

### 8.2.2 图谱键盘可达

先查图谱现在是否可用键盘操作。如果只用 `onPointerDown`，键盘用户无法选节点。

**最小改动**：节点加 `tabIndex={0}` + `role="button"` + `onKeyDown` 响应 Enter/Space。

### 8.2.3 移动端

现有 3 个媒体查询已覆盖主要布局。补：

- 抽屉在窄屏下全屏（`width:100%`）
- 触摸目标最小 44px（检查现有 chip 是否达标）

### 8.2.4 明确不做的

| 不做 | 理由 |
|---|---|
| 完整 ARIA 标注全套 | 23 个标签页每个都标 `aria-controls` 是过度工程 |
| 屏幕阅读器逐项测试 | 我没有屏幕阅读器，无法验证 |
| 焦点可见样式重做 | 现有浏览器默认轮廓保留即可 |
| 引入无障碍测试库 | 增加依赖，收益不确定 |

### 8.2.5 验证方式

1. 自检：抽屉有 `role="dialog"` 与 `aria-modal`
2. 自检：抽屉监听 Esc
3. 自检：焦点陷阱函数存在且可测
4. 单测：`nextFocusIndex(current, total, shift)` 纯函数
5. 自检：关闭时归还焦点
6. 自检：图谱节点有 tabIndex 与键盘处理
7. 人工：Tab 走一遍抽屉、Esc 关闭、看焦点回到哪

## 8.3 审核方案

**问题一：焦点陷阱会不会困住用户？**
如果实现错误（比如没有可聚焦元素），Tab 会被吞掉。

**修正**：无可聚焦元素时**不拦截**，让 Tab 正常走。这是关键的安全阀。

**问题二：这个改动有没有风险？**
抽屉是核心交互。改坏了所有条目都打不开。

**修正**：改动限定在事件处理，不动渲染结构。加断言保护 `setDrawer(null)` 路径。

**问题三：没有屏幕阅读器，怎么验证？**
无法真正验证。

**修正**：只做**可静态检查**的部分（属性、事件、纯函数）。
在文档里明说「没有用屏幕阅读器实测」。**不假装验证过。**

**问题四：值不值得？**
DSH 是桌面应用，移动端用户可能为零。

**修正**：抽屉的 Esc 与焦点归还是**桌面键盘用户**的刚需，不是移动端需求。
这一项的价值在键盘，不在窄屏。

**审核结论**：方案可行。关键是**焦点陷阱要有安全阀**、**不动渲染结构**、
**不声称验证了无法验证的东西**。

## 8.4 实施记录

**实施前核实，修正了方案的一处误判**：抽屉**已经有** `role="dialog"`、
`aria-modal="true"`、`aria-label`、初始聚焦（`client.js:1851-1858`）。
我把这些列为缺失是错的。真正缺的只有 Esc、焦点陷阱、焦点归还、图谱键盘。

**改动清单**：

| 位置 | 改动 |
|---|---|
| `FOCUSABLE` | 可聚焦元素选择器（排除 `tabindex="-1"`） |
| `nextFocusIndex` | 纯函数，决定 Tab 是否绕回 |
| 抽屉 `onKeyDown` | Esc 关闭 + 焦点陷阱 |
| 抽屉 `ref` | 记录 `__returnTo`（打开前的焦点） |
| `onClose` | 关闭后把焦点交还 |
| 图谱节点 | `tabIndex` / `role` / `aria-label` / Enter / Space |
| `selfcheck.mjs` | 21 项断言 |

**焦点陷阱的安全阀**：`nextFocusIndex` 在三种情况下返回 `-1`（不拦截）——
总数非法、当前索引不在范围内、没有可聚焦元素。**没有可聚焦元素时 Tab 必须
正常走**，否则读者被困在抽屉里出不来。

**图谱的键位**：Enter 选中、Space 打开，与鼠标的单击 / 双击对应。

## 8.5 结果审核

| 验收项 | 结果 |
|---|---|
| `nextFocusIndex` 8 种边界 | ✅ 含无元素、非法总数、容器聚焦 |
| 抽屉 Esc 关闭 | ✅ |
| 焦点陷阱 | ✅ |
| 焦点归还 | ✅ 记录 `__returnTo` |
| `FOCUSABLE` 排除 `tabindex=-1` | ✅ 否则容器自己进循环 |
| 图谱可聚焦 | ✅ `tabIndex` + `role=button` |
| 图谱 Enter / Space | ✅ |
| 媒体查询 ≥3 | ✅ |
| aria 属性未减少 | ✅ ≥14 |
| 自检 | ✅ 1148 项通过（新增 21） |
| **真实键盘操作** | ⏳ 待用户确认 |
| **屏幕阅读器** | ❌ **未测** |

**必须明说的一件事**：我没有屏幕阅读器，**无法验证朗读效果**。

上面所有断言检查的都是「属性写了没有、纯函数对不对」，不是
「读屏软件能不能正确播报」。这两件事不一样。把 `role="dialog"` 写上去
不等于读屏就顺畅——真实的可达性需要 NVDA / VoiceOver 实测。

这一项做的是**可静态验证的部分**，不是完整的无障碍改造。