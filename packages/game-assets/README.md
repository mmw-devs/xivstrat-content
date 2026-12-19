# 游戏素材目录

这个目录回答一个具体问题：**给定一条素材的类别和内容键（`key`），它的图标路径、名称和说明是什么。** 查询函数负责把攻略内容里的规范引用（`kind:key`）或游戏内标识（`gameId`）解析成展示信息。

它由三部分组成：

- `../../data/game-assets/<kind>/<key>.json`：每条素材一个 JSON 文件，记录内容键、可选的游戏标识、显示名、图标、状态、图标状态与来源；类别为 `role`、`job`、`buff`、`action`、`entity`。
- `src/index.ts` 导出的查询函数：按类别和内容键或游戏标识查表，返回统一结构的素材信息，并附带把相对路径拼成图片地址的工具函数。
- `src/audit.ts` 与 `scripts/`：字段自检、旧项目覆盖报告、预览页与新增素材骨架脚本。

图标文件本身不在这个仓库里，而是放在图片站点上；每条记录只保存相对路径（例如 `buff/215520.webp`），由调用方用图片站点根地址拼成完整 URL。攻略专属的插图仍然随攻略打包，不进这个目录。

## 内容键与游戏标识

- **`key` 是检索与引用的骨架**：小写字母、数字与连字符，类别内唯一，同时是文件名；规范引用写作 `<kind>:<key>`，例如 `buff:215520`、`job:pld`、`role:tank-healer`。
- **`gameId` 是游戏内对象标识**（原 `id`）：只对能对应到游戏对象的素材存在，保持字符串与前导零；职业如 `gameId: "PLD"`，内容键仍是 `pld`。站点自建的职能分组、双图标组合没有游戏标识。同一 `gameId` 可以对应多条记录，所以按 `gameId` 反查返回数组。
- **`status`** 为 `active` 或 `retired`；单条查询仍能返回退役记录，列表函数只返回 `active`。
- **`iconStatus`** 为 `ok` 或 `placeholder`，占位图必须显式声明。
- **`source`** 为 `{ type, ref, patch? }`，`type` 取 `game-data`、`patch-note`、`manual` 或 `legacy`。
- 当前 `data/game-assets/` 收录 99 条素材。多数来自旧站点代码迁移，因此 `source.type` 标为 `legacy`；旧图标路径与完整 URL 记录在仓库根目录 `rules/legacy-icon-allowlist.json` 中（只减不增），新条目只允许相对路径 `<kind>/<key>.webp`。

## 用法

```ts
import { getBuff, getJob, getAssetByGameId, listAssets, resolveAssetUrl } from '@mmw-devs/xivstrat-reference'

const buff = getBuff(215520)
if (buff) {
  console.log(buff.name) // 伤害降低
  console.log(buff.key) // '215520'
  const iconUrl = resolveAssetUrl(buff.icon, 'https://cos.xivstrat.cn')
  // https://cos.xivstrat.cn/buff/215520.webp
}

const paladins = getAssetByGameId('job', 'PLD') // 返回数组
const pld = getJob('pld') // 按内容键查询
```

查询函数：

```ts
getAsset(kind, key) // kind 为 'role' | 'job' | 'buff' | 'action' | 'entity'
getRole(key)
getJob(key)
getBuff(key)
getAction(key)
getEntity(key)
getAssetByGameId(kind, gameId)
listAssets(kind) // 只返回 active 记录
listAllAssets() // 只返回 active 记录
getAssetByIdentifier('buff:215520') // 按 kind:key 解析
formatAssetRef('buff', 215520) // 'buff:215520'
parseAssetRef('buff:215520') // { kind: 'buff', key: '215520' }
isAssetKind(value)
resolveAssetUrl(src, baseUrl)
```

统一约定：

- 查询不到、未知类别、空内容键时，`getAsset` / `getAssetByIdentifier` 等单项查询返回 `undefined`，不会凭空生成对象；`listAssets` / `listAllAssets` 对未知类别返回空数组。
- 内容键查询可以是数字或字符串，数字会转成字符串再查。带前导零的键（如敌人 `061712`）请传字符串。
- `getAssetByGameId` 对不存在的类别、空标识返回空数组；`gameId` 按字符串精确匹配，不自动纠正大小写。
- `formatAssetRef` 只接受 `role | job | buff | action | entity`，空内容键或未知类别抛出 `TypeError`；`parseAssetRef` 对格式错误、未知类别、空内容键返回 `undefined`。

返回的素材信息统一为：

```ts
interface Asset {
  kind: 'role' | 'job' | 'buff' | 'action' | 'entity'
  key: string
  gameId?: string
  name: string
  icon: string // 第一张图标，等于 icons[0]
  icons: readonly string[] // 组合角色有两个图标，其余为一个
  description?: string
  nameVariant?: string
  notes?: string
  status: 'active' | 'retired'
  iconStatus: 'ok' | 'placeholder'
  source: { type: 'game-data' | 'patch-note' | 'manual' | 'legacy'; ref: string; patch?: string }
  replacedBy?: string
}
```

## 约定与缺口

- 图标路径相对于图片站点根地址；以 `https://` 开头的完整地址会原样返回。它们只以迁移遗留形式存在于允许名单中。
- 一个组件按层数或等级切换图标的（伤害提高、持续伤害、荆棘生死战），每个游戏状态各记一条，调用方直接按内容键查询。
- 状态 `214152`（毒属性耐性降低）的图标是旧项目留下的占位图，`iconStatus` 明确为 `placeholder`，`notes` 保留原说明。
- 旧项目只在极限技组件里给技能配了图标和标识；其余技能只有文本名，没有游戏标识对应关系，因此技能表只有一条。
- 敌人记录名称为空；角色选择器里的 `boss`、`enemy-level1` 也保持空名称。名称为空的素材不自动生成百科基础词条。

## 检查与浏览

在仓库根目录运行：

```bash
npm run assets:check           # 数据字段自检与旧项目覆盖报告
npm run preview:assets         # 生成 catalog.html
npm run test:game-assets       # 自检 + 单元测试
npm run assets:new -- --help   # 查看新增素材参数（实际运行时传 --kind 等参数）
```

`assets:check` 会检查：

- 内容键格式、重复或为空，`gameId` 是否为非空字符串；
- 名称、说明、图标、状态、图标状态、来源与退役说明；
- 新图标是否符合 `<kind>/<key>.webp`，或是否在只减不增的遗留允许名单中；
- 与旧项目源码对比五类标识覆盖（旧项目源码不存在时自动跳过；只报告，不阻断）。

错误会以非零退出码结束；提醒不会让检查失败。`--online`（`npm run check:icons`）会请求每个唯一图片地址，需要联网，不属于必过项。

`scripts/build-preview.ts` 生成的 `catalog.html` 按类别展示全部条目的图标、内容键、游戏标识、名称和说明，支持按名称、内容键、说明搜索。`catalog.html` 不入库；`--check` 在文件缺失或与重新生成结果不一致时以非零退出码结束。

新增素材的骨架由 `npm run assets:new -- --kind=<类别> --key=<内容键> [--game-id=<游戏标识>] --source-ref=<依据>` 生成，详见 `docs/reference-workflow.md`。
