import type { AssetRecord } from '../types.ts'

/**
 * 旧项目里作为图标直接引用的敌人。原项目没有记录这两个敌人的名称，故名称留空。
 * 编号补足六位；`boss`、`enemy_level1` 两个角色选择器复用了同样的图标。
 */
export const entityRecords = [
  { id: '061712', name: '', icons: ['pixi/enemy/061712.png'] },
  { id: '061707', name: '', icons: ['pixi/enemy/061707.png'] },
] as const satisfies readonly AssetRecord[]

export type EntityId = (typeof entityRecords)[number]['id']
