import assert from 'node:assert/strict'
import test from 'node:test'
import type { Asset } from '@mmw-devs/xivstrat-reference'
import type { Entry, Paragraph } from '../src/index.ts'
import {
  compileEntries,
  createEntryIndex,
  paragraph,
  ref,
  text,
  validateEntries,
} from '../src/index.ts'

function makeEntry(
  id: string,
  body: readonly Paragraph[] = [],
  extra: { title?: string; asset?: Entry['asset'] } = {},
): Entry {
  return {
    id,
    title: extra.title ?? id,
    aliases: [],
    ...(extra.asset ? { asset: extra.asset } : {}),
    body,
    origin: 'authored',
  }
}

test('直接引用自己会形成循环引用', () => {
  const { issues } = compileEntries({
    assets: [],
    drafts: [
      {
        id: 'concept:self',
        title: '自我引用',
        body: [paragraph(ref('concept:self'))],
      },
    ],
  })
  const cycles = issues.filter((issue) => issue.code === 'cycle')
  assert.equal(cycles.length, 1)
  assert.match(cycles[0]?.message ?? '', /concept:self → concept:self/)
})

test('两个词条互相引用会报告一次循环，指向循环的其它词条不算新的循环', () => {
  const { issues } = compileEntries({
    assets: [],
    drafts: [
      { id: 'concept:a', title: 'A', body: [paragraph(ref('concept:b'))] },
      { id: 'concept:b', title: 'B', body: [paragraph(ref('concept:a'))] },
      { id: 'concept:c', title: 'C', body: [paragraph(ref('concept:a'))] },
    ],
  })
  const cycles = issues.filter((issue) => issue.code === 'cycle')
  assert.equal(cycles.length, 1)
  assert.match(cycles[0]?.message ?? '', /concept:a → concept:b → concept:a/)
})

test('共享目标的有向无环引用不会误报循环', () => {
  const { issues } = compileEntries({
    assets: [],
    drafts: [
      { id: 'concept:a', title: 'A', body: [paragraph(ref('concept:b'), ref('concept:c'))] },
      { id: 'concept:b', title: 'B', body: [paragraph(ref('concept:d'))] },
      { id: 'concept:c', title: 'C', body: [paragraph(ref('concept:d'))] },
      { id: 'concept:d', title: 'D', body: [paragraph(text('终点'))] },
    ],
  })
  assert.equal(issues.some((issue) => issue.code === 'cycle'), false)
  assert.equal(issues.some((issue) => issue.code === 'unresolved-ref'), false)
})

test('validateEntries 直接检查重复标识、空标题和未知素材', () => {
  const assets: Asset[] = [
    {
      kind: 'buff',
      key: '215520',
      gameId: '215520',
      name: '伤害降低',
      icons: ['icon.png'],
      icon: 'icon.png',
      status: 'active',
      iconStatus: 'ok',
      source: { type: 'legacy', ref: 'test' },
    },
  ]
  const entries: Entry[] = [
    makeEntry('dup', [paragraph(text('第一条'))]),
    makeEntry('dup', [paragraph(text('第二条'))]),
    makeEntry('', [paragraph(text('空标识'))], { title: '无名' }),
    makeEntry('empty-title', [paragraph(text('空标题'))], { title: '' }),
    makeEntry('unknown-asset', [paragraph(text('说明'))], {
      asset: { kind: 'buff', key: '999' },
    }),
  ]
  const issues = validateEntries(entries, assets)
  const codes = issues.map((issue) => issue.code)
  assert.ok(codes.includes('duplicate-id'))
  assert.ok(codes.includes('empty-id'))
  assert.ok(codes.includes('missing-title'))
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === 'unknown-asset' &&
        issue.entryId === 'unknown-asset' &&
        issue.target === 'buff:999',
    ),
  )
})

test('validateEntries 检查空的引用目标与错误的节点', () => {
  const entries: Entry[] = [
    makeEntry('concept:x', [[{ type: 'ref', target: '' }]]),
    makeEntry('concept:y', [[{ type: 'unknown' }]] as unknown as Paragraph[]),
  ]
  const issues = validateEntries(entries, [])
  assert.ok(issues.some((issue) => issue.code === 'invalid-ref'))
  assert.ok(issues.some((issue) => issue.code === 'invalid-node'))
})

test('createEntryIndex 按标识返回词条', () => {
  const entries = [
    makeEntry('concept:a', [paragraph(text('A'))]),
    makeEntry('concept:b', [paragraph(text('B'))]),
  ]
  const index = createEntryIndex(entries)
  assert.equal(index.get('concept:a')?.title, 'concept:a')
  assert.equal(index.get('concept:missing'), undefined)
  assert.equal(index.size, 2)
})
