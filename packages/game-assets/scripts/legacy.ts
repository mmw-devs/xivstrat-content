import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_KINDS } from '../src/audit.ts'
import type { AssetKind } from '../src/types.ts'

export type LegacyExpected = Record<AssetKind, string[]>

export interface CoverageMismatch {
  readonly kind: AssetKind
  readonly expectedCount: number
  readonly actualCount: number
  readonly missing: string[]
  readonly extra: string[]
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.git'])
const TEXT_EXTENSIONS = new Set(['.astro', '.ts', '.tsx', '.vue', '.json', '.js', '.mjs'])

function walkFiles(dir: string, accept: (file: string) => boolean): string[] {
  const results: string[] = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, accept))
    } else if (entry.isFile() && accept(fullPath)) {
      results.push(fullPath)
    }
  }
  return results
}

function extractObjectKeys(block: string): string[] {
  const keys = new Set<string>()
  for (const line of block.split('\n')) {
    const match = line.match(/^\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_][\w-]*))\s*:/)
    const key = match?.[1] ?? match?.[2] ?? match?.[3]
    if (key) keys.add(key)
  }
  return [...keys].sort()
}

/** 默认的旧项目根目录：包位于 packages/game-assets/，旧项目就在仓库根。 */
export function defaultLegacyRoot(): string {
  return fileURLToPath(new URL('../../../', import.meta.url))
}

/**
 * 扫描旧项目源码，得到旧项目里实际出现的各类素材标识。
 * 未找到旧项目（没有 src/components/RoleIcon.astro）时返回 null。
 */
export function scanLegacy(root: string): LegacyExpected | null {
  const roleFile = path.join(root, 'src', 'components', 'RoleIcon.astro')
  if (!fs.existsSync(roleFile)) return null

  const roleSource = fs.readFileSync(roleFile, 'utf8')
  const roleBlockMatch = roleSource.match(/const img = \{([\s\S]*?)\}\s*\[role\]/)
  if (!roleBlockMatch) throw new Error(`无法从 ${roleFile} 解析角色映射`)
  const roleBlock = roleBlockMatch[1] ?? ''
  const role = extractObjectKeys(roleBlock)

  const entity = new Set<string>()
  for (const match of roleBlock.matchAll(/enemy\/([A-Za-z0-9_-]+)/g)) {
    const id = match[1]
    if (id) entity.add(id)
  }

  const jobFile = path.join(root, 'src', 'components', 'JobIcon.astro')
  if (!fs.existsSync(jobFile)) throw new Error(`缺少 ${jobFile}`)
  const jobSource = fs.readFileSync(jobFile, 'utf8')
  const jobBlockMatch = jobSource.match(/const icon = \{([\s\S]*?)\}\s*\[job\]/)
  if (!jobBlockMatch) throw new Error(`无法从 ${jobFile} 解析职业映射`)
  const job = extractObjectKeys(jobBlockMatch[1] ?? '')

  const srcDir = path.join(root, 'src')
  const buff = new Set<string>()
  for (const file of walkFiles(srcDir, (candidate) => candidate.endsWith('.astro'))) {
    const text = fs.readFileSync(file, 'utf8')
    if (!text.includes('Buff.astro')) continue
    for (const match of text.matchAll(/buff\/(?:[\w-]+\/)*(\d+)\.(?:webp|png)/g)) {
      const id = match[1]
      if (id) buff.add(id)
    }
    for (const match of text.matchAll(/\/ui\/icon\/\d+\/(\d+)_[A-Za-z0-9]+\.tex/gi)) {
      const id = match[1]
      if (id) buff.add(id)
    }
  }

  const indicator = new Set<string>()
  const action = new Set<string>()
  for (const file of walkFiles(srcDir, (candidate) => {
    const ext = path.extname(candidate)
    return TEXT_EXTENSIONS.has(ext)
  })) {
    const text = fs.readFileSync(file, 'utf8')
    for (const [, duty, name] of text.matchAll(/07\/(\w+)\/entity_icons\/(\w+)\.webp/g)) {
      entity.add([duty, name].join('-').replaceAll('_', '-'))
    }
    for (const [, name] of text.matchAll(/(damage_(?:type|variant)\/\w+|07\/m5s\/[AB]-side_mark|07\/m6s\/paint_mark\/\w+)(?:@3x)?\.webp/g)) {
      if (name) indicator.add(name.replace(/^07\//, '').replace(/[/_]/g, '-').toLowerCase())
    }
    for (const match of text.matchAll(/action\/(\d+)\.(?:webp|png)/g)) {
      const id = match[1]
      if (id) action.add(id)
    }
  }

  return {
    role,
    job,
    buff: [...buff].sort(),
    action: [...action].sort(),
    entity: [...entity].sort(),
    indicator: [...indicator].sort(),
  }
}

/** 把旧项目的素材标识转换成内容键：角色/职业规范化大小写与分隔符，其余类别保持原样。 */
export function legacyIdToKey(kind: AssetKind, id: string): string {
  return kind === 'role' || kind === 'job'
    ? id.replace(/\|/g, '-').replace(/_/g, '-').toLowerCase()
    : id
}

/** 对比旧项目实际出现的标识（转换为内容键后）与当前目录里的内容键。 */
export function compareCoverage(
  expected: LegacyExpected,
  actual: Record<AssetKind, readonly string[]>,
): CoverageMismatch[] {
  return ASSET_KINDS.map((kind) => {
    const expectedIds = new Set(expected[kind].map((id) => legacyIdToKey(kind, id)))
    const actualIds = new Set(actual[kind])
    return {
      kind,
      expectedCount: expectedIds.size,
      actualCount: actualIds.size,
      missing: [...expectedIds].filter((id) => !actualIds.has(id)).sort(),
      extra: [...actualIds].filter((id) => !expectedIds.has(id)).sort(),
    }
  })
}
