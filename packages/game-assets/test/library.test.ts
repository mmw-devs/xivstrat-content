import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASSET_KINDS,
  formatAssetId,
  getAction,
  getAsset,
  getAssetByIdentifier,
  getBuff,
  getEntity,
  getJob,
  getRole,
  isAssetKind,
  listAllAssets,
  listAssets,
  parseAssetId,
  resolveAssetUrl,
} from '../src/index.ts'

test('角色选择器：基础、组合与敌人图标', () => {
  const any = getRole('any')
  assert.equal(any?.kind, 'role')
  assert.equal(any?.name, '任一角色')
  assert.equal(any?.icon, 'pixi/role/any.png')
  assert.deepEqual(any?.icons, ['pixi/role/any.png'])

  const combined = getRole('tank|healer')
  assert.equal(combined?.name, 'T/H')
  assert.deepEqual(combined?.icons, ['pixi/role/tank.png', 'pixi/role/healer.png'])
  assert.equal(combined?.icon, 'pixi/role/tank.png')

  assert.equal(getRole('boss')?.icon, 'pixi/enemy/061712.png')
  assert.equal(getRole('boss')?.name, '')
  assert.equal(listAssets('role').length, 17)
})

test('职业与职能分组', () => {
  assert.equal(getJob('PLD')?.name, '骑士')
  assert.equal(getJob('PLD')?.icon, 'pixi/job/PLD.png')
  assert.equal(getJob('tank')?.name, 'T')
  assert.equal(getJob('tank')?.icon, 'pixi/job/TANK.png')
  assert.equal(getJob('magic')?.icon, 'pixi/job/MAGIC.png')
  assert.equal(listAssets('job').length, 27)
})

test('状态完整条目与按层切换的图标', () => {
  const damageDown = getBuff(215520)
  assert.equal(damageDown?.name, '伤害降低')
  assert.equal(damageDown?.description, '攻击所造成的伤害降低')
  assert.equal(damageDown?.icon, 'buff/215520.webp')

  assert.equal(getBuff(215519)?.icon, 'buff/215519.webp')
  assert.equal(getBuff(217061)?.icon, 'buff/217061.webp')
  assert.equal(getBuff(217061)?.name, '伤害提高')
  assert.equal(getBuff('215067')?.icon, 'buff/215067.webp')
  assert.equal(getBuff('219941')?.icon, 'buff/219941.webp')
})

test('副本专属状态的名称、说明、配色与临时图标', () => {
  assert.equal(getBuff(214281)?.name, '音频炸弹 α')
  assert.equal(getBuff(214281)?.nameVariant, 'amber')
  assert.equal(getBuff(214282)?.name, '音频炸弹 β')
  assert.equal(getBuff(214282)?.nameVariant, 'indigo')

  assert.equal(getBuff(214261)?.name, '荆棘生死战 II')
  assert.equal(getBuff(214261)?.description, '身体被荆棘连接，体力逐渐流失')
  assert.equal(getBuff(214263)?.description, '身体被荆棘连接，体力严重流失')
  assert.equal(getBuff(219486)?.name, '生气猫')
  assert.equal(getBuff(215370)?.name, '无法使用传送装置')

  const placeholder = getBuff(214152)
  assert.equal(
    placeholder?.icon,
    'https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png',
  )
  assert.match(placeholder?.notes ?? '', /待更新/)
})

test('技能与敌人', () => {
  assert.equal(getAction(31399)?.name, '极限技')
  assert.equal(getAction(31399)?.icon, 'action/31399.webp')
  assert.equal(getEntity('061712')?.icon, 'pixi/enemy/061712.png')
  assert.equal(getEntity('061707')?.icon, 'pixi/enemy/061707.png')
  assert.equal(listAssets('action').length, 1)
  assert.equal(listAssets('entity').length, 2)
})

test('按类别查询、缺失项与总数', () => {
  assert.equal(getAsset('buff', '215520')?.id, '215520')
  assert.equal(getAsset('job', 'PLD')?.id, 'PLD')
  assert.equal(getRole('不存在'), undefined)
  assert.equal(getBuff(999999), undefined)
  assert.equal(listAssets('buff').length, 52)
  assert.equal(listAssets('role').length + listAssets('job').length, 44)
  assert.equal(listAllAssets().length, 99)
})

test('图片地址解析', () => {
  assert.equal(resolveAssetUrl('buff/215520.webp', 'https://cos.xivstrat.cn'), 'https://cos.xivstrat.cn/buff/215520.webp')
  assert.equal(resolveAssetUrl('pixi/job/PLD.png', 'https://cos.xivstrat.cn/'), 'https://cos.xivstrat.cn/pixi/job/PLD.png')
  assert.equal(
    resolveAssetUrl('https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png', 'https://cos.xivstrat.cn'),
    'https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png',
  )
})

test('规范标识：kind:id 的生成与解析', () => {
  assert.deepEqual(ASSET_KINDS, ['role', 'job', 'buff', 'action', 'entity'])
  assert.equal(formatAssetId('buff', 215520), 'buff:215520')
  assert.equal(formatAssetId('entity', '061712'), 'entity:061712')
  assert.deepEqual(parseAssetId('buff:215520'), { kind: 'buff', id: '215520' })
  assert.deepEqual(parseAssetId('entity:061712'), { kind: 'entity', id: '061712' })
  assert.equal(parseAssetId('unknown:1'), undefined)
  assert.equal(parseAssetId('buff:'), undefined)
  assert.equal(parseAssetId(':215520'), undefined)
  assert.equal(parseAssetId('215520'), undefined)
  assert.equal(parseAssetId('buff:215 520'), undefined)

  assert.equal(isAssetKind('buff'), true)
  assert.equal(isAssetKind('unknown'), false)
  assert.equal(isAssetKind(null), false)

  assert.equal(getAssetByIdentifier('buff:215520')?.name, '伤害降低')
  assert.equal(getAssetByIdentifier('unknown:1'), undefined)
  assert.equal(getAssetByIdentifier('buff:999999'), undefined)
  assert.equal(getAssetByIdentifier('not-an-identifier'), undefined)
})

test('未知类别、空标识与缺失条目的统一返回约定', () => {
  assert.equal(getAsset('unknown' as never, '215520'), undefined)
  assert.equal(getAsset('buff', ''), undefined)
  assert.equal(getAsset('buff', '999999'), undefined)
  assert.equal(getRole('不存在'), undefined)
  assert.deepEqual(listAssets('unknown' as never), [])
  assert.throws(() => formatAssetId('unknown' as never, 1), /未知的素材类别/)
  assert.throws(() => formatAssetId('buff', ''), /不能为空/)
})
