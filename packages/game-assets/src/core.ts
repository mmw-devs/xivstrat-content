import { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
import { ASSET_KEY_PATTERN } from './types.ts'
import type { Asset, AssetKind, AssetRecord, AssetRef } from './types.ts'

export type {
  Asset,
  AssetKind,
  AssetRecord,
  AssetRef,
  AssetSource,
  AssetSourceType,
  AssetStatus,
  IconStatus,
} from './types.ts'
export { ASSET_KEY_PATTERN, ASSET_SOURCE_TYPES, ASSET_STATUSES, ICON_STATUSES } from './types.ts'
export { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
export { DEFAULT_ASSET_BASE_URL, resolveAssetUrl } from './url.ts'
export { defaultIconPath, isStandardIconPath, isVersionedIconPath, versionedIconPath } from './icons.ts'

export interface Catalog {
  readonly rawRecordsByKind: Readonly<Record<AssetKind, readonly AssetRecord[]>>
  /** 目录里带类别与 icon 字段的全部素材，按类别与内容键排序，含退役条目。 */
  readonly allAssets: readonly Asset[]
  getAsset(kind: AssetKind, key: string | number): Asset | undefined
  getAssetByGameId(kind: AssetKind, gameId: string | number): readonly Asset[]
  getAssetByIdentifier(identifier: string): Asset | undefined
  getRole(key: string | number): Asset | undefined
  getJob(key: string | number): Asset | undefined
  getBuff(key: string | number): Asset | undefined
  getAction(key: string | number): Asset | undefined
  getEntity(key: string | number): Asset | undefined
  listAssets(kind: AssetKind): readonly Asset[]
  listAllAssets(): readonly Asset[]
}

function buildIndex(records: readonly AssetRecord[], kind: AssetKind): ReadonlyMap<string, Asset> {
  const index = new Map<string, Asset>()
  for (const record of records) {
    if (record.icons.length === 0) throw new Error(`${kind}/${record.key} 没有配置图标`)
    if (index.has(record.key)) throw new Error(`${kind}/${record.key} 的内容键重复`)
    const icons = Object.freeze([...record.icons])
    index.set(
      record.key,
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

/**
 * 把类别与内容键拼成规范引用字符串，例如 buff + 215520 → buff:215520。
 * 这是 game-assets 与百科素材词条共用的标识约定，一个字符串只指向一个对象。
 */
export function formatAssetRef(kind: AssetKind, key: string | number): string {
  if (!isAssetKind(kind)) throw new TypeError(`未知的素材类别：${String(kind)}`)
  const value = String(key)
  if (value === '') throw new TypeError('素材内容键不能为空')
  if (!ASSET_KEY_PATTERN.test(value)) throw new TypeError(`素材内容键不符合规范：${value}`)
  return `${kind}:${value}`
}

/** 解析规范引用字符串；格式不对或类别未知时返回 undefined，不抛错。 */
export function parseAssetRef(identifier: string): AssetRef | undefined {
  if (typeof identifier !== 'string') return undefined
  const colon = identifier.indexOf(':')
  if (colon <= 0 || colon === identifier.length - 1) return undefined
  const kind = identifier.slice(0, colon)
  if (!isAssetKind(kind)) return undefined
  const key = identifier.slice(colon + 1)
  if (!ASSET_KEY_PATTERN.test(key) || /\s/u.test(identifier)) return undefined
  return { kind, key }
}

/** 按规范引用字符串查询素材。未知类别、格式错误或查不到时返回 undefined。 */
export function getAssetByIdentifierFromCatalog(catalog: Catalog, identifier: string): Asset | undefined {
  const ref = parseAssetRef(identifier)
  return ref ? catalog.getAsset(ref.kind, ref.key) : undefined
}

/** 用一组原始记录建立一个纯内存目录。浏览器入口传入构建期内联的数据，Node 维护工具传入读盘数据。 */
export function createCatalog(rawRecordsByKind: Readonly<Record<AssetKind, readonly AssetRecord[]>>): Catalog {
  const indexes = new Map<AssetKind, ReadonlyMap<string, Asset>>()
  const assetLists = new Map<AssetKind, readonly Asset[]>()
  const allList: Asset[] = []
  const gameIdLists = new Map<AssetKind, ReadonlyMap<string, readonly Asset[]>>()

  for (const kind of ASSET_KINDS) {
    const records = rawRecordsByKind[kind] ?? []
    const index = buildIndex(records, kind)
    indexes.set(kind, index)
    const all = Object.freeze(records.map((record) => index.get(record.key) as Asset))
    allList.push(...all)
    assetLists.set(kind, Object.freeze(all.filter((asset) => asset.status === 'active')))
    const byGameId = new Map<string, Asset[]>()
    for (const asset of all) {
      if (asset.gameId === undefined) continue
      const bucket = byGameId.get(asset.gameId) ?? []
      bucket.push(asset)
      byGameId.set(asset.gameId, bucket)
    }
    gameIdLists.set(kind, new Map([...byGameId].map(([gameId, assets]) => [gameId, Object.freeze(assets)])))
  }

  const getAsset = (kind: AssetKind, key: string | number): Asset | undefined => {
    const value = String(key)
    if (value === '') return undefined
    return indexes.get(kind)?.get(value)
  }

  const getAssetByGameId = (kind: AssetKind, gameId: string | number): readonly Asset[] => {
    const value = String(gameId)
    if (value === '') return []
    return gameIdLists.get(kind)?.get(value) ?? []
  }

  const listAssets = (kind: AssetKind): readonly Asset[] => assetLists.get(kind) ?? []
  const allAssets = Object.freeze(allList)
  const listAllAssets = (): readonly Asset[] =>
    Object.freeze(ASSET_KINDS.flatMap((kind) => assetLists.get(kind) ?? []))

  const catalog: Catalog = {
    rawRecordsByKind,
    allAssets,
    getAsset,
    getAssetByGameId,
    getAssetByIdentifier: (identifier) => getAssetByIdentifierFromCatalog(catalog, identifier),
    getRole: (key) => getAsset('role', key),
    getJob: (key) => getAsset('job', key),
    getBuff: (key) => getAsset('buff', key),
    getAction: (key) => getAsset('action', key),
    getEntity: (key) => getAsset('entity', key),
    listAssets,
    listAllAssets,
  }
  return catalog
}
