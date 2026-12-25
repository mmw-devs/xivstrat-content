import type { AssetKind } from './types.ts'

export const ASSET_KINDS = ['role', 'job', 'buff', 'action', 'entity', 'indicator'] as const

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  role: '角色选择器',
  job: '职业与职能',
  buff: '状态',
  action: '技能',
  entity: '战斗实体',
  indicator: '战斗标记',
}

/** 判断任意值是否是已支持的素材类别。 */
export function isAssetKind(value: unknown): value is AssetKind {
  return typeof value === 'string' && (ASSET_KINDS as readonly string[]).includes(value)
}
