# 内容提交与整理规范

这份规范管理 XivStrat 的内容仓库（`xivstrat-content`）里的两类源内容：**游戏素材目录**（`packages/game-assets`，记录游戏对象和站点图片素材的标识、名称、图标与说明）和**百科词条**（`packages/encyclopedia`，保存人工撰写的词条，并把素材目录编译成百科的基础词条）。内容贡献者通过分支和提交请求（Pull Request）修改它们，自动化校验（`verify`）检查数据与代码；通过后合入 `main`。发布时，本仓库把百科源编译成 `encyclopedia.json` 并打出版本标签，**攻略站**（`xivstrat-site`）按固定版本下载这份数据，自己只保留页面、站点目录和攻略正文。下面说的「素材」「词条」「发布产物」都指这几样东西。

## 1. 内容放在哪里

| 想改的东西 | 位置 | 说明 |
| --- | --- | --- |
| 游戏对象/图片素材的标识、名称、图标、说明 | `packages/game-assets/src/data/` 下按类别分的 `roles.ts`、`jobs.ts`、`buffs.ts`、`actions.ts`、`entities.ts` | 每个类别一个数据文件；查询与解析逻辑在 `src/` |
| 素材目录的预览与自检 | `packages/game-assets/scripts/` | `npm run preview:assets`、`npm run check:icons` |
| 人工撰写的百科词条 | `packages/encyclopedia/src/data/authored-entries.json` | 用本地编辑器修改，不要手工重排 JSON |
| 词条编译、校验、渲染规则 | `packages/encyclopedia/src/`、`packages/encyclopedia/scripts/` | 改规则时同时补测试 |
| 内容仓库自己的提交流程与发布脚本 | `.github/`、`scripts/`、`docs/` | 单独提交请求，不要和内容改动混在一起 |

生成物（`packages/encyclopedia/dist/encyclopedia.json`、`catalog.html`、`encyclopedia.html`）不入库，也不要手工改。攻略站里的页面、站点目录和攻略正文不在本仓库维护。

## 2. 提交边界

- **一次提交请求只做一件事。** 素材目录改动、百科词条改动、工具/规则改动分开提交；需要同时改素材和词条的改动，先合入素材改动，再开词条提交请求。这样评审人能按领域分别确认，回滚也清楚。
- **分支命名**：`assets/<主题>`、`encyclopedia/<主题>`、`tooling/<主题>`；合入前 `main` 必须保持可验证。
- **提交信息**用一句话说清对象和动作，例如 `assets(buff): 补充 215520 的图标`、`encyclopedia(buff): 新增 215520 词条`；不要写「更新数据」这类看不出改了什么的信息。
- 任何改动都必须经过提交请求和 `verify` 工作流；不要直接向 `main` 推送，也不要提交 `node_modules/`、`dist/` 或本地编辑器生成的临时文件。

## 3. 整理规则

### 素材（游戏素材目录）

1. 每条素材用已有的类别（role、job、buff、action、entity）和标识定位，先搜索是否已有同一条记录，再决定新增还是修改；不要凭感觉新造类别或字段。
2. 素材的 `id` 是游戏内对象的标识，也是素材目录的检索依据；名称、图标、说明和来源说明围绕它补充。没有名称的类别沿用现有约定，不为通过校验而编造名称。
3. 图标地址只能使用目录中已有的来源域名和解析规则；不要编造 URL，也不要直接写临时图床地址。需要检查外链时单独跑 `npm run check:icons`，它属于人工抽查，不是合入的必过项。
4. 内容依据（游戏内截图、补丁说明、社区资料）写在提交请求的「来源与依据」里；如果来源有争议或暂时缺失，在描述里明确标出，评审人决定是否先合入。
5. 保持现有数据的字段顺序和缩进风格；一次改动不要把无关记录的格式全部重排。

### 百科词条（人工词条）

1. 先跑 `npm run encyclopedia:editor`，在本地编辑器里新增或修改，编辑器会写回 `packages/encyclopedia/src/data/authored-entries.json`；关闭前确认校验提示。
2. 自动生成的基础词条来自素材目录，不要在人工词条里重复抄一份；人工词条只做补充（别名、正文、相关词条、补充素材关联）。词条引用的素材标识必须在素材目录里存在。
3. 词条之间用词条引用建立联系，不要复制大段其他词条正文；需要新素材作为依据时，按「提交边界」先提交素材改动。
4. 每条新词条或大段改写，在提交请求里说明依据和覆盖范围；不要把未经核实的机制结论写成正文。

### 通用

- 一次改动控制在评审人能一次看完的规模；大规模机械修改（比如批量改图标）在描述里给出生成方式或核对方法。
- 不要为了消除提醒而删除有意义的提醒；素材检查里的「提醒」需要判断，错误必须清零。
- 新增或调整校验规则时，在对应的 `test/` 里补上能失败的用例；`npm run check` 必须全绿。

## 4. 评审与自动化

- `.github/CODEOWNERS` 把两个包都交给 `@mmw-devs/review-team` 请求评审；目前没有细分领域团队，评审人按改动范围分工，素材与词条的提交请求由不同评审人确认。以后有素材组或百科组时，只需替换 CODEOWNERS 的路径归属。
- PR 模板在 `.github/PULL_REQUEST_TEMPLATE/`：`game-assets.md` 用于素材改动，`encyclopedia.md` 用于词条改动，根目录的默认模板用于工具与规则改动。创建 PR 时用模板里的清单确认来源与校验范围。
- `verify` 工作流执行：类型检查、`game-assets` 与 `encyclopedia` 的检查与测试、重新生成百科数据并确认结果可复现。外部图标检查不放进必过步骤。
- 评审人重点看：有没有重复或错位的标识、来源是否写清、是否混入了生成物或无关改动、是否补了测试、有没有把未经核实的结论写进正文。

## 5. 发布与同步到攻略站

1. 合入 `main` 后，由维护者在通过的提交上打 `v*` 标签（例如 `v0.2.0`）。
2. `release.yml` 重新跑校验，生成 `packages/encyclopedia/dist/encyclopedia.json` 与 `release-manifest.json`（标签、词条数、文件 SHA-256），创建 GitHub 发布并把这两份文件作为发布资产。
3. 发布完成且配置了 `SITE_DISPATCH_TOKEN` 时，工作流向攻略站发送 `content-release` 事件；令牌未配置时会在日志里提醒，可到攻略站手动触发同步工作流。
4. 攻略站的工作流按标签下载 `encyclopedia.json` 与清单，核对 SHA-256 后更新自己的版本锁定文件和数据快照，跑完攻略站校验再提交请求合入。攻略站不回写本仓库，也不再用「源码与生成物对比」的方式检查百科数据。
5. 修正已发布内容时不要移动或重写旧标签，重新提交改动并发布新标签；攻略站只升级到明确的固定版本。

## 6. 本地检查清单

```bash
npm ci
npm run check
npm run build:encyclopedia
npm run check:generated
npm run preview:assets
npm run preview:encyclopedia
```

在线图标检查（可选）：`npm run check:icons`。
