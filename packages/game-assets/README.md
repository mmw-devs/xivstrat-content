# 游戏素材目录

这个目录回答一个具体问题：**给一个游戏对象（角色选择器、职业、状态、技能或敌人）的标识，它的图标路径、名称和说明是什么。**

目录负责维护数据条目，查询函数负责把攻略内容里的标识解析成展示信息。

它由两部分组成：

- `src/data/` 下的五张数据表：每行是一条素材记录，记录标识、显示名、图标路径，状态与技能还带说明；
- `src/index.ts` 导出的查询函数：按类别和标识查表，返回统一结构的素材信息，并附带把相对路径拼成图片地址的工具函数。

图标文件本身不在这个仓库里，而是放在图片站点上；每条记录只保存相对路径（例如 `buff/215520.webp`），由调用方用图片站点根地址拼成完整 URL。攻略专属的插图仍然随攻略打包，不进这个目录。

## 当前收录范围

| 类别 | 条数 | 说明 |
| --- | --- | --- |
| `role` 角色选择器 | 17 | 9 个职能/分组图标、2 个敌人图标、6 个双图标组合 |
| `job` 职业与职能 | 27 | 21 个战斗职业、6 个职能分组 |
| `buff` 状态 | 52 | 21 个通用状态组件对应的 23 个状态，加 29 个副本专属状态 |
| `action` 技能 | 1 | 仅极限技（31399） |
| `entity` 敌人 | 2 | 编号 061712、061707；旧项目未记录名称 |

这些记录都从当前工作区的旧站点代码里提取：

- 角色见 `src/components/RoleIcon.astro` 与 `src/pixi/role.ts`；
- 职业见 `src/components/JobIcon.astro`；
- 通用状态见 `src/components/buff/*.astro`；
- 副本专属状态见 `src/pages/07/**/_components` 下的状态组件，名称与说明取对应中文翻译文件；
- 技能见 `src/components/action/LimitBreak.astro`；
- 敌人图标见角色选择器里的 `boss`、`enemy_level1`。

## 用法

```ts
import { getBuff, getRole, listAssets, resolveAssetUrl } from '@xivstrat/game-assets'

const buff = getBuff(215520)
if (buff) {
  console.log(buff.name) // 伤害降低
  const iconUrl = resolveAssetUrl(buff.icon, 'https://cos.xivstrat.cn')
  // https://cos.xivstrat.cn/buff/215520.webp
}
```

查询函数的签名：

```ts
getAsset(kind, id) // kind 为 'role' | 'job' | 'buff' | 'action' | 'entity'
getRole(id)
getJob(id)
getBuff(id)
getAction(id)
getEntity(id)
listAssets(kind)
listAllAssets()
getAssetByIdentifier('buff:215520')
formatAssetId('buff', 215520) // 'buff:215520'
parseAssetId('buff:215520') // { kind: 'buff', id: '215520' }
isAssetKind(value)
resolveAssetUrl(src, baseUrl)
```

统一约定：

- 查询不到、未知类别、空标识时，`getAsset` / `getAssetByIdentifier` 等单项查询函数返回 `undefined`，不会凭空生成对象；`listAssets` / `listAllAssets` 对未知类别返回空数组。
- 状态与技能可以传数字或字符串，数字会转成字符串再查。编号带前导零的记录（目前是敌人 `061712`）请传字符串，否则前导零会丢失。
- `formatAssetId` 只接受 `role | job | buff | action | entity`，空标识或未知类别抛出 `TypeError`；`parseAssetId` 对格式错误、未知类别、空标识返回 `undefined`，不做自动纠正。
- 各类别、空名称条目、技能/翻译缺口和“允许降级还是必须阻断”的规则见 `docs/data-gaps-report.md`。

返回的素材信息统一为：

```ts
interface Asset {
  kind: 'role' | 'job' | 'buff' | 'action' | 'entity'
  id: string
  name: string
  icon: string // 第一张图标，等于 icons[0]
  icons: readonly string[] // 组合角色有两个图标，其余为一个
  description?: string
  nameVariant?: string // 旧组件给名称用的颜色变体，例如 yellow、amber、indigo
  notes?: string
}
```

## 约定与缺口

- 图标路径相对于图片站点根地址；以 `https://` 开头的完整地址会原样返回，不参与拼接。
- 一个组件按层数或等级切换图标的（伤害提高、持续伤害、荆棘生死战），每个游戏状态 ID 各记一条，调用方直接按状态 ID 查。
- 名称与说明当前只有中文。旧项目里 m5s、m6s、m7s 有英文翻译，m8s1、m8s2 有日文翻译，尚未收入。
- 状态 `214152`（毒属性耐性降低）的图标在旧项目里就是“待更新”的占位图，记录的 `notes` 保留了这句话。
- 旧项目只在极限技组件里给技能配了图标和标识；其余技能只有文本名，没有 ID 对应关系，因此技能表只有一条。图片站点按 `action/<技能ID>.webp` 的约定存放技能图标，但名称与说明还没有数据源。
- 敌人记录名称为空；角色选择器里的 `boss`、`enemy_level1` 也按旧项目保持空名称（这两个图标旁不显示文字）。

## 检查与浏览

在包目录里运行：

```bash
# 数据字段自检 + 与旧项目源码做覆盖核对
node scripts/check.ts

# 另外联网检查每个图标地址是否可访问
node scripts/check.ts --online

# 生成可人工浏览的目录页（写入 catalog.html）
node scripts/build-preview.ts

# 校验既有 catalog.html 是否与源数据重新生成的结果一致
node scripts/build-preview.ts --check

# 运行单元测试
node --test test/*.test.ts
```

`scripts/check.ts` 会检查：

- 标识重复或为空、名称为空、说明为空、没有图标或图标路径为空；
- 与旧项目源码对比角色选择器、职业、状态、技能、敌人五类的标识覆盖，列出缺少或多出的条目；
- 把使用完整图片 URL、图标占位待更新等已知情况列为提醒。

错误会以非零退出码结束；提醒不会让检查失败。`--online` 会请求每个唯一图片地址（工作目录可通过环境变量 `GAME_ASSETS_BASE_URL` 覆盖，默认 `https://cos.xivstrat.cn`），报告不可访问的地址，需要联网。

`scripts/build-preview.ts` 生成的 [catalog.html](./catalog.html) 按类别展示全部条目的图标、标识、名称和说明，顶部列出自动检查发现的缺口与旧项目覆盖核对结果，并支持按名称、标识、说明搜索。页面带生成标记和生成器 meta，不要手改；数据变更后重新运行脚本即可。`catalog.html` 不入库，`--check` 在文件缺失或与重新生成结果不一致时以非零退出码结束。

在仓库根目录运行 `npm run test:data`（或在本包目录执行 `node scripts/check.ts && node --test test/*.test.ts`）会先执行 `scripts/check.ts`，再运行 `test/` 下的单元测试。测试校验各类别条数、组合角色图标、按层切换的状态、副本专属状态的中文文案、缺失查询、地址拼接、规范标识的生成与解析、未知类别处理，以及自检逻辑本身和旧项目覆盖核对。
