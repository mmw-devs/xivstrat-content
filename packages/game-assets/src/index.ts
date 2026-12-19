import { ASSET_KINDS, isAssetKind } from './kinds.ts'
import { rawRecordsByKind } from './data/index.ts'
import { ASSET_KEY_PATTERN } from './types.ts'
import type { Asset, AssetKind, AssetRecord, AssetRef } from './types.ts'

export type { Asset, AssetKind, AssetRecord, AssetRef, AssetSource, AssetSourceType, AssetStatus, IconStatus } from './types.ts'
export { ASSET_KEY_PATTERN, ASSET_SOURCE_TYPES, ASSET_STATUSES, ICON_STATUSES } from './types.ts'

export { ASSET_KINDS, ASSET_KIND_LABELS, isAssetKind } from './kinds.ts'
export { DEFAULT_ASSET_BASE_URL, resolveAssetUrl } from './url.ts'
export { rawRecordsByKind } from './data/index.ts'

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

const indexes = new Map<AssetKind, ReadonlyMap<string, Asset>>()
const assetLists = new Map<AssetKind, readonly Asset[]>()
const gameIdLists = new Map<AssetKind, ReadonlyMap<string, readonly Asset[]>>()

for (const kind of ASSET_KINDS) {
  const records = rawRecordsByKind[kind]
  const index = buildIndex(records, kind)
  indexes.set(kind, index)
  const all = Object.freeze(records.map((record) => index.get(record.key) as Asset))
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

/** 按规范引用字符串（`<类别>:<key>`）查询素材。未知类别、格式错误或查不到时返回 undefined。 */
export function getAssetByIdentifier(identifier: string): Asset | undefined {
  const ref = parseAssetRef(identifier)
  return ref ? getAsset(ref.kind, ref.key) : undefined
}

/**
 * 按类别与内容键查询素材信息；含退役条目，便于按旧引用回查。
 * 未知类别（运行时传入）、未知键或空键都返回 undefined，不抛错。
 */
export function getAsset(kind: AssetKind, key: string | number): Asset | undefined {
  const value = String(key)
  if (value === '') return undefined
  return indexes.get(kind)?.get(value)
}

/** 按游戏内对象标识反查目录条目；不同内容键可能共用同一个 gameId，因此返回列表。 */
export function getAssetByGameId(kind: AssetKind, gameId: string | number): readonly Asset[] {
  const value = String(gameId)
  if (value === '') return []
  return gameIdLists.get(kind)?.get(value) ?? []
}

export function getRole(key: string | number): Asset | undefined {
  return getAsset('role', key)
}

export function getJob(key: string | number): Asset | undefined {
  return getAsset('job', key)
}

export function getBuff(key: string | number): Asset | undefined {
  return getAsset('buff', key)
}

export function getAction(key: string | number): Asset | undefined {
  return getAsset('action', key)
}

export function getEntity(key: string | number): Asset | undefined {
  return getAsset('entity', key)
}

/** 列出某一类别里当前在用的素材；退役条目不进入列表。未知类别（运行时传入）返回空数组。 */
export function listAssets(kind: AssetKind): readonly Asset[] {
  return assetLists.get(kind) ?? []
}

const allAssets = Object.freeze(ASSET_KINDS.flatMap((kind) => assetLists.get(kind) ?? []))

/** 列出所有类别的在用素材，适合交给百科词条层生成基础词条。 */
export function listAllAssets(): readonly Asset[] {
  return allAssets
}
