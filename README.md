# xivstrat-reference

这是 XivStrat 的资料仓库，保存攻略站引用的两类源资料。游戏素材目录的数据在 `data/game-assets/<类别>/<内容键>.json`（每条一个文件，记录素材的名称、图标、说明、来源与状态），查询与校验工具在 `packages/game-assets`，支持按内容键和按游戏标识查询；百科词条的人工内容在 `data/encyclopedia/`（`entries/` 放独立概念词条，`overrides/` 放素材词条的补充），编译逻辑和本地编辑器在 `packages/encyclopedia`。两个包都由本仓库维护、在本地或 CI 中检验；发布时从百科源编译出 `encyclopedia.json`，作为版本发布产物交给攻略站仓库（`xivstrat-site`）按固定版本消费。攻略站只负责页面渲染与攻略正文，不再保存这里的源码。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `data/game-assets/` | 游戏素材目录的源数据：每条目一个 JSON 文件 |
| `data/encyclopedia/` | 百科人工词条的源数据：独立词条与素材词条补充，每条一个 JSON 文件 |
| `rules/` | 只减不增的旧图标路径与外链允许名单 |
| `schemas/` | 素材记录与百科词条文件的 JSON 结构定义 |
| `packages/game-assets/` | 游戏素材目录的查询函数、自检、目录预览与新增骨架脚本 |
| `packages/encyclopedia/` | 百科词条编译、校验、浏览页与编辑器 |
| `scripts/make-release-manifest.ts` | 发布前计算百科数据产物清单（标签、条目数、SHA-256） |
| `docs/reference-workflow.md` | 资料提交、整理、评审与发布规范 |
| `.github/workflows/ci.yml` | 每个提交请求与主干推送的校验 |
| `.github/workflows/release.yml` | 标签发布产物并通知攻略站 |

## 本地命令

环境要求：Node.js ≥ 24，使用 npm。

```bash
npm ci
npm run check                  # 结构校验 + 类型检查 + 素材目录与百科包全部测试
npm run check:schemas          # 只校验源数据文件的 JSON 结构
npm run assets:check           # 只跑素材目录自检
npm run assets:new -- --kind=buff --key=215520 --source-ref=<依据>  # 新建素材 JSON 骨架
npm run build:encyclopedia     # 生成 packages/encyclopedia/dist/encyclopedia.json
npm run preview:assets         # 生成素材目录浏览页
npm run preview:encyclopedia   # 生成百科浏览页
npm run encyclopedia:editor    # 启动本地百科词条编辑器（127.0.0.1:4310）
```

`npm run check:icons` 会联网检查图标地址；它不属于必过校验。生成物（`dist/`、`catalog.html`、`encyclopedia.html`）不入库，不要手工修改。

## 提交与发布

- 所有改动通过分支和提交请求（Pull Request）合入 `main`，合并前必须通过 `verify` 工作流。
- 素材目录与百科词条的改动分开提交，用各自的提交模板说明数据来源和校验范围。
- 发布时在合入后的提交上打 `v*` 标签。`release.yml` 校验并生成 `encyclopedia.json` 与 `release-manifest.json`，创建 GitHub 发布，并在配置了 `SITE_DISPATCH_TOKEN` 时向攻略站发送 `reference-release` 事件。
- 攻略站收到事件后从本仓库最新发布的版本下载百科数据，更新锁定文件与数据快照，经自己的校验后合入。

完整流程与规则见 [资料提交与整理规范](docs/reference-workflow.md)。
