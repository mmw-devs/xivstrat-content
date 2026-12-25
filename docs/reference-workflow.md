# 资料提交与整理规范

这份规范管理 XivStrat 资料仓库（`xivstrat-reference`）里的两类源资料：**游戏素材目录**（数据在 `data/game-assets/`，工具在 `packages/game-assets/`，记录游戏对象和站点图片素材的名称、图标、说明与来源）和**百科词条**（人工词条在 `data/encyclopedia/`，工具在 `packages/encyclopedia/`，把素材目录编译成百科基础词条并保存人工撰写的补充与独立概念）。

一次改动从贡献者开分支开始，经提交请求（Pull Request）和自动化校验（`verify`），由评审人确认后合入 `main`。发布时，本仓库把素材目录以 npm 包 `@mmw-devs/xivstrat-reference` 发布，把百科源编译成 `encyclopedia.json`，并生成素材目录快照、当前版本迁移清单和版本清单 `release-manifest.json`；**攻略站**（`xivstrat-site`）按固定版本消费百科发布产物，只保留页面、站点目录和攻略正文。下面说的「素材」「词条」「发布产物」「迁移清单」都指这几样东西：迁移清单是 `releases/v<版本>/migration.json`，记录上一版到当前版之间素材引用（`类别:内容键`）如何改写或需要人工处理。

## 1. 资料放在哪里

| 想改的东西 | 位置 | 说明 |
| --- | --- | --- |
| 一条素材记录 | `data/game-assets/<类别>/<内容键>.json` | 每条素材一个 JSON 文件；类别为 `role`、`job`、`buff`、`action`、`entity`、`indicator` |
| 素材查询、自检与图标规则 | `packages/game-assets/src/`、`packages/game-assets/scripts/` | 新增素材用 `npm run assets:new -- ...` 生成骨架，再补内容 |
| 旧图标路径、外链的只减不增名单 | `rules/legacy-icon-allowlist.json` | 只能删除或随记录一起迁移，不能为新条目添加 |
| 人工补充素材词条 | `data/encyclopedia/overrides/<素材类别>/<内容键>.json` | 补充素材生成的基础词条；用本地编辑器修改 |
| 独立概念词条 | `data/encyclopedia/entries/<命名空间>/<标识>.json` | 例如 `data/encyclopedia/entries/concept/bait.json`；用本地编辑器修改 |
| 词条编译、校验、渲染规则 | `packages/encyclopedia/src/`、`packages/encyclopedia/scripts/` | 改规则时同时补测试 |
| 字段结构定义 | `schemas/` | 素材记录与人工词条的 JSON 结构；语义规则由各包的校验器补充 |
| 提交流程与发布脚本 | `.github/`、`scripts/`、`docs/` | 单独提交请求，不要和内容改动混在一起 |

生成物（`packages/encyclopedia/dist/encyclopedia.json`、`catalog.html`、`encyclopedia.html`）不入库，也不要手工改。攻略站里的页面、站点目录和攻略正文不在本仓库维护。

## 2. 素材记录：内容键、游戏标识与引用

每条素材有类别（`kind`）和内容键（`key`）。**内容键是目录的定位与引用骨架**：它由贡献者确定，满足 `^[a-z0-9]+(?:-[a-z0-9]+)*$`（小写字母、数字、连字符），在类别内唯一，也是 JSON 文件名。素材的规范引用是「类别:内容键」，例如 `buff:215520`、`job:pld`、`role:tank-healer`。

**游戏标识（`gameId`）不是检索骨架。** 它是从游戏内提取素材时附带的信息，只对能对应到游戏对象的条目存在：状态、技能、敌人的数字或字符串标识，战斗职业的三字母代码，都保留原始字符串与前导零。不是游戏提取的条目（例如站点自己定义的职能分组 `tank`、双图标组合 `tank-healer`）没有 `gameId`。同一 `gameId` 允许对应多条（例如不同层数的同一状态），因此按 `gameId` 反查返回数组，不假定唯一；站点自建素材不能用 `gameId` 查询。

字段约定：

| 字段 | 要求 | 说明 |
| --- | --- | --- |
| `key` | 必填 | 内容键，见上；与文件名一致 |
| `gameId` | 可选 | 游戏内标识；**必须写成字符串**，不要写成数字，避免前导零丢失 |
| `name` | 必填，可为空串 | 少数旧选择器图标刻意不显示名称；不为通过校验编造名称 |
| `icons` | 必填，至少一项 | 新条目只写相对路径 `<kind>/<key>.webp`；不要新写完整 URL 或 `pixi/...` 旧格式 |
| `iconStatus` | 必填 | `ok` 或 `placeholder`；占位图明确声明，不能靠备注推断 |
| `status` | 必填 | `active` 参与列表、预览与百科基础词条；`retired` 仅用于历史查询；删除或替换旧内容键前要先准备迁移条目 |
| 图标版本化 | 发布后不可复用旧路径 | 已发布素材保持内容键时图标路径不变；确需换图用 `<kind>/<key>@<八位十六进制哈希>.webp` 并把旧路径保留在 `icons` 中，旧路径不得再给别的条目使用 |
| `source` | 必填 | `{ type, ref, patch? }`，`type` 取 `game-data` / `patch-note` / `manual` / `legacy`，`ref` 要能让人复核 |
| `description` / `notes` | 可选 | 说明与遗留备注；退役条目若没有 `replacedBy`，应在 `notes` 说明原因 |
| `replacedBy` | 可选 | 退役后的替代条目，格式 `类别:内容键` |
| `nameVariant` | 可选 | 旧组件给名称用的配色变体，只为兼容保留 |

仓库的 `icons/` 保存去重后的图标文件，按记录中的相对路径存放。旧版外链图标 `buff:214152` 的本地副本为 `icons/external/214152.png`。当前解析器仍使用图片站点，发布流程尚未分发本地图片。完整 URL 和 `pixi/...` 旧路径只存在于 `legacy-icon-allowlist.json` 允许名单中，新增条目不得添加名单项。需要检查外链时单独跑 `npm run check:icons`，它是人工抽查，不是合入的必过项。首版 99 条素材的图标路径作为首个发布快照 `releases/v0.3.0/registry.json` 的基线固定下来；从该版本起，已发布图标路径被其他条目复用、已有条目换图后旧路径被移出 `icons`、或换图仍使用未版本化路径，都会被 `npm run check:releases` 拦住。图片站点上的旧图标文件也必须保留，不能原地覆盖。

## 3. 新增或修改一条素材

1. 先按类别、名称或 `gameId` 搜索是否已有记录（`npm run preview:assets` 可以按名称与内容键搜索），再决定新增还是修改；不要凭感觉新造类别或字段。
2. 新增时在仓库根目录运行：

   ```bash
   npm run assets:new -- --kind=buff --key=215520 --game-id=215520 --name=伤害降低 \
     --description=攻击所造成的伤害降低 --source-type=game-data --source-ref=<可复核位置>
   ```

   工具会在 `data/game-assets/<kind>/<key>.json` 创建骨架，默认图标为 `<kind>/<key>.webp`。随后按实际资料补全字段；来源来自补丁说明时用 `--source-type=patch-note --patch=<版本>`。
3. 修改已有条目时只改相关字段，保持 JSON 缩进与字段顺序，不要顺带重排其他文件。
4. 游戏版本更新导致旧素材被替换、改名、退役或删除时，允许从当前目录删除旧内容键，但所有消失或改名的旧引用必须在当前版本迁移清单 `releases/v<版本>/migration.json` 里有对应条目（见第 7 节）；能自动生成的条目由 `npm run release:prepare` 生成，拆分、退役以及同键名称或 `gameId` 变化需要人工补写说明。历史版本仍可通过 `releases/` 里的旧快照与迁移链回溯。
5. 内容依据（游戏内截图、补丁页、数据表、社区资料）写进提交请求的「来源与依据」。找不到依据的临时内容先标 `status: retired` 或不要合入，评审人决定。
6. 一次改动控制在评审人能一次看完的规模；大批量机械改动在描述里给出生成或核对方式。

`npm run assets:check` 会检查结构、键格式与重复、`gameId` 类型、`source`、占位声明、退役说明与图标规范；`npm run check:schemas` 还会把所有数据文件与 `schemas/` 中的结构定义比对。错误必须清零，提醒需要人工判断。提醒不再作为长期修复入口。测试不写死条数，只断言结构与相对关系；新增行为时补能失败的用例。

## 4. 百科词条（人工词条）

1. 先跑 `npm run encyclopedia:editor`，在本地编辑器里新增或修改；编辑器会按词条类型写回 `data/encyclopedia/entries/` 或 `data/encyclopedia/overrides/` 下的单个文件。关闭前确认校验提示。每个文件的 `id` 必须与路径一致（例如 `data/encyclopedia/entries/concept/bait.json` 的 `id` 必须是 `concept:bait`），文件名不写冒号。
2. 自动生成的词条来自 `active` 且名称非空的素材：词条 ID 为 `素材类别:素材内容键`（例如 `job:pld`），不要在人工词条里重复抄一份；人工词条只做补充：别名、正文、词条引用、补充素材关联。
3. 词条里显式关联素材时，使用 `{ kind, key }`；词条 ID 或素材关联指向的素材必须存在。词条之间用引用建立联系，不要复制大段正文；需要新素材作为依据时，按提交边界先提交素材改动。
4. 每条新词条或大段改写，在提交请求里说明依据和覆盖范围；不要把未经核实的机制结论写成正文。
5. 目录约定：`entries/` 放独立概念词条（一级目录是词条 id 的命名空间）；`overrides/` 只放已有素材的补充词条（一级目录必须是 `role`、`job`、`buff`、`action`、`entity`、`indicator` 之一）。词条 id 形如 `<命名空间>:<标识>`，命名空间用小写字母、数字和连字符，标识与素材内容键同规则；一个 id 只能对应一个文件。

## 5. 提交边界

- **一次提交请求只做一件事。** 素材目录改动、百科词条改动、工具/规则改动分开提交；需要同时改素材和词条的改动，先合入素材改动，再开词条提交请求。
- **分支命名**：`assets/<主题>`、`encyclopedia/<主题>`、`tooling/<主题>`；合入前 `main` 必须保持可验证。
- **提交信息**用一句话说清对象和动作，例如 `assets(buff): 补充 215520 的图标`、`encyclopedia(buff): 新增 215520 词条`；不要写「更新数据」这类看不出改了什么的信息。
- 任何改动都必须经过提交请求和 `verify` 工作流；不要直接向 `main` 推送，也不要提交 `node_modules/`、`dist/` 或本地编辑器生成的临时文件。

## 6. 评审与自动化

- `.github/CODEOWNERS` 把两个包都交给 `@mmw-devs/review-team` 请求评审；目前没有细分领域团队，评审人按改动范围分工，素材与词条的提交请求由不同评审人确认。以后有素材组或百科组时，替换 CODEOWNERS 的路径归属即可。
- PR 模板在 `.github/PULL_REQUEST_TEMPLATE/`：`game-assets.md` 用于素材改动，`encyclopedia.md` 用于词条改动，根目录默认模板用于工具与规则改动。
- `verify` 工作流执行类型检查、`game-assets` 与 `encyclopedia` 的检查和测试、发布快照与迁移链校验，再重新生成百科数据并确认结果可复现。外部图标检查不放进必过步骤。
- 迁移清单无法自动生成的条目（拆分、退役、名称或 `gameId` 等语义变化）必须在 `releases/v<版本>/migration.json` 写明目标或原因；未补说明时 `check:releases` 失败，消费方迁移时无法自动判断的引用会保持原样并得到可读问题。
- 评审人重点看：内容键是否稳定且不与同类别冲突、`gameId` 是否只给游戏提取的素材且是字符串、来源是否可复核、是否混入生成物或无关改动、是否补了测试、有没有把未核实结论写进正文。
- 旧项目覆盖核对只报告，不阻断，也不要求新目录机械对齐旧文件；旧名称与旧标识只作为迁移线索。

## 7. 发布与同步到攻略站

1. 素材目录或工具准备发布新版本时，先在提交请求里提升 `packages/game-assets/package.json` 的版本号，并在仓库根目录运行：

   ```bash
   npm run release:prepare      # 对比上一版快照，生成 releases/v<版本>/registry.json、migration.json，更新 releases/index.json
   npm run check:releases       # 校验快照哈希、版本链、迁移条目与图标不可变规则
   ```

   `release:prepare` 自动生成能从数据判断的迁移条目：同类别同 `gameId` 唯一匹配的改名（`rename`）、`replacedBy` 替换（`replace`）、多个旧引用指向同一新引用的合并（`merge`）。拆分成多个目标（`split`）、退役（`retire`）以及同键名称或 `gameId` 变化（`semantic-change`）不能自动判断，脚本会报错或生成待补条目，需要人工编辑 `releases/manual/v<版本>.json`（结构为 `{"entries":[...]}`，字段与迁移清单条目一致）补好目标与说明后重新运行 `release:prepare`。上一版快照和迁移清单一经发布不再修改；`releases/` 与新版本数据在同一提交请求里评审合入。
2. 合入 `main` 后，由维护者在通过的提交上打与包版本一致的 `v*` 标签（例如包版本 `0.3.0` 对应 `v0.3.0`）。`release.yml` 会重新跑 `npm run check` 和 `npm run check:releases -- --release --tag "$GITHUB_REF_NAME"`，确认标签与版本一致、当前数据与最新快照一致、已发布版本的文件没有被改动，并用 `npm view` 拒绝覆盖已发布的 npm 版本。
3. `release.yml` 构建 `packages/game-assets/dist/`、`encyclopedia.json` 与 `release-manifest.json`，执行 `npm publish --workspace packages/game-assets --access public --provenance` 发布 `@mmw-devs/xivstrat-reference`。npm 包默认入口是浏览器安全的 `dist/public.js`（数据与迁移清单在构建期内联，不依赖 Node 内置模块），另导出 `registry.json`、`migrations.json` 与 Node 维护入口 `./source`。
4. npm 发布需要 npm Trusted Publishing（OIDC）：工作流已配置 `id-token: write`，还需在 npmjs 的 `@mmw-devs/xivstrat-reference` 包设置中配置 GitHub Actions 可信发布者（仓库 `mmw-devs/xivstrat-reference`、工作流 `release.yml`）。不配置长期 `NPM_TOKEN`；未配置可信发布者时发布步骤会失败。npm 版本发布后不可覆盖，修正内容必须提升版本号后重新打标签发布。
5. 随后创建 GitHub 发布，资产为 `registry.json`（当前版本素材目录快照）、`migration.json`（当前版本迁移清单）、`encyclopedia.json`（百科数据）与 `release-manifest.json`（标签、词条数、素材快照与迁移清单的 SHA-256 及计数）。`release-manifest.json` 同时保留历史字段 `formatVersion`、`entries`、`encyclopedia`，并在 `reference` 下记录素材包版本、快照与迁移清单元数据。
6. 发布完成且配置了 `SITE_DISPATCH_TOKEN` 时，工作流向攻略站发送 `reference-release` 事件；令牌未配置时会在日志里提醒。`SITE_DISPATCH_TOKEN` 是本仓库的 Actions 密钥，内容是对 `xivstrat-site` 有 `Contents: Read and write` 权限的细粒度 PAT。
7. 攻略站的工作流按标签下载 `encyclopedia.json` 与清单，核对 SHA-256 后更新自己的版本锁定文件和数据快照，跑完攻略站校验再提交请求合入。创建该 PR 还需要攻略站仓库配置 `SITE_SYNC_TOKEN`（对 `xivstrat-site` 有 `Contents: Read and write`、`Pull requests: Read and write` 的细粒度 PAT），否则可到攻略站用 `npm run sync:encyclopedia -- --tag <标签>` 在本地生成同样的改动并手动开 PR。攻略站不回写本仓库，也不再用「源码与生成物对比」检查百科数据。
8. 修正已发布内容时不要移动或重写旧标签或旧快照，重新提交改动并发布新版本标签；攻略站只升级到明确的固定版本。消费者升级素材引用时可用 `migrateRefs` / `migrateJson` 从原数据版本迁移到当前版本，无法自动判断的引用会保持原样并附带问题说明，需要人工处理。

## 8. 本地检查清单

```bash
npm ci
npm run check
npm run check:schemas
npm run build:reference
npm run build:encyclopedia
npm run check:generated
npm run check:releases
npm run preview:assets
npm run preview:encyclopedia
```

在线图标检查（可选）：`npm run check:icons`。单条素材自检：`npm run assets:check`。需要准备新版本发布快照时运行 `npm run release:prepare`，再运行 `npm run check:releases`。
