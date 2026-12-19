# xivstrat-content

这是 XivStrat 的内容仓库，保存攻略站需要的两类源内容。`packages/game-assets` 是游戏素材目录，记录游戏对象与站点素材的标识、名称、图标和说明，并提供查询函数；`packages/encyclopedia` 是百科词条包，保存人工词条、从素材目录生成基础词条的编译逻辑和本地编辑器。两个包都由本仓库维护、在本地或 CI 中检验；发布时从百科源编译出 `encyclopedia.json`，作为版本发布产物交给攻略站仓库（`xivstrat-site`）按固定版本消费。攻略站只负责页面渲染与攻略正文，不再保存这里的源码。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `packages/game-assets/` | 游戏素材目录：数据表、查询函数、自检与目录预览 |
| `packages/encyclopedia/` | 百科词条：人工词条 JSON、编译、校验、浏览页与编辑器 |
| `scripts/make-release-manifest.ts` | 发布前计算百科数据产物清单（标签、条目数、SHA-256） |
| `docs/content-workflow.md` | 内容提交、整理、评审与发布规范 |
| `.github/workflows/ci.yml` | 每个提交请求与主干推送的校验 |
| `.github/workflows/release.yml` | 标签发布产物并通知攻略站 |

## 本地命令

环境要求：Node.js ≥ 24，使用 npm。

```bash
npm ci
npm run check                  # 类型检查 + 素材目录与百科包全部测试
npm run build:encyclopedia     # 生成 packages/encyclopedia/dist/encyclopedia.json
npm run preview:assets         # 生成素材目录浏览页
npm run preview:encyclopedia   # 生成百科浏览页
npm run encyclopedia:editor    # 启动本地百科词条编辑器（127.0.0.1:4310）
```

`npm run check:icons` 会联网检查图标地址；它不属于必过校验。生成物（`dist/`、`catalog.html`、`encyclopedia.html`）不入库，不要手工修改。

## 提交与发布

- 所有改动通过分支和提交请求（Pull Request）合入 `main`，合并前必须通过 `verify` 工作流。
- 素材目录与百科词条的改动分开提交，用各自的提交模板说明数据来源和校验范围。
- 发布时在合入后的提交上打 `v*` 标签。`release.yml` 校验并生成 `encyclopedia.json` 与 `release-manifest.json`，创建 GitHub 发布，并在配置了 `SITE_DISPATCH_TOKEN` 时向攻略站发送 `content-release` 事件。
- 攻略站收到事件后从本仓库最新发布的版本下载百科数据，更新锁定文件与数据快照，经自己的校验后合入。

完整流程与规则见 [内容提交与整理规范](docs/content-workflow.md)。
