import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { ASSET_KINDS, isAssetKind } from '../src/kinds.ts'
import { ASSET_KEY_PATTERN, ASSET_SOURCE_TYPES } from '../src/types.ts'
import type { AssetRecord, AssetSourceType } from '../src/types.ts'

const DATA_ROOT = fileURLToPath(new URL('../../../data/game-assets/', import.meta.url))

function fail(message: string): never {
  console.error(`assets:new: ${message}`)
  process.exit(1)
}

const { values } = parseArgs({
  options: {
    help: { type: 'boolean', default: false },
    kind: { type: 'string' },
    key: { type: 'string' },
    'game-id': { type: 'string' },
    name: { type: 'string' },
    icon: { type: 'string' },
    description: { type: 'string' },
    notes: { type: 'string' },
    'source-type': { type: 'string', default: 'manual' },
    'source-ref': { type: 'string' },
    patch: { type: 'string' },
  },
})

if (values.help) {
  console.log('用法：npm run assets:new -- --kind=<role|job|buff|action|entity|indicator> --key=<内容键> [--game-id=<游戏标识>] [--name=<名称>] [--icon=<路径>] [--description=<说明>] [--notes=<备注>] [--source-type=<game-data|patch-note|manual|legacy>] --source-ref=<可复核位置> [--patch=<版本>]')
  process.exit(0)
}

const kind = values.kind
if (!kind || !isAssetKind(kind)) fail(`--kind 必须是 ${ASSET_KINDS.join(' / ')}`)

const key = values.key
if (!key) fail('缺少 --key')
if (!ASSET_KEY_PATTERN.test(key)) fail('--key 只能使用小写字母、数字与连字符，且首尾不能是连字符')

const sourceType = values['source-type'] as AssetSourceType
if (!ASSET_SOURCE_TYPES.includes(sourceType)) {
  fail(`--source-type 必须是 ${ASSET_SOURCE_TYPES.join(' / ')}`)
}
if (!values['source-ref']) fail('缺少 --source-ref：请写明能复核这条内容的位置或依据')

const record: AssetRecord = {
  key,
  ...(values['game-id'] === undefined ? {} : { gameId: values['game-id'] }),
  name: values.name ?? '',
  icons: [values.icon ?? `${kind}/${key}.webp`],
  ...(values.description === undefined ? {} : { description: values.description }),
  ...(values.notes === undefined ? {} : { notes: values.notes }),
  status: 'active',
  iconStatus: 'ok',
  source: {
    type: sourceType,
    ref: values['source-ref'],
    ...(values.patch === undefined ? {} : { patch: values.patch }),
  },
}

const file = path.join(DATA_ROOT, kind, `${key}.json`)
if (fs.existsSync(file)) fail(`条目已存在：${path.relative(process.cwd(), file)}`)

fs.mkdirSync(path.dirname(file), { recursive: true })
fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
console.log(`已创建 ${path.relative(process.cwd(), file)}`)
console.log('请按实际资料补全名称、说明、图标和来源，然后运行 npm run assets:check。')
