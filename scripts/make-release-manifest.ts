import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataFile = path.join(repoRoot, 'packages', 'encyclopedia', 'dist', 'encyclopedia.json')
const referencePkg = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'packages', 'game-assets', 'package.json'), 'utf8'),
) as { version?: unknown }
const version = typeof referencePkg.version === 'string' ? referencePkg.version : ''
if (!version) throw new Error('packages/game-assets/package.json 缺少 version')
const referenceRegistryFile = path.join(repoRoot, 'packages', 'game-assets', 'dist', 'registry.json')
const referenceMigrationFile = path.join(repoRoot, 'releases', `v${version}`, 'migration.json')
const outFile = path.join(repoRoot, 'release-manifest.json')
const tag = process.env.GITHUB_REF_NAME?.trim()

if (!tag) throw new Error('缺少 GITHUB_REF_NAME，无法写入发布标签')
if (tag !== `v${version}`) {
  throw new Error(`发布标签 ${tag} 与素材包版本 v${version} 不一致`)
}
if (!fs.existsSync(dataFile)) {
  throw new Error(`缺少编译后的百科数据：${dataFile}；请先运行 npm run build:encyclopedia`)
}
if (!fs.existsSync(referenceRegistryFile)) {
  throw new Error(`缺少素材目录快照：${referenceRegistryFile}；请先运行 npm run build:reference`)
}
if (!fs.existsSync(referenceMigrationFile)) {
  throw new Error(`缺少当前版本迁移清单：${referenceMigrationFile}；请先运行 npm run release:prepare`)
}

const bytes = fs.readFileSync(dataFile)
const data = JSON.parse(bytes.toString('utf8')) as { formatVersion?: unknown; entries?: unknown }
if (data.formatVersion !== 1 || !Array.isArray(data.entries)) {
  throw new Error('百科数据格式不符合预期：需要 formatVersion 1 与 entries 数组')
}

const registryBytes = fs.readFileSync(referenceRegistryFile)
const registry = JSON.parse(registryBytes.toString('utf8')) as {
  formatVersion?: unknown
  version?: unknown
  assets?: unknown
}
if (
  registry.formatVersion !== 1 ||
  registry.version !== version ||
  !Array.isArray(registry.assets)
) {
  throw new Error('素材目录快照格式不符合预期：需要 formatVersion 1、包版本号与 assets 数组')
}
const migrationBytes = fs.readFileSync(referenceMigrationFile)
const migration = JSON.parse(migrationBytes.toString('utf8')) as {
  formatVersion?: unknown
  fromVersion?: unknown
  toVersion?: unknown
  entries?: unknown
}
if (
  migration.formatVersion !== 1 ||
  migration.toVersion !== version ||
  !Array.isArray(migration.entries)
) {
  throw new Error('迁移清单格式不符合预期：需要 formatVersion 1、toVersion 等于当前版本与 entries 数组')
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
  reference: {
    version,
    registry: {
      file: 'registry.json',
      sha256: crypto.createHash('sha256').update(registryBytes).digest('hex'),
      bytes: registryBytes.length,
      assets: registry.assets.length,
    },
    migration: {
      file: 'migration.json',
      fromVersion: migration.fromVersion,
      toVersion: migration.toVersion,
      entries: migration.entries.length,
      sha256: crypto.createHash('sha256').update(migrationBytes).digest('hex'),
      bytes: migrationBytes.length,
    },
  },
}

fs.writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(
  `已写入 ${path.relative(repoRoot, outFile)}（${manifest.entries} 条词条，素材 ${manifest.reference.registry.assets} 条，迁移 ${manifest.reference.migration.entries} 条）`,
)
