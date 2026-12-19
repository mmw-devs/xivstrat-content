import assert from 'node:assert/strict'
import test from 'node:test'
import type { Asset } from '@mmw-devs/xivstrat-reference'
import type { EntryDraft } from '../src/index.ts'
import {
  compileEntries,
  createEntryIndex,
  paragraph,
  ref,
  text,
} from '../src/index.ts'

function makeAsset(input: {
  kind: Asset['kind']
  key: string
  gameId?: string
  name: string
  description?: string
}): Asset {
  return {
    kind: input.kind,
    key: input.key,
    ...(input.gameId === undefined ? {} : { gameId: input.gameId }),
    name: input.name,
    icons: ['icon.png'],
    icon: 'icon.png',
    status: 'active',
    iconStatus: 'ok',
    source: { type: 'legacy', ref: 'test' },
    ...(input.description === undefined ? {} : { description: input.description }),
  }
}

const assets: Asset[] = [
  makeAsset({
    kind: 'buff',
    key: '215520',
    gameId: '215520',
    name: '伤害降低',
    description: '攻击所造成的伤害降低',
  }),
  makeAsset({ kind: 'job', key: 'pld', gameId: 'PLD', name: '骑士' }),
  makeAsset({ kind: 'role', key: 'boss', name: '' }),
  makeAsset({ kind: 'entity', key: '061712', gameId: '061712', name: '' }),
]

test('素材目录自动生成基础词条，跳过名称为空的素材', () => {
  const { entries, issues } = compileEntries({ assets })
  assert.deepEqual(issues, [])
  assert.equal(entries.length, 2)

  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.deepEqual(buff, {
    id: 'buff:215520',
    title: '伤害降低',
    aliases: [],
    asset: { kind: 'buff', key: '215520' },
    body: [[{ type: 'text', text: '攻击所造成的伤害降低' }]],
    origin: 'catalog',
  })

  const job = entries.find((entry) => entry.id === 'job:pld')
  assert.equal(job?.title, '骑士')
  assert.deepEqual(job?.body, [])
  assert.equal(entries.some((entry) => entry.id === 'role:boss'), false)
  assert.equal(entries.some((entry) => entry.id === 'entity:061712'), false)
})

test('手工词条可以补充已有词条、关联素材并引用其他词条', () => {
  const drafts: EntryDraft[] = [
    {
      id: 'buff:215520',
      aliases: ['伤害下降', '伤害下降'],
      body: [
        paragraph(text('这个效果会降低'), ref('concept:damage-formula', '伤害计算'), text('的结果。')),
      ],
    },
    {
      id: 'concept:damage-formula',
      title: '伤害计算',
      body: [paragraph(text('伤害由攻击力与倍率共同决定。'))],
    },
    {
      id: 'entity:061712',
      title: '测试敌人',
      body: [paragraph(text('测试用说明。'))],
    },
  ]

  const { entries, issues } = compileEntries({ assets, drafts })
  assert.deepEqual(issues, [])
  assert.equal(entries.length, 4)

  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.equal(buff?.title, '伤害降低')
  assert.equal(buff?.origin, 'authored')
  assert.deepEqual(buff?.aliases, ['伤害下降'])
  assert.deepEqual(buff?.body, [
    [
      { type: 'text', text: '这个效果会降低' },
      { type: 'ref', target: 'concept:damage-formula', label: '伤害计算' },
      { type: 'text', text: '的结果。' },
    ],
  ])

  const entity = entries.find((entry) => entry.id === 'entity:061712')
  assert.deepEqual(entity?.asset, { kind: 'entity', key: '061712' })
  assert.equal(entity?.origin, 'authored')

  const index = createEntryIndex(entries)
  assert.equal(index.get('concept:damage-formula')?.title, '伤害计算')
  assert.equal(index.get('buff:215520')?.id, 'buff:215520')
})

test('只补充别名或标题时保留基础正文', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [{ id: 'buff:215520', title: '伤害降低（测试）', aliases: ['减伤'] }],
  })
  assert.deepEqual(issues, [])
  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.equal(buff?.title, '伤害降低（测试）')
  assert.deepEqual(buff?.body, [[{ type: 'text', text: '攻击所造成的伤害降低' }]])
  assert.equal(buff?.origin, 'authored')
})

test('重复的手工词条标识只保留第一条并报告错误', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: 'concept:x', title: '先', body: [paragraph(text('甲'))] },
      { id: 'concept:x', title: '后', body: [paragraph(text('乙'))] },
    ],
  })
  assert.equal(entries.filter((entry) => entry.id === 'concept:x').length, 1)
  assert.equal(entries.find((entry) => entry.id === 'concept:x')?.title, '先')
  assert.ok(
    issues.some((issue) => issue.code === 'duplicate-id' && issue.entryId === 'concept:x'),
  )
})

test('缺少标题、未知素材或素材与标识不一致的草稿会被拒绝', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: 'concept:no-title', body: [paragraph(text('没有标题'))] },
      {
        id: 'concept:unknown-asset',
        title: '未知素材',
        asset: { kind: 'buff', key: '999' },
        body: [paragraph(text('说明'))],
      },
      {
        id: 'buff:215520',
        title: '错配素材',
        asset: { kind: 'job', key: 'pld' },
        body: [paragraph(text('说明'))],
      },
    ],
  })

  assert.ok(
    issues.some((issue) => issue.code === 'missing-title' && issue.entryId === 'concept:no-title'),
  )
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === 'unknown-asset' &&
        issue.entryId === 'concept:unknown-asset' &&
        issue.target === 'buff:999',
    ),
  )
  assert.ok(
    issues.some((issue) => issue.code === 'asset-mismatch' && issue.entryId === 'buff:215520'),
  )
  assert.equal(entries.some((entry) => entry.id === 'concept:no-title'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:unknown-asset'), false)
  // 错配的草稿被拒绝后，素材目录生成的基础词条仍然保留
  assert.equal(entries.find((entry) => entry.id === 'buff:215520')?.title, '伤害降低')
  assert.equal(entries.find((entry) => entry.id === 'buff:215520')?.origin, 'catalog')
})

test('空的标识、正文节点结构错误会被报告', () => {
  const badBody = '不是数组' as unknown as EntryDraft['body']
  const unknownNode = [
    [{ type: 'unknown', value: 'x' }],
  ] as unknown as EntryDraft['body']
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: '', title: '空标识', body: [paragraph(text('说明'))] },
      { id: 'concept:empty-text', title: '空文本', body: [[{ type: 'text', text: '' }]] },
      { id: 'concept:empty-ref', title: '空引用', body: [[{ type: 'ref', target: '' }]] },
      { id: 'concept:bad-node', title: '未知节点', body: unknownNode },
      { id: 'concept:bad-body', title: '坏正文', body: badBody },
    ],
  })

  const codes = issues.map((issue) => issue.code)
  assert.ok(codes.includes('empty-id'))
  assert.ok(codes.includes('empty-text'))
  assert.ok(codes.includes('invalid-ref'))
  assert.ok(codes.includes('invalid-node'))
  assert.equal(entries.some((entry) => entry.id === 'concept:empty-text'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:empty-ref'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:bad-node'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:bad-body'), false)
})

test('引用不存在的词条会报告未解析引用，但词条本体仍保留', () => {
  const { entries, issues } = compileEntries({
    assets: [],
    drafts: [
      {
        id: 'concept:x',
        title: 'X',
        body: [paragraph(ref('concept:missing'))],
      },
    ],
  })
  assert.equal(entries.length, 1)
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === 'unresolved-ref' &&
        issue.entryId === 'concept:x' &&
        issue.target === 'concept:missing',
    ),
  )
})
