export type AssetKind = 'role' | 'job' | 'buff' | 'action' | 'entity' | 'indicator'

export const ASSET_STATUSES = ['active', 'retired'] as const
export type AssetStatus = (typeof ASSET_STATUSES)[number]

export const ICON_STATUSES = ['ok', 'placeholder'] as const
export type IconStatus = (typeof ICON_STATUSES)[number]

export const ASSET_SOURCE_TYPES = ['game-data', 'patch-note', 'manual', 'legacy'] as const
export type AssetSourceType = (typeof ASSET_SOURCE_TYPES)[number]

/** 内容键规范：小写字母、数字与连字符，首尾不能是连字符。 */
export const ASSET_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

export interface AssetSource {
  readonly type: AssetSourceType
  /** 证据位置：数据表/补丁页/截图路径/旧项目文件等，能让人复核。 */
  readonly ref: string
  /** 对应的游戏版本或补丁版本，可省略。 */
  readonly patch?: string
}

export interface AssetRecord {
  /** 内容键：目录内稳定、唯一的定位与引用骨架，也是数据文件名；非游戏素材同样必有。 */
  readonly key: string
  /** 游戏内对象标识（原 id）。只有从游戏提取的素材才有；保持字符串与前导零，不保证唯一。 */
  readonly gameId?: string
  /** 显示名。少数图标选择器在旧项目里刻意不显示名称，此处为空串。 */
  readonly name: string
  /** 图标路径（相对于图片基础地址）或完整的图片 URL。 */
  readonly icons: readonly string[]
  readonly description?: string
  readonly nameVariant?: string
  /** 数据迁移时需要保留的说明。 */
  readonly notes?: string
  /** active 参与列表、预览与百科基础词条；retired 仅保留用于历史查询。 */
  readonly status: AssetStatus
  /** ok 或 placeholder；是否占位由这个字段明确声明，不再从备注猜测。 */
  readonly iconStatus: IconStatus
  readonly source: AssetSource
  /** 退役后的替代条目，格式 `<类别>:<key>`。 */
  readonly replacedBy?: string
}

export interface Asset extends AssetRecord {
  readonly kind: AssetKind
  /** 等价于 icons[0]，方便只需要单张图标的调用方使用。 */
  readonly icon: string
}

/** 素材的规范引用格式：类别 + 冒号 + 内容键，例如 buff:215520。 */
export interface AssetRef {
  readonly kind: AssetKind
  readonly key: string
}
