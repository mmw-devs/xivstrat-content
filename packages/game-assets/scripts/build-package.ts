import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { rawRecordsByKind } from '../src/records.ts'
import { buildRegistry, REGISTRY_FORMAT_VERSION } from '../src/registry.ts'
import { MIGRATION_FORMAT_VERSION, validateMigrationManifests } from '../src/migrate.ts'
import type { MigrationManifest } from '../src/migrate.ts'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(packageRoot, '..', '..')
const require = createRequire(import.meta.url)
const tscPath = require.resolve('typescript/bin/tsc')

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

interface ReleaseIndex {
  formatVersion: number
  currentVersion: string
  versions: { version: string; registry: string; migration: string }[]
}

const pkg = readJson<{ version: string }>(path.join(packageRoot, 'package.json'))
const index = readJson<ReleaseIndex>(path.join(repoRoot, 'releases', 'index.json'))
if (index.currentVersion !== pkg.version) {
  throw new Error(`releases/index.json 的 currentVersion（${index.currentVersion}）与包版本（${pkg.version}）不一致`)
}
const manifests: MigrationManifest[] = index.versions.map((entry) =>
  readJson<MigrationManifest>(path.join(repoRoot, entry.migration)),
)
const validation = validateMigrationManifests(manifests)
if (validation.issues.length > 0) {
  throw new Error(`迁移清单校验失败：\n${validation.issues.map((issue) => issue.message).join('\n')}`)
}

const generatedDir = path.join(packageRoot, 'src', 'generated')
fs.mkdirSync(generatedDir, { recursive: true })
fs.writeFileSync(
  path.join(generatedDir, 'catalog.ts'),
  `// 由 packages/game-assets/scripts/build-package.ts 从 data/game-assets 生成，不要手工修改。\n` +
    `import type { AssetKind, AssetRecord } from '../types.ts'\n\n` +
    `export const rawRecordsByKind = ${JSON.stringify(rawRecordsByKind, null, 2)} as const satisfies Readonly<Record<AssetKind, readonly AssetRecord[]>>\n`,
)
fs.writeFileSync(
  path.join(generatedDir, 'migrations.ts'),
  `// 由 packages/game-assets/scripts/build-package.ts 从 releases/index.json 生成，不要手工修改。\n` +
    `import type { MigrationManifest } from '../migrate.ts'\n\n` +
    `export const currentVersion = ${JSON.stringify(index.currentVersion)}\n\n` +
    `export const migrationManifests = ${JSON.stringify(manifests, null, 2)} as const satisfies readonly MigrationManifest[]\n`,
)

const distDir = path.join(packageRoot, 'dist')
fs.rmSync(distDir, { recursive: true, force: true })
execFileSync(process.execPath, [tscPath, '-p', path.join(packageRoot, 'tsconfig.build.json')], {
  cwd: repoRoot,
  stdio: 'inherit',
})

// tsc 的 rewriteRelativeImportExtensions 只改 JS；发布用的 .d.ts 也把相对 .ts 路径改成 .js。
function rewriteDeclarations(dir: string): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) rewriteDeclarations(full)
    else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      const text = fs.readFileSync(full, 'utf8')
      const rewritten = text.replace(/(\.\.?\/[A-Za-z0-9_./-]+)\.ts(?=['"])/gu, '$1.js')
      if (rewritten !== text) fs.writeFileSync(full, rewritten)
    }
  }
}
rewriteDeclarations(distDir)

fs.mkdirSync(path.join(distDir, 'data'), { recursive: true })
fs.cpSync(path.join(repoRoot, 'data', 'game-assets'), path.join(distDir, 'data', 'game-assets'), { recursive: true })
const registry = buildRegistry(pkg.version, rawRecordsByKind)
writeJson(path.join(distDir, 'registry.json'), registry)
writeJson(path.join(distDir, 'migrations.json'), {
  formatVersion: MIGRATION_FORMAT_VERSION,
  currentVersion: index.currentVersion,
  manifests,
})

const registryFormat = (registry as { formatVersion: number }).formatVersion
if (registryFormat !== REGISTRY_FORMAT_VERSION) throw new Error('registry formatVersion 不一致')

console.log(
  `构建完成：${pkg.version}，${registry.assets.length} 个素材，${manifests.length} 个历史版本迁移清单 → packages/game-assets/dist/`,
)
