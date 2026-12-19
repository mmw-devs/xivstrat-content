/** 旧项目与默认预览使用的图片站点根地址。 */
export const DEFAULT_ASSET_BASE_URL = 'https://cos.xivstrat.cn'

/**
 * 把素材记录里的相对路径拼成可访问的图片地址。
 * 已经写成完整 URL 的素材会原样返回；baseUrl 是图片站点根地址，例如 https://cos.xivstrat.cn。
 */
export function resolveAssetUrl(src: string, baseUrl: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return new URL(src, normalizedBase).href
}
