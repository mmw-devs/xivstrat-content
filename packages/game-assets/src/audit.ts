import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { rawRecordsByKind } from './records.ts'
import { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
import { ASSET_KEY_PATTERN, ASSET_SOURCE_TYPES, ASSET_STATUSES, ICON_STATUSES } from './types.ts'
import { defaultIconPath, isStandardIconPath } from './icons.ts'
import type { AssetKind, AssetRecord } from './types.ts'

export { ASSET_KINDS, ASSET_KIND_LABELS } from './kinds.ts'
/** 目录里的全部原始记录，按素材类别分组。 */
export { rawRecordsByKind } from './records.ts'

export type IssueSeverity = 'error' | 'warning'

export type IssueCode =
  | 'empty-key'
  | 'invalid-key'
  | 'duplicate-key'
  | 'invalid-game-id'
  | 'missing-name'
  | 'empty-name'
  | 'missing-description'
  | 'missing-icons'
  | 'empty-icon'
  | 'nonstandard-icon'
  | 'placeholder-icon'
  | 'missing-status'
  | 'invalid-status'
  | 'missing-icon-status'
  | 'invalid-icon-status'
  | 'invalid-source'
  | 'invalid-replacement'
  | 'unknown-replacement'
  | 'note'

export interface CatalogIssue {
  readonly severity: IssueSeverity
  readonly kind: AssetKind
  /** 出问题的条目内容键；键本身为空时为空串。 */
  readonly key: string
  readonly code: IssueCode
  readonly message: string
}

const NAME_REQUIRED: Record<AssetKind, boolean> = {
  role: true,
  job: true,
  buff: true,
  action: true,
  entity: false,
  indicator: true,
}

const DESCRIPTION_REQUIRED: Record<AssetKind, boolean> = {
  role: false,
  job: false,
  buff: true,
  action: false,
  entity: false,
  indicator: false,
}

/** 少数条目在旧项目里就不显示名称，保持空名称并列为提醒而不是错误。 */
const ALLOWED_EMPTY_NAMES: Record<AssetKind, ReadonlySet<string>> = {
  role: new Set(['boss', 'enemy-level1']),
  job: new Set(),
  buff: new Set(),
  action: new Set(),
  entity: new Set(),
  indicator: new Set(),
}

const ALLOWLIST_FILE = fileURLToPath(new URL('../../../rules/legacy-icon-allowlist.json', import.meta.url))

/** 旧图标路径/完整 URL 的只减不增允许名单；新条目只能使用 `<类别>/<key>.webp`。 */
export function readLegacyIconAllowlist(): ReadonlySet<string> {
  const parsed: unknown = JSON.parse(fs.readFileSync(ALLOWLIST_FILE, 'utf8'))
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string' && item.trim() !== '')) {
    throw new Error('legacy-icon-allowlist.json 必须是非空字符串数组')
  }
  return new Set(parsed)
}

function splitRef(ref: string): { kind: AssetKind; key: string } | undefined {
  const colon = ref.indexOf(':')
  if (colon <= 0 || colon === ref.length - 1) return undefined
  const kind = ref.slice(0, colon)
  const key = ref.slice(colon + 1)
  if (!isAssetKind(kind) || !ASSET_KEY_PATTERN.test(key)) return undefined
  return { kind, key }
}

/**
 * 检查目录条目的结构问题与已知缺口。
 * 错误表示数据本身需要修复；提醒表示有意保留、但需要人工确认的情况。
 */
export function auditCatalog(
  recordsByKind: Record<AssetKind, readonly AssetRecord[]> = rawRecordsByKind,
): CatalogIssue[] {
  const issues: CatalogIssue[] = []
  const allowlist = readLegacyIconAllowlist()
  const allRefs = new Set(
    ASSET_KINDS.flatMap((kind) => (recordsByKind[kind] ?? []).map((record) => `${kind}:${record.key}`)),
  )

  for (const kind of ASSET_KINDS) {
    const records = recordsByKind[kind] ?? []
    const seenKeys = new Set<string>()

    for (const record of records) {
      const key = typeof record.key === 'string' ? record.key : ''
      const name = typeof record.name === 'string' ? record.name.trim() : ''

      if (key === '') {
        issues.push({ severity: 'error', kind, key, code: 'empty-key', message: '内容键为空' })
      } else if (!ASSET_KEY_PATTERN.test(key)) {
        issues.push({
          severity: 'error',
          kind,
          key,
          code: 'invalid-key',
          message: '内容键只能使用小写字母、数字与连字符，且首尾不能是连字符',
        })
      } else if (seenKeys.has(key)) {
        issues.push({ severity: 'error', kind, key, code: 'duplicate-key', message: '内容键重复' })
      }
      if (key !== '') seenKeys.add(key)

      if (record.gameId !== undefined) {
        if (typeof record.gameId !== 'string' || record.gameId.trim() === '' || record.gameId !== record.gameId.trim()) {
          issues.push({
            severity: 'error',
            kind,
            key,
            code: 'invalid-game-id',
            message: 'gameId 必须是非空、无首尾空白的字符串（保持前导零）',
          })
        }
      }

      if (name === '') {
        if (NAME_REQUIRED[kind] && !ALLOWED_EMPTY_NAMES[kind].has(key)) {
          issues.push({ severity: 'error', kind, key, code: 'missing-name', message: '名称为空' })
        } else {
          issues.push({
            severity: 'warning',
            kind,
            key,
            code: 'empty-name',
            message: '名称为空（该类条目允许不显示名称）',
          })
        }
      }

      if (DESCRIPTION_REQUIRED[kind] && !record.description?.trim()) {
        issues.push({ severity: 'error', kind, key, code: 'missing-description', message: '说明为空' })
      }

      if (record.icons.length === 0) {
        issues.push({ severity: 'error', kind, key, code: 'missing-icons', message: '没有配置图标' })
      }
      const canonical = defaultIconPath(kind, key)
      for (const icon of record.icons) {
        const iconPath = typeof icon === 'string' ? icon.trim() : ''
        if (iconPath === '') {
          issues.push({ severity: 'error', kind, key, code: 'empty-icon', message: '存在空的图标路径' })
          continue
        }
        if (!isStandardIconPath(kind, key, iconPath) && !allowlist.has(iconPath)) {
          issues.push({
            severity: 'error',
            kind,
            key,
            code: 'nonstandard-icon',
            message: `图标既不是规范路径 ${canonical} 或版本化路径 ${kind}/${key}@<内容哈希>.webp，也不在只减不增的旧图标允许名单里：${iconPath}`,
          })
        }
      }

      if (record.status === undefined || record.status === null || String(record.status) === '') {
        issues.push({ severity: 'error', kind, key, code: 'missing-status', message: '缺少 status（active 或 retired）' })
      } else if (!(ASSET_STATUSES as readonly string[]).includes(record.status)) {
        issues.push({ severity: 'error', kind, key, code: 'invalid-status', message: `status 只能是 active 或 retired：${String(record.status)}` })
      }

      if (record.iconStatus === undefined || record.iconStatus === null || String(record.iconStatus) === '') {
        issues.push({ severity: 'error', kind, key, code: 'missing-icon-status', message: '缺少 iconStatus（ok 或 placeholder）' })
      } else if (!(ICON_STATUSES as readonly string[]).includes(record.iconStatus)) {
        issues.push({ severity: 'error', kind, key, code: 'invalid-icon-status', message: `iconStatus 只能是 ok 或 placeholder：${String(record.iconStatus)}` })
      } else if (record.iconStatus === 'placeholder') {
        issues.push({
          severity: 'warning',
          kind,
          key,
          code: 'placeholder-icon',
          message: `图标为占位图，待更新${record.notes ? `：${record.notes}` : ''}`,
        })
      }

      const source = record.source
      if (
        !source ||
        typeof source !== 'object' ||
        !(ASSET_SOURCE_TYPES as readonly string[]).includes(source.type) ||
        typeof source.ref !== 'string' ||
        source.ref.trim() === '' ||
        (source.patch !== undefined && typeof source.patch !== 'string')
      ) {
        issues.push({
          severity: 'error',
          kind,
          key,
          code: 'invalid-source',
          message: 'source 必须包含有效的 type（game-data/patch-note/manual/legacy）与非空 ref',
        })
      }

      if (record.replacedBy !== undefined) {
        const target = typeof record.replacedBy === 'string' ? splitRef(record.replacedBy) : undefined
        if (!target) {
          issues.push({
            severity: 'error',
            kind,
            key,
            code: 'invalid-replacement',
            message: `replacedBy 应为 <类别>:<key>：${String(record.replacedBy)}`,
          })
        } else if (!allRefs.has(`${target.kind}:${target.key}`)) {
          issues.push({
            severity: 'error',
            kind,
            key,
            code: 'unknown-replacement',
            message: `replacedBy 指向不存在的条目：${record.replacedBy}`,
          })
        }
      } else if (record.status === 'retired' && !record.notes?.trim()) {
        issues.push({
          severity: 'error',
          kind,
          key,
          code: 'invalid-replacement',
          message: '退役条目需要填写 replacedBy 或 notes 说明',
        })
      }

      if (record.notes?.trim() && record.iconStatus !== 'placeholder') {
        issues.push({ severity: 'warning', kind, key, code: 'note', message: `备注：${record.notes}` })
      }
    }
  }

  return issues
}
