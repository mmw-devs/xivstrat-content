import type { AssetRecord } from '../types.ts'

/**
 * 旧项目的角色选择器（src/components/RoleIcon.astro 与 src/pixi/role.ts）。
 * 组合项用两个图标拼在一起，名称形如 T/H。
 */
export const roleRecords = [
  { id: 'any', name: '任一角色', icons: ['pixi/role/any.png'] },
  { id: 'all', name: '全员', icons: ['pixi/role/all.png'] },
  { id: 'tank', name: 'T', icons: ['pixi/role/tank.png'] },
  { id: 'healer', name: 'H', icons: ['pixi/role/healer.png'] },
  { id: 'dps', name: 'D', icons: ['pixi/role/dps.png'] },
  { id: 'melee', name: '近战', icons: ['pixi/role/melee.png'] },
  { id: 'ranged', name: '远敏', icons: ['pixi/role/ranged.png'] },
  { id: 'magic', name: '法系', icons: ['pixi/role/magic.png'] },
  { id: 'ranged_magic', name: '远程', icons: ['pixi/role/ranged_magic.png'] },
  { id: 'boss', name: '', icons: ['pixi/enemy/061712.png'] },
  { id: 'enemy_level1', name: '', icons: ['pixi/enemy/061707.png'] },
  {
    id: 'tank|healer',
    name: 'T/H',
    icons: ['pixi/role/tank.png', 'pixi/role/healer.png'],
  },
  {
    id: 'healer|tank',
    name: 'H/T',
    icons: ['pixi/role/healer.png', 'pixi/role/tank.png'],
  },
  {
    id: 'tank|dps',
    name: 'T/D',
    icons: ['pixi/role/tank.png', 'pixi/role/dps.png'],
  },
  {
    id: 'dps|tank',
    name: 'D/T',
    icons: ['pixi/role/dps.png', 'pixi/role/tank.png'],
  },
  {
    id: 'healer|dps',
    name: 'H/D',
    icons: ['pixi/role/healer.png', 'pixi/role/dps.png'],
  },
  {
    id: 'dps|healer',
    name: 'D/H',
    icons: ['pixi/role/dps.png', 'pixi/role/healer.png'],
  },
] as const satisfies readonly AssetRecord[]

export type RoleId = (typeof roleRecords)[number]['id']
