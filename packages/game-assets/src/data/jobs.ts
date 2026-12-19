import type { AssetRecord } from '../types.ts'

/**
 * 旧项目的职业选择器（src/components/JobIcon.astro）。
 * 21 个战斗职业与 6 个职能分组共用同一张表，分组项名称是 T/H/D/近战/远敏/法系。
 */
export const jobRecords = [
  { id: 'PLD', name: '骑士', icons: ['pixi/job/PLD.png'] },
  { id: 'WAR', name: '战士', icons: ['pixi/job/WAR.png'] },
  { id: 'DRK', name: '暗骑', icons: ['pixi/job/DRK.png'] },
  { id: 'GNB', name: '绝枪', icons: ['pixi/job/GNB.png'] },
  { id: 'WHM', name: '白魔', icons: ['pixi/job/WHM.png'] },
  { id: 'SCH', name: '学者', icons: ['pixi/job/SCH.png'] },
  { id: 'AST', name: '占星', icons: ['pixi/job/AST.png'] },
  { id: 'SGE', name: '贤者', icons: ['pixi/job/SGE.png'] },
  { id: 'MNK', name: '武僧', icons: ['pixi/job/MNK.png'] },
  { id: 'DRG', name: '龙骑', icons: ['pixi/job/DRG.png'] },
  { id: 'NIN', name: '忍者', icons: ['pixi/job/NIN.png'] },
  { id: 'SAM', name: '武士', icons: ['pixi/job/SAM.png'] },
  { id: 'RPR', name: '钐镰', icons: ['pixi/job/RPR.png'] },
  { id: 'VPR', name: '蝰蛇', icons: ['pixi/job/VPR.png'] },
  { id: 'BRD', name: '诗人', icons: ['pixi/job/BRD.png'] },
  { id: 'MCH', name: '机工', icons: ['pixi/job/MCH.png'] },
  { id: 'DNC', name: '舞者', icons: ['pixi/job/DNC.png'] },
  { id: 'BLM', name: '黑魔', icons: ['pixi/job/BLM.png'] },
  { id: 'SMN', name: '召唤', icons: ['pixi/job/SMN.png'] },
  { id: 'RDM', name: '赤魔', icons: ['pixi/job/RDM.png'] },
  { id: 'PCT', name: '画家', icons: ['pixi/job/PCT.png'] },
  { id: 'tank', name: 'T', icons: ['pixi/job/TANK.png'] },
  { id: 'healer', name: 'H', icons: ['pixi/job/HEALER.png'] },
  { id: 'dps', name: 'D', icons: ['pixi/job/DPS.png'] },
  { id: 'melee', name: '近战', icons: ['pixi/job/MELEE.png'] },
  { id: 'ranged', name: '远敏', icons: ['pixi/job/RANGED.png'] },
  { id: 'magic', name: '法系', icons: ['pixi/job/MAGIC.png'] },
] as const satisfies readonly AssetRecord[]

export type JobId = (typeof jobRecords)[number]['id']
