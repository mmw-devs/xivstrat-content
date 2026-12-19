import type { AssetKind } from './types.ts'

const HASH_PATTERN = '[0-9a-f]{8,64}'

/** 新条目和已有条目的默认图标路径：`<类别>/<内容键>.webp`。 */
export function defaultIconPath(kind: AssetKind, key: string): string {
  return `${kind}/${key}.webp`
}

/** 内容变化后使用的新图标路径：`<类别>/<内容键>@<内容哈希>.webp`，用于避免覆盖已发布的旧图片。 */
export function versionedIconPath(kind: AssetKind, key: string, contentHash: string): string {
  if (!/^[0-9a-f]{8,64}$/u.test(contentHash)) {
    throw new TypeError('图标内容哈希必须是 8 到 64 位小写十六进制')
  }
  return `${kind}/${key}@${contentHash}.webp`
}

/** 判断图标相对路径是否是当前规范写法：未改图的默认路径，或改图后的版本化路径。 */
export function isStandardIconPath(kind: AssetKind, key: string, icon: string): boolean {
  if (icon === defaultIconPath(kind, key)) return true
  const prefix = `${kind}/${key}@`
  if (!icon.startsWith(prefix) || !icon.endsWith('.webp')) return false
  return new RegExp(`^${HASH_PATTERN}$`, 'u').test(icon.slice(prefix.length, -'.webp'.length))
}

/** 判断图标相对路径是否带有内容哈希（只对相对路径有意义）。 */
export function isVersionedIconPath(kind: AssetKind, key: string, icon: string): boolean {
  return isStandardIconPath(kind, key, icon) && icon !== defaultIconPath(kind, key)
}
