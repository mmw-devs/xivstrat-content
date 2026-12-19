import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataFile = path.join(repoRoot, 'packages', 'encyclopedia', 'dist', 'encyclopedia.json')
const outFile = path.join(repoRoot, 'release-manifest.json')
const tag = process.env.GITHUB_REF_NAME?.trim()

if (!tag) throw new Error('缺少 GITHUB_REF_NAME，无法写入发布标签')
if (!fs.existsSync(dataFile)) {
  throw new Error(`缺少编译后的百科数据：${dataFile}；请先运行 npm run build:encyclopedia`)
}

const bytes = fs.readFileSync(dataFile)
const data = JSON.parse(bytes.toString('utf8')) as { formatVersion?: unknown; entries?: unknown }
if (data.formatVersion !== 1 || !Array.isArray(data.entries)) {
  throw new Error('百科数据格式不符合预期：需要 formatVersion 1 与 entries 数组')
}

const manifest = {
  schemaVersion: 1,
  tag,
  formatVersion: data.formatVersion,
  entries: data.entries.length,
  encyclopedia: {
    file: 'encyclopedia.json',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
  },
}

fs.writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(`已写入 ${path.relative(repoRoot, outFile)}（${manifest.entries} 条词条）`)
