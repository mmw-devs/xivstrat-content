import type { AssetRecord } from '../types.ts'

/**
 * 旧项目只在极限技组件里记录了技能图标（src/components/action/LimitBreak.astro）。
 * 其它技能在旧页面里只以文本名称出现，没有图标与 ID 的对应关系，因此尚未收入。
 */
export const actionRecords = [
  { id: '31399', name: '极限技', icons: ['action/31399.webp'] },
] as const satisfies readonly AssetRecord[]

export type ActionId = (typeof actionRecords)[number]['id']
