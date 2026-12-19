import { ASSET_KINDS } from './kinds.ts'
import { createCatalog } from './core.ts'
import type { Asset, AssetKind, AssetRecord } from './types.ts'

export const REGISTRY_FORMAT_VERSION = 1
export const REGISTRY_PACKAGE_NAME = '@mmw-devs/xivstrat-reference'

export interface RegistryData {
  readonly formatVersion: typeof REGISTRY_FORMAT_VERSION
  readonly package: typeof REGISTRY_PACKAGE_NAME
  /** 发布包版本；每个 npm 版本和对应 GitHub 发布资产都带有同一版本号。 */
  readonly version: string
  /** 全部素材（含 retired），按类别固定顺序、内容键排序。 */
  readonly assets: readonly Asset[]
}

/** 从原始记录生成带版本号的目录快照；与 release 记录及 npm 包里的 registry.json 使用同一结构。 */
export function buildRegistry(
  version: string,
  rawRecordsByKind: Readonly<Record<AssetKind, readonly AssetRecord[]>>,
): RegistryData {
  const catalog = createCatalog(rawRecordsByKind)
  const assets: Asset[] = []
  for (const kind of ASSET_KINDS) {
    const records = [...(rawRecordsByKind[kind] ?? [])].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    for (const record of records) {
      const asset = catalog.getAsset(kind, record.key)
      if (asset) assets.push(asset)
    }
  }
  return {
    formatVersion: REGISTRY_FORMAT_VERSION,
    package: REGISTRY_PACKAGE_NAME,
    version,
    assets: Object.freeze(assets),
  }
}
