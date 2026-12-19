# 游戏素材目录

这个目录回答一个具体问题：**给定一条素材的类别和内容键（`key`），它的图标路径、名称和说明是什么。** 查询函数负责把攻略内容里的规范引用（`kind:key`）或游戏内标识（`gameId`）解析成展示信息。

它由四部分组成：

- `../../data/game-assets/<kind>/<key>.json`：每条素材一个 JSON 文件，记录内容键、可选的游戏标识、显示名、图标、状态、图标状态与来源；类别为 `role`、`job`、`buff`、`action`、`entity`。
- `src/core.ts` 等实现的查询与迁移逻辑：`src/index.ts` 是 Node 维护/自检入口，读源码数据并导出查询函数；`src/public.ts` 是发布包的浏览器入口，使用构建期内联的数据与迁移清单，不依赖 `node:fs`、`node:path` 等 Node 内置模块。两个入口都导出同样的查询函数、`migrateRefs`、`migrateJson` 与引用解析函数。
- `src/audit.ts` 与 `scripts/`：字段自检、旧项目覆盖报告、预览页、新增素材骨架与 npm 包构建脚本。
- `../../releases/v<版本>/`：已发布版本的不可变目录快照与迁移清单；构建脚本用它们产出 `dist/registry.json` 与 `dist/migrations.json`，并在 `src/generated/` 生成内联数据（生成目录不入库）。

图标文件本身不在这个仓库里，而是放在图片站点上；每条记录只保存相对路径（例如 `buff/215520.webp`），由调用方用图片站点根地址拼成完整 URL。攻略专属的插图仍然随攻略打包，不进这个目录。

## 内容键与游戏标识

- **`key` 是检索与引用的骨架**：小写字母、数字与连字符，类别内唯一，同时是文件名；规范引用写作 `<kind>:<key>`，例如 `buff:215520`、`job:pld`、`role:tank-healer`。
- **`gameId` 是游戏内对象标识**（原 `id`）：只对能对应到游戏对象的素材存在，保持字符串与前导零；职业如 `gameId: "PLD"`，内容键仍是 `pld`。站点自建的职能分组、双图标组合没有游戏标识。同一 `gameId` 可以对应多条记录，所以按 `gameId` 反查返回数组。
- **`status`** 为 `active` 或 `retired`；单条查询仍能返回退役记录，列表函数只返回 `active`。
- **`iconStatus`** 为 `ok` 或 `placeholder`，占位图必须显式声明。
- **`source`** 为 `{ type, ref, patch? }`，`type` 取 `game-data`、`patch-note`、`manual` 或 `legacy`。
- 当前 `data/game-assets/` 收录 99 条素材。多数来自旧站点代码迁移，因此 `source.type` 标为 `legacy`；旧图标路径与完整 URL 记录在仓库根目录 `rules/legacy-icon-allowlist.json` 中（只减不增），新条目只允许相对路径 `<kind>/<key>.webp`。
- **图标路径发布后不可被复用**：同一条素材保持内容键不变时，图标文件还必须是同一路径。确需替换已发布条目的图标时，新图标路径要带内容哈希，写作 `<kind>/<key>@<八位十六进制哈希>.webp`（例如 `buff/215520@0123abcd.webp`）；`icons` 里同时保留旧路径（版本化路径排在第一位）以免旧引用，旧的已发布图标路径不能再给其他条目使用，图片站点上的旧图标文件也不能删除或覆盖。当前 99 条素材的路径以首个发布快照 `releases/v0.3.0/registry.json` 为基线固定；`check:releases` 会校验上述规则，尚未发布的新条目不受版本化要求限制。

## 安装与导入

发布包名为 `@mmw-devs/xivstrat-reference`，默认入口就是浏览器安全的公开入口（类型定义在 `dist/public.d.ts`）：

```bash
npm install @mmw-devs/xivstrat-reference
```

```ts
import {
  getBuff,
  getJob,
  getAssetByGameId,
  listAssets,
  resolveAssetUrl,
  migrateRefs,
  migrateJson,
} from '@mmw-devs/xivstrat-reference'
```

包导出的路径：

- `@mmw-devs/xivstrat-reference`：浏览器与通用默认入口，数据在构建期内联，不读文件系统。
- `@mmw-devs/xivstrat-reference/source`：Node 维护/自检入口，读仓库里的源数据文件。
- `@mmw-devs/xivstrat-reference/registry.json`：当前发布版本的完整素材目录快照（含全部记录）。
- `@mmw-devs/xivstrat-reference/migrations.json`：当前版本内嵌的历史迁移清单，字段为 `currentVersion` 与 `manifests`。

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

## 引用迁移

素材内容键变化时，旧引用（`kind:key`）不能静默失效。每个版本在 `releases/v<版本>/migration.json` 记录从上一版本到当前版本的迁移条目；条目说明如何处理旧引用，`autoRewritable` 为 `true` 且目标唯一的条目由迁移器自动改写，其余条目（拆分、退役、语义变化等）由人工补写说明，迁移器保持原引用并返回 `manual-required` 问题及可读原因，不静默删除引用。

```ts
import { migrateRefs, migrateJson } from '@mmw-devs/xivstrat-reference'

const result = migrateRefs(['buff:215520'], { fromVersion: '0.2.0' })
console.log(result.refs)   // 改写后的引用；无法自动处理的保持原样
console.log(result.changes) // 每一步改写：from、to、changeType、originalRef、finalRef
console.log(result.issues)  // code 为 manual-required / unknown-version / no-path / invalid-ref 等，带 message

const json = migrateJson({ buff: 'buff:215520' }, { fromVersion: '0.2.0' })
console.log(json.value)    // 只改写恰好是规范引用的字符串，其余字符串与不同类型字段不动
console.log(json.issues)   // 每个问题带 JSON 路径（如 $.steps[0].buff）
```

约定：

- `options.fromVersion` 是数据产出的版本号；不传 `toVersion` 时迁移到当前版本。`fromVersion` 等于 `toVersion` 时幂等返回原引用，不做改写。
- 迁移按版本链逐段进行，例如 `1.0.0 → 1.1.0 → 2.0.0`。经过的每一段都会记录到 `changes`，`originalRef` 保留最初引用，`finalRef` 是整条链的结果。
- `changeType` 取 `rename`、`replace`、`merge`、`split`、`retire`、`semantic-change`。`merge` 的多个旧引用可以自动指向同一个新引用，条目仍逐条报告；`split`、`retire` 以及需要人工确认的替换/改名保持原引用并报告人工处理。
- 未知的起始版本、没有迁移路径（如当前版本向旧版本回退）、格式不合法的引用都会返回可读的 `issues`，不会抛出异常；`createMigrator` 返回的 `validationIssues` 用于检查迁移清单结构与版本链（环、断链、重复来源版本）。
- `migrateJson` 不改变传入对象，返回新对象与路径明细；它只改写与已登记旧引用完全相等的字符串，嵌套数组和对象中的其他内容保持不变。

## 发布快照与检查

素材包每次发布对应一个不可变版本：

1. 更新 `data/game-assets/`（需要删除或改名旧引用时按上节补迁移说明），把 `packages/game-assets/package.json` 的版本号提升到新版本。
2. 在仓库根目录运行 `npm run release:prepare`：它对比上一版 `releases/` 快照，校验图标不可变与迁移条目覆盖，生成 `releases/v<新版本>/registry.json`、`migration.json` 并更新 `releases/index.json`。同类别同 `gameId` 唯一匹配的改名、`replacedBy` 替换、多引用合并会自动生成条目；拆分、退役和名称等语义变化需要人工在 `releases/manual/v<版本>.json` 里补写说明（结构为 `{"entries":[...]}`），再重新运行 `release:prepare` 生成迁移清单。
3. 运行 `npm run check:releases`（发布模式用 `npm run check:releases -- --release --tag v<版本>`）：校验文件哈希、版本链、迁移条目结构、图标路径不可变规则、已发布版本对应 Git 标签后文件未被改动，以及包版本与最新快照、当前数据一致。
4. 合入并打与包版本一致的 `v<版本>` 标签后，`.github/workflows/release.yml` 会拒绝覆盖已发布的 npm 版本，运行 `npm publish --workspace packages/game-assets --access public --provenance`，再创建带 `registry.json`、`migration.json`、`encyclopedia.json`、`release-manifest.json` 的 GitHub 发布。

npm 发布使用 npm Trusted Publishing（OIDC），流水线已声明 `id-token: write` 权限；首次发布前需要在 npmjs 的 `@mmw-devs/xivstrat-reference` 包设置中配置 GitHub Actions 可信发布者（仓库 `mmw-devs/xivstrat-reference`，工作流 `release.yml`），不需要长期 `NPM_TOKEN`。发布后的 npm 版本不可修改，修正内容只能提升版本号重新发布。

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
npm run test:game-assets       # 构建发布包 + 自检 + 单元测试（含浏览器入口与迁移测试）
npm run assets:new -- --help   # 查看新增素材参数（实际运行时传 --kind 等参数）
```

`assets:check` 会检查：

- 内容键格式、重复或为空，`gameId` 是否为非空字符串；
- 名称、说明、图标、状态、图标状态、来源与退役说明；
- 新图标是否符合 `<kind>/<key>.webp` 或带内容哈希的 `<kind>/<key>@<八位十六进制哈希>.webp`，或是否在只减不增的遗留允许名单中；
- 与旧项目源码对比五类标识覆盖（旧项目源码不存在时自动跳过；只报告，不阻断）。

错误会以非零退出码结束；提醒不会让检查失败。`--online`（`npm run check:icons`）会请求每个唯一图片地址，需要联网，不属于必过项。

`scripts/build-preview.ts` 生成的 `catalog.html` 按类别展示全部条目的图标、内容键、游戏标识、名称和说明，支持按名称、内容键、说明搜索。`catalog.html` 不入库；`--check` 在文件缺失或与重新生成结果不一致时以非零退出码结束。

新增素材的骨架由 `npm run assets:new -- --kind=<类别> --key=<内容键> [--game-id=<游戏标识>] --source-ref=<依据>` 生成，详见 `docs/reference-workflow.md`。
