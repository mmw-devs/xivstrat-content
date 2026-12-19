# 源数据目录

这个目录保存需要人工维护、进版本库的资料源文件。工具与校验代码在 `packages/`，字段结构定义在 `schemas/`，生成物不入库。

每个数据文件在合入前都要通过 `npm run check`；其中 `npm run check:schemas` 会把数据文件与 `schemas/` 的 JSON 结构定义比对，包内校验器再检查跨文件规则。

## 游戏素材目录

- 路径：`data/game-assets/<类别>/<内容键>.json`
- 类别：`role`、`job`、`buff`、`action`、`entity`
- 每个文件是一个素材记录对象，`key` 必须与文件名一致。
- 新增素材用根目录的 `npm run assets:new -- --kind=<类别> --key=<内容键> ...` 生成骨架。

## 百科人工词条

- 独立概念词条：`data/encyclopedia/entries/<命名空间>/<标识>.json`
- 素材词条补充：`data/encyclopedia/overrides/<素材类别>/<内容键>.json`
- 每个文件是一个 `EntryDraft` 对象；`id` 必须等于「命名空间:标识」（或「素材类别:内容键」）并与路径一致。
- 日常修改优先用 `npm run encyclopedia:editor`；规则见 `docs/reference-workflow.md`。

## 只减不增名单

`rules/legacy-icon-allowlist.json` 只保存历史图标路径与外链，不能为新条目添加。
