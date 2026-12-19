import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rawRecordsByKind } from '../packages/game-assets/src/records.ts'
import { buildRegistry } from '../packages/game-assets/src/registry.ts'
import type { MigrationEntry, MigrationManifest } from '../packages/game-assets/src/migrate.ts'
import type { Asset } from '../packages/game-assets/src/types.ts'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export interface ReleaseVersionRecord {
  version: string
  tag: string
  registry: string
  migration: string
  registrySha256: string
  migrationSha256: string
}

export interface ReleaseIndex {
  formatVersion: number
  currentVersion: string
  versions: ReleaseVersionRecord[]
}

export interface RegistryFile {
  formatVersion: number
  package: string
  version: string
  assets: Asset[]
}

export interface ManualMigrationFile {
  entries: MigrationEntry[]
}

export const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u

export function isSemver(version: string): boolean {
  return SEMVER_PATTERN.test(version)
}

export function compareSemver(a: string, b: string): number {
  const parse = (version: string): { core: number[]; pre: string[] } => {
    const [withoutBuild] = version.split('+')
    const [corePart, prePart] = (withoutBuild ?? version).split('-')
    return {
      core: (corePart ?? '').split('.').map((part) => Number(part)),
      pre: prePart ? prePart.split('.') : [],
    }
  }
  const left = parse(a)
  const right = parse(b)
  for (let i = 0; i < 3; i += 1) {
    const diff = (left.core[i] ?? 0) - (right.core[i] ?? 0)
    if (diff !== 0) return diff
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0
  if (left.pre.length === 0) return 1
  if (right.pre.length === 0) return -1
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i += 1) {
    const l = left.pre[i]
    const r = right.pre[i]
    if (l === undefined) return -1
    if (r === undefined) return 1
    if (l === r) continue
    const ln = /^\d+$/u.test(l)
    const rn = /^\d+$/u.test(r)
    if (ln && rn) return Number(l) - Number(r)
    if (ln) return -1
    if (rn) return 1
    return l < r ? -1 : 1
  }
  return 0
}

export function readText(file: string): string {
  return fs.readFileSync(file, 'utf8')
}

export function readJson<T>(file: string): T {
  return JSON.parse(readText(file)) as T
}

export function serializeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, serializeJson(value))
}

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex')
}

export function releasePaths(root: string, version: string) {
  const dir = `releases/v${version}`
  return {
    dir,
    registry: `${dir}/registry.json`,
    migration: `${dir}/migration.json`,
    manual: `releases/manual/v${version}.json`,
  }
}

export function readReleaseIndex(root: string): ReleaseIndex {
  return readJson<ReleaseIndex>(path.join(root, 'releases', 'index.json'))
}

export function readReleaseRegistry(root: string, entry: Pick<ReleaseVersionRecord, 'registry'>): RegistryFile {
  return readJson<RegistryFile>(path.join(root, entry.registry))
}

export function readReleaseMigration(root: string, entry: Pick<ReleaseVersionRecord, 'migration'>): MigrationManifest {
  return readJson<MigrationManifest>(path.join(root, entry.migration))
}

export function readManualEntries(root: string, version: string): MigrationEntry[] {
  const file = path.join(root, releasePaths(root, version).manual)
  if (!fs.existsSync(file)) return []
  const parsed = readJson<ManualMigrationFile>(file)
  if (!parsed || !Array.isArray(parsed.entries)) {
    throw new Error(`${file} 必须是 {"entries": [...]} 结构`)
  }
  return parsed.entries
}

export function currentAssets(): Asset[] {
  return [...buildRegistry('0.0.0', rawRecordsByKind).assets]
}

export function packageVersion(root: string): string {
  return readJson<{ version: string }>(path.join(root, 'packages', 'game-assets', 'package.json')).version
}
