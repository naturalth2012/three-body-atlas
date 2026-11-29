# 三体模拟器增强计划

延续前两轮的格式：每项走「需求分析 → 详细方案 → 审核方案 → 实施记录 → 结果审核」。

本轮聚焦模拟器本身。上一轮的结论是：**物理核心扎实，缺的是「把机制讲成故事」**。
所以 P1/P2 优先于 3D 化。

---

# 第一项（P0）：`simulate` 支持 preset 字符串

## 1.1 需求分析

**实测缺陷**（`sim.js:432`）：

```js
const source = config && Array.isArray(config.bodies) ? config : clone(SIM_PRESETS[0])
```

只认 `config.bodies`，**完全不看 `config.preset`**。实测：

```
simulate({preset:"pythagorean"}) → 实际跑的是 trisolaris
simulate(完整preset对象)          → 实际跑的是 pythagorean
```

传 `{ preset: 'pythagorean' }` 会**静默**跑三体世界，不报错、不警告。

**为什么现在没暴露**：所有现有调用方都传完整 preset 对象
（`index.js:660` 用 `Object.assign({}, preset, {lang})` 把 preset 展开）。
所以功能正常，但这是一个 API 陷阱。

**谁会踩到**：
- 新写的测试或探针（我这轮就踩了）
- 任何从 `preset.id` 出发的自然写法
- agent 工具调用时只给 id 的场景

**目标**：`simulate({ preset: 'id' })` 等价于 `simulate(SIM_PRESETS.find(p => p.id === 'id'))`。

**边界**：
- 不改变现有调用约定（传完整对象仍最高优先）
- 未知 id 必须**明确报错**，不能静默回退——静默回退正是这个 bug 的本质
- 不引入新依赖

## 1.2 详细执行方案

### 1.2.1 解析顺序

```js
const source =
  (config && Array.isArray(config.bodies)) ? config          // 1. 显式 bodies 最高
  : (config && typeof config.preset === 'string') ? findPreset(config.preset)  // 2. preset id
  : clone(SIM_PRESETS[0])                                     // 3. 默认
```

### 1.2.2 未知 id 的处理

**方案 A**：抛异常。
**方案 B**：返回 `{ ok: false, error: '...' }`。

`simulate` 现有返回值有 `ok` 字段，且路由层会把结果直接 JSON 化。
抛异常会让整条路由 500，而返回错误对象能让面板显示提示。

**选 B**，与现有 `ok` 字段一致。

### 1.2.3 参数合并

preset 字符串解析出的对象也要能接受 `params` 覆盖：

```js
simulate({ preset: 'trisolaris', params: { steps: 40000 } })
```

这要求合并时 `config.params` 优先于 `preset.params`。

### 1.2.4 验证方式

1. 单测：`{preset:'pythagorean'}` 与完整对象结果逐位相同
2. 单测：`{preset:'不存在的id'}` 返回 `ok:false`
3. 单测：`{preset:'trisolaris', params:{steps:10000}}` 步数生效
4. 单测：传完整对象仍最高优先（不被 preset 覆盖）
5. 单测：`{}` / `null` / 无参数仍跑默认预置
6. 自检：加 6 项断言

## 1.3 审核方案

**问题一：这会不会破坏现有调用？**
现有全部传完整对象。

**修正**：解析顺序把 `bodies` 放第一，完整对象永远最高优先。加回归断言。

**问题二：静默回退是不是有意设计？**
注释里没说明。但 `simulate()` 无参数时回退到第一个预置是合理的默认值；
**给了 id 却回退**则不是。两者要分开。

**修正**：无参数 → 默认预置（保留）；有 preset 但找不到 → 报错。

**问题三：会不会有调用方依赖静默回退？**
需核实。用 grep 确认没有 `{preset: ...}` 形式的调用。

**审核结论**：方案可行。关键约束是**未知 id 必须报错**、**完整对象仍最高优先**。

## 1.4 实施记录

**实施前核实了方案 1.3 的关键假设**：grep 确认没有任何调用方使用
`simulate({preset: '...'})` 形式，所以改动不会破坏现有行为。
`ok: false` 的返回约定也已存在（`sim.js:472`），直接复用。

**改动**：

```js
if (config && Array.isArray(config.bodies)) source = config        // 完整对象最高
else if (typeof config.preset === 'string') {                      // 其次是 id
  const found = SIM_PRESETS.find(p => p.id === config.preset)
  if (!found) return { ok: false, error: '...' }                   // 找不到就报错
  source = found
} else source = clone(SIM_PRESETS[0])                              // 默认
```

**一个容易漏的点**：`params` 合并。原本只有 `source.params`，
现在 `config.params` 要能覆盖它，否则 `{preset:'x', params:{steps:10000}}` 不生效。

## 1.5 结果审核

| 验收项 | 结果 |
|---|---|
| preset 字符串等价完整对象 | ✅ 五个预置逐个比对 bodies 逐位相同 |
| 未知 id 报错 | ✅ 列出可用预置 |
| params 覆盖生效 | ✅ 10000 步 vs 30000 步，t 从 16 到 48 |
| 完整对象最高优先 | ✅ 同时给两者时跑 bodies |
| 无参数仍跑默认 | ✅ undefined / null / {} 三种 |
| 自检 | ✅ 1240 项通过（新增 19） |

**这个 bug 的教训**：静默回退比报错危险得多。`simulate({preset:'pythagorean'})`
返回的是一个**看起来完全正常的结果**——有帧、有纪元、有文明代际，
只是它讲的是另一个系统的故事。我这轮做分析时就先被它骗了，
以为五个预置跑出相同 metrics 是物理问题。
