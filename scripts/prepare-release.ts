import fs from 'node:fs'
import path from 'node:path'
import { rawRecordsByKind } from '../packages/game-assets/src/records.ts'
import { buildRegistry } from '../packages/game-assets/src/registry.ts'
import { MIGRATION_FORMAT_VERSION, proposeMigration, validateMigrationManifests, validateReleaseMigration } from '../packages/game-assets/src/migrate.ts'
import type { MigrationManifest } from '../packages/game-assets/src/migrate.ts'
import {
  compareSemver,
  currentAssets,
  isSemver,
  packageVersion,
  readJson,
  readReleaseIndex,
  readReleaseMigration,
  readReleaseRegistry,
  releasePaths,
  repoRoot,
  serializeJson,
  sha256,
  writeJson,
  type RegistryFile,
  type ReleaseIndex,
  readManualEntries,
} from './release-lib.ts'

function parseArgs(argv: string[]): { version?: string } {
  const result: { version?: string } = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--version') {
      result.version = argv[i + 1]
      i += 1
    } else if (arg?.startsWith('--version=')) {
      result.version = arg.slice('--version='.length)
    } else {
      throw new Error(`未知参数：${String(arg)}`)
    }
  }
  return result
}

function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const pkgVersion = packageVersion(repoRoot)
  const version = args.version ?? pkgVersion
  if (!isSemver(version)) {
    throw new Error(`版本 ${version} 不是合法 semver；请同步 packages/game-assets/package.json 的版本号`)
  }
  if (pkgVersion !== version) {
    throw new Error(`包版本 ${pkgVersion} 与 --version ${version} 不一致；请先同步 packages/game-assets/package.json 与 packages/encyclopedia/package.json 的依赖`)
  }
  const indexPath = path.join(repoRoot, 'releases', 'index.json')
  let index: ReleaseIndex
  if (fs.existsSync(indexPath)) {
    index = readReleaseIndex(repoRoot)
  } else {
    index = { formatVersion: 1, currentVersion: version, versions: [] }
  }
  if (index.versions.some((entry) => entry.version === version)) {
    throw new Error(`版本 ${version} 的发布记录已存在，已发布版本不可修改`)
  }
  const previousEntry = index.versions[index.versions.length - 1]
  if (previousEntry) {
    if (compareSemver(version, previousEntry.version) <= 0) {
      throw new Error(`新版本 ${version} 必须大于上一版本 ${previousEntry.version}`)
    }
  } else if (version === '0.0.0') {
    throw new Error('首个发布版本不能是 0.0.0')
  }

  const paths = releasePaths(repoRoot, version)
  const manual = readManualEntries(repoRoot, version)
  let manifest: MigrationManifest
  let prevAssets: RegistryFile['assets'] = []
  if (!previousEntry) {
    if (manual.length > 0) throw new Error(`首个版本 ${version} 没有上一版本，不应提供手工迁移条目`)
    manifest = {
      formatVersion: MIGRATION_FORMAT_VERSION,
      fromVersion: null,
      toVersion: version,
      entries: [],
    }
  } else {
    const previousMigration = readReleaseMigration(repoRoot, previousEntry)
    if (previousMigration.toVersion !== previousEntry.version) {
      throw new Error(`上一版本 ${previousEntry.version} 的迁移清单 toVersion 不一致`)
    }
    const previousRegistry = readReleaseRegistry(repoRoot, previousEntry)
    prevAssets = previousRegistry.assets
    const nextRegistry = buildRegistry(version, rawRecordsByKind)
    const proposal = proposeMigration(prevAssets, nextRegistry.assets, manual)
    if (proposal.errors.length > 0) {
      console.error(`生成迁移清单失败，共 ${proposal.errors.length} 个问题：`)
      for (const error of proposal.errors) console.error(`- ${error}`)
      console.error(`请在 ${paths.manual} 中补充 { "entries": [...] } 后重试`)
      process.exitCode = 1
      return
    }
    manifest = {
      formatVersion: MIGRATION_FORMAT_VERSION,
      fromVersion: previousEntry.version,
      toVersion: version,
      entries: proposal.entries,
    }
    const errors = validateReleaseMigration(prevAssets, nextRegistry.assets, manifest)
    if (errors.length > 0) {
      console.error('迁移清单仍不完整：')
      for (const error of errors) console.error(`- ${error}`)
      process.exitCode = 1
      return
    }
  }

  const nextRegistry = buildRegistry(version, rawRecordsByKind)
  const existingManifests: MigrationManifest[] = index.versions.map((entry) => readReleaseMigration(repoRoot, entry))
  const validation = validateMigrationManifests([...existingManifests, manifest])
  if (validation.issues.length > 0) {
    console.error('迁移清单链校验失败：')
    for (const issue of validation.issues) console.error(`- ${issue.message}`)
    process.exitCode = 1
    return
  }

  const registryText = serializeJson(nextRegistry)
  const migrationText = serializeJson(manifest)
  fs.mkdirSync(path.join(repoRoot, paths.dir), { recursive: true })
  fs.writeFileSync(path.join(repoRoot, paths.registry), registryText)
  fs.writeFileSync(path.join(repoRoot, paths.migration), migrationText)
  const entry = {
    version,
    tag: `v${version}`,
    registry: paths.registry,
    migration: paths.migration,
    registrySha256: sha256(registryText),
    migrationSha256: sha256(migrationText),
  }
  index.versions.push(entry)
  index.currentVersion = version
  writeJson(indexPath, index)

  const counts = new Map<string, number>()
  for (const item of manifest.entries) counts.set(item.changeType, (counts.get(item.changeType) ?? 0) + 1)
  console.log(`已准备发布版本 ${version}：`)
  console.log(`- 目录快照：${nextRegistry.assets.length} 个素材 → ${paths.registry}`)
  console.log(`- 迁移清单：${manifest.entries.length} 条 → ${paths.migration}`)
  if (manifest.entries.length > 0) {
    console.log(`- 类型统计：${[...counts.entries()].map(([kind, count]) => `${kind}=${count}`).join('，')}`)
    for (const item of manifest.entries) {
      console.log(
        `  - ${item.from} → ${item.to.length > 0 ? item.to.join('、') : '(退役)'} [${item.changeType}, ${item.autoRewritable ? '可自动改写' : '需手工处理'}] ${item.note}`,
      )
    }
  }
  if (prevAssets.length === 0) console.log('- 这是首个发布版本，没有历史版本可迁移')
  console.log('下一步：检查 git diff，提交后由 v' + version + ' 标签触发发布工作流')
}

main()
