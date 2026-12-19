export type AssetKind = 'role' | 'job' | 'buff' | 'action' | 'entity'

export interface AssetRecord {
  /** 稳定标识。状态与技能是游戏 ID，角色与职业是项目内的键名。 */
  readonly id: string
  /** 显示名。少数图标选择器在旧项目里刻意不显示名称，此处为空串。 */
  readonly name: string
  /** 图标路径（相对于图片基础地址）或完整的图片 URL。 */
  readonly icons: readonly string[]
  readonly description?: string
  readonly nameVariant?: string
  /** 数据迁移时需要保留的说明，例如图标尚未替换。 */
  readonly notes?: string
}

export interface Asset extends AssetRecord {
  readonly kind: AssetKind
  /** 等价于 icons[0]，方便只需要单张图标的调用方使用。 */
  readonly icon: string
}

/** 素材的规范引用格式：类别 + 冒号 + 标识，例如 buff:215520。 */
export interface AssetRef {
  readonly kind: AssetKind
  readonly id: string
}
