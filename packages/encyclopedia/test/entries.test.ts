import assert from 'node:assert/strict'
import test from 'node:test'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
import {
  authoredEntries,
  compileEntries,
  createEntryIndex,
  paragraph,
  ref,
  resolveBody,
  resolveParagraph,
  text,
} from '../src/index.ts'
import { buildEncyclopediaData } from '../scripts/build-data.ts'

const compiled = compileEntries({ assets: listAllAssets(), drafts: authoredEntries })
const index = createEntryIndex(compiled.entries)

test('M11S 相关真实词条已加入百科并全部可解析', () => {
  assert.deepEqual(
    compiled.issues.filter((issue) => issue.severity === 'error'),
    [],
  )
  assert.equal(compiled.entries.length, 150)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'authored').length, 22)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'catalog').length, 128)

  const requiredIds = [
    'buff:215020',
    'buff:215053',
    'buff:215057',
    'concept:damage-taken',
    'concept:physical-damage',
    'concept:magic-damage',
    'concept:mitigation',
    'concept:invulnerability',
    'concept:enmity',
    'concept:tankbuster',
    'concept:targeted-mechanic',
    'concept:bait',
    'concept:shared-damage',
    'concept:tower',
    'concept:cast-bar',
    'concept:enrage',
    'concept:line-aoe',
    'concept:ring-aoe',
    'concept:circle-aoe',
    'concept:spread',
    'concept:tether',
    'concept:knockback',
  ]
  for (const id of requiredIds) {
    const entry = index.get(id)
    assert.ok(entry, id)
    assert.notEqual(entry.title.trim(), '', id)
    assert.ok(resolveBody(entry.body, index), id)
  }

  assert.equal(index.get('concept:shared-damage')?.title, '分摊')
  assert.equal(index.get('concept:tower')?.title, '踩塔')
  assert.equal(index.get('concept:tankbuster')?.title, '死刑')
  assert.equal(index.get('concept:ring-aoe')?.aliases.includes('月环'), true)
  assert.equal(index.get('concept:circle-aoe')?.aliases.includes('钢铁'), true)
  assert.equal(index.get('concept:tower')?.aliases.includes('塔'), true)
  assert.equal(index.get('buff:215057')?.origin, 'authored')
})

test('正文引用解析：label 缺省取目标标题，目标不存在时返回 undefined', () => {
  const target = index.get('concept:shared-damage')
  assert.ok(target)
  assert.ok(resolveParagraph(paragraph(text('看'), ref('concept:shared-damage')), index))

  const resolvedDefault = resolveParagraph(
    paragraph(text('看'), ref('concept:shared-damage')),
    index,
  )
  assert.ok(resolvedDefault)
  assert.equal(resolvedDefault[0]?.type, 'text')
  const refNode = resolvedDefault[1]
  assert.ok(refNode && refNode.type === 'ref')
  assert.equal(refNode.label, '分摊')
  assert.equal(refNode.target.id, 'concept:shared-damage')

  const resolvedLabel = resolveParagraph(paragraph(ref('concept:shared-damage', '集合')), index)
  assert.ok(resolvedLabel?.[0] && resolvedLabel[0].type === 'ref')
  assert.equal(resolvedLabel[0].label, '集合')

  assert.equal(resolveParagraph(paragraph(ref('concept:missing')), index), undefined)
  assert.equal(
    resolveParagraph(paragraph(text('a'), ref('concept:missing'), text('b')), index),
    undefined,
  )
})

test('编译后的数据形态可直接序列化给渲染器消费', () => {
  const { data, errors } = buildEncyclopediaData()
  assert.deepEqual(errors, [])
  assert.equal(data.formatVersion, 1)
  assert.equal(data.generator, 'packages/encyclopedia/scripts/build-data.ts')
  assert.equal(data.entries.length, 150)
  const roundTrip = JSON.parse(JSON.stringify(data))
  assert.equal(roundTrip.entries.length, 150)
  const shared = roundTrip.entries.find((entry: { id: string }) => entry.id === 'concept:shared-damage')
  assert.equal(shared?.body[0][0].type, 'text')
  assert.ok(
    roundTrip.entries.some(
      (entry: { body: readonly (readonly { type: string; target?: string }[])[] }) =>
        entry.body.some((p) => p.some((n) => n.type === 'ref' && n.target === 'concept:damage-taken')),
    ),
  )
})
