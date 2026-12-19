import { actionRecords } from './data/actions.ts'
import { buffRecords } from './data/buffs.ts'
import { entityRecords } from './data/entities.ts'
import { jobRecords } from './data/jobs.ts'
import { roleRecords } from './data/roles.ts'
import { ASSET_KINDS, ASSET_KIND_LABELS } from './kinds.ts'
import type { AssetKind, AssetRecord } from './types.ts'

export { ASSET_KINDS, ASSET_KIND_LABELS } from './kinds.ts'

/** 目录里的全部原始记录，按素材类别分组。 */
export const rawRecordsByKind: Record<AssetKind, readonly AssetRecord[]> = {
  role: roleRecords,
  job: jobRecords,
  buff: buffRecords,
  action: actionRecords,
  entity: entityRecords,
}

export type IssueSeverity = 'error' | 'warning'

export type IssueCode =
  | 'empty-id'
  | 'duplicate-id'
  | 'missing-name'
  | 'empty-name'
  | 'missing-description'
  | 'missing-icons'
  | 'empty-icon'
  | 'absolute-url'
  | 'placeholder-icon'
  | 'note'

export interface CatalogIssue {
  readonly severity: IssueSeverity
  readonly kind: AssetKind
  readonly id: string
  readonly code: IssueCode
  readonly message: string
}

const NAME_REQUIRED: Record<AssetKind, boolean> = {
  role: true,
  job: true,
  buff: true,
  action: true,
  entity: false,
}

const DESCRIPTION_REQUIRED: Record<AssetKind, boolean> = {
  role: false,
  job: false,
  buff: true,
  action: false,
  entity: false,
}

/** 少数条目在旧项目里就不显示名称，保持空名称并列为提醒而不是错误。 */
const ALLOWED_EMPTY_NAMES: Record<AssetKind, ReadonlySet<string>> = {
  role: new Set(['boss', 'enemy_level1']),
  job: new Set(),
  buff: new Set(),
  action: new Set(),
  entity: new Set(),
}

function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function isPlaceholderNote(note: string | undefined): boolean {
  return Boolean(note && (/待更新/.test(note) || /占位/.test(note)))
}

/**
 * 检查目录条目的结构问题与已知缺口。
 * 错误表示数据本身需要修复；提醒表示有意保留、但需要人工确认的情况。
 */
export function auditCatalog(
  recordsByKind: Record<AssetKind, readonly AssetRecord[]> = rawRecordsByKind,
): CatalogIssue[] {
  const issues: CatalogIssue[] = []

  for (const kind of ASSET_KINDS) {
    const records = recordsByKind[kind]
    const seenIds = new Set<string>()

    for (const record of records) {
      const id = typeof record.id === 'string' ? record.id.trim() : ''
      const name = typeof record.name === 'string' ? record.name.trim() : ''

      if (id === '') {
        issues.push({
          severity: 'error',
          kind,
          id: record.id,
          code: 'empty-id',
          message: '标识为空',
        })
      } else if (seenIds.has(id)) {
        issues.push({
          severity: 'error',
          kind,
          id,
          code: 'duplicate-id',
          message: '标识重复',
        })
      }
      if (id !== '') seenIds.add(id)

      if (name === '') {
        if (NAME_REQUIRED[kind] && !ALLOWED_EMPTY_NAMES[kind].has(id)) {
          issues.push({
            severity: 'error',
            kind,
            id,
            code: 'missing-name',
            message: '名称为空',
          })
        } else {
          issues.push({
            severity: 'warning',
            kind,
            id,
            code: 'empty-name',
            message: '名称为空（该类条目允许不显示名称）',
          })
        }
      }

      if (DESCRIPTION_REQUIRED[kind] && !record.description?.trim()) {
        issues.push({
          severity: 'error',
          kind,
          id,
          code: 'missing-description',
          message: '说明为空',
        })
      }

      if (record.icons.length === 0) {
        issues.push({
          severity: 'error',
          kind,
          id,
          code: 'missing-icons',
          message: '没有配置图标',
        })
      }

      for (const icon of record.icons) {
        const iconPath = typeof icon === 'string' ? icon.trim() : ''
        if (iconPath === '') {
          issues.push({
            severity: 'error',
            kind,
            id,
            code: 'empty-icon',
            message: '存在空的图标路径',
          })
          continue
        }
        if (isAbsoluteUrl(iconPath)) {
          issues.push({
            severity: 'warning',
            kind,
            id,
            code: 'absolute-url',
            message: `图标使用完整 URL：${iconPath}`,
          })
        }
      }

      const placeholder = isPlaceholderNote(record.notes)
      if (placeholder) {
        issues.push({
          severity: 'warning',
          kind,
          id,
          code: 'placeholder-icon',
          message: `图标为占位图，待更新：${record.notes}`,
        })
      } else if (record.notes?.trim()) {
        issues.push({
          severity: 'warning',
          kind,
          id,
          code: 'note',
          message: `备注：${record.notes}`,
        })
      }
    }
  }

  return issues
}
