import { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
import { actionRecords } from './data/actions.ts'
import { buffRecords } from './data/buffs.ts'
import { entityRecords } from './data/entities.ts'
import { jobRecords } from './data/jobs.ts'
import { roleRecords } from './data/roles.ts'
import type { Asset, AssetKind, AssetRecord, AssetRef } from './types.ts'

export type { ActionId } from './data/actions.ts'
export type { BuffId } from './data/buffs.ts'
export type { EntityId } from './data/entities.ts'
export type { JobId } from './data/jobs.ts'
export type { RoleId } from './data/roles.ts'
export type { Asset, AssetKind, AssetRecord, AssetRef } from './types.ts'

export { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
export { DEFAULT_ASSET_BASE_URL, resolveAssetUrl } from './url.ts'

const recordsByKind: Record<AssetKind, readonly AssetRecord[]> = {
  role: roleRecords,
  job: jobRecords,
  buff: buffRecords,
  action: actionRecords,
  entity: entityRecords,
}

function buildIndex(records: readonly AssetRecord[], kind: AssetKind): ReadonlyMap<string, Asset> {
  const index = new Map<string, Asset>()
  for (const record of records) {
    if (record.icons.length === 0) throw new Error(`${kind}/${record.id} 没有配置图标`)
    if (index.has(record.id)) throw new Error(`${kind}/${record.id} 的标识重复`)
    const icons = Object.freeze([...record.icons])
    index.set(
      record.id,
      Object.freeze({
        ...record,
        icons,
        kind,
        icon: icons[0] as string,
      }),
    )
  }
  return index
}

const indexes = new Map<AssetKind, ReadonlyMap<string, Asset>>()
const assetLists = new Map<AssetKind, readonly Asset[]>()

for (const kind of Object.keys(recordsByKind) as AssetKind[]) {
  const records = recordsByKind[kind]
  const index = buildIndex(records, kind)
  indexes.set(kind, index)
  assetLists.set(kind, Object.freeze(records.map((record) => index.get(record.id) as Asset)))
}

/**
 * 把类别与标识拼成规范引用字符串，例如 buff + 215520 → buff:215520。
 * 这是 game-assets 与百科素材词条共用的标识约定，一个字符串只指向一个对象。
 */
export function formatAssetId(kind: AssetKind, id: string | number): string {
  if (!isAssetKind(kind)) throw new TypeError(`未知的素材类别：${String(kind)}`)
  const value = String(id)
  if (value === '') throw new TypeError('素材标识不能为空')
  return `${kind}:${value}`
}

/** 解析规范引用字符串；格式不对或类别未知时返回 undefined，不抛错。 */
export function parseAssetId(identifier: string): AssetRef | undefined {
  if (typeof identifier !== 'string') return undefined
  const colon = identifier.indexOf(':')
  if (colon <= 0 || colon === identifier.length - 1) return undefined
  const kind = identifier.slice(0, colon)
  if (!isAssetKind(kind)) return undefined
  const id = identifier.slice(colon + 1)
  if (id === '' || /\s/u.test(identifier)) return undefined
  return { kind, id }
}

/**
 * 按规范引用字符串查询素材。未知类别、格式错误或查不到时返回 undefined。
 * 类别由字符串提供，因此这是运行时最宽松的查询入口。
 */
export function getAssetByIdentifier(identifier: string): Asset | undefined {
  const ref = parseAssetId(identifier)
  return ref ? getAsset(ref.kind, ref.id) : undefined
}

/**
 * 按类别与标识查询素材信息。
 * 未知类别（运行时传入）、未知标识或空标识都返回 undefined，不抛错。
 */
export function getAsset(kind: AssetKind, id: string | number): Asset | undefined {
  const value = String(id)
  if (value === '') return undefined
  return indexes.get(kind)?.get(value)
}

export function getRole(id: string | number): Asset | undefined {
  return getAsset('role', id)
}

export function getJob(id: string | number): Asset | undefined {
  return getAsset('job', id)
}

export function getBuff(id: string | number): Asset | undefined {
  return getAsset('buff', id)
}

export function getAction(id: string | number): Asset | undefined {
  return getAsset('action', id)
}

export function getEntity(id: string | number): Asset | undefined {
  return getAsset('entity', id)
}

/** 列出某一类别里当前已收录的全部素材；未知类别（运行时传入）返回空数组。 */
export function listAssets(kind: AssetKind): readonly Asset[] {
  return assetLists.get(kind) ?? []
}

const allAssets = Object.freeze(
  ASSET_KINDS.flatMap((kind) => assetLists.get(kind) ?? []),
)

/** 列出所有类别的素材，适合交给百科词条层生成基础词条。 */
export function listAllAssets(): readonly Asset[] {
  return allAssets
}
