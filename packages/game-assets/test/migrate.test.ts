import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MIGRATION_FORMAT_VERSION,
  createMigrator,
  proposeMigration,
  validateMigrationManifests,
  validateReleaseMigration,
} from '../src/migrate.ts'
import type { MigrationEntry, MigrationManifest } from '../src/migrate.ts'
import type { Asset, AssetKind } from '../src/types.ts'

function asset(kind: AssetKind, key: string, overrides: Partial<Asset> = {}): Asset {
  const icons = overrides.icons ?? [`${kind}/${key}.webp`]
  return {
    kind,
    key,
    name: key,
    icons,
    icon: icons[0] as string,
    status: 'active',
    iconStatus: 'ok',
    source: { type: 'manual', ref: 'test' },
    ...overrides,
  }
}

function manifest(
  fromVersion: string | null,
  toVersion: string,
  entries: MigrationEntry[] = [],
): MigrationManifest {
  return { formatVersion: MIGRATION_FORMAT_VERSION, fromVersion, toVersion, entries }
}

function entry(
  from: string,
  to: string[],
  changeType: MigrationEntry['changeType'],
  autoRewritable: boolean,
  note = '测试迁移说明',
): MigrationEntry {
  return { from, to, changeType, autoRewritable, note }
}

test('删除旧键但同类别同 gameId 唯一匹配时生成自动 rename', () => {
  const previous = [asset('buff', 'old', { gameId: '1001' })]
  const next = [asset('buff', 'renamed', { gameId: '1001' })]
  const proposal = proposeMigration(previous, next)
  assert.deepEqual(proposal.errors, [])
  assert.equal(proposal.entries.length, 1)
  assert.equal(proposal.entries[0]?.from, 'buff:old')
  assert.deepEqual(proposal.entries[0]?.to, ['buff:renamed'])
  assert.equal(proposal.entries[0]?.changeType, 'rename')
  assert.equal(proposal.entries[0]?.autoRewritable, true)
  assert.deepEqual(validateReleaseMigration(previous, next, manifest('1.0.0', '1.1.0', proposal.entries)), [])
})

test('replacedBy 指向下一版本的新键时生成自动 replace', () => {
  const previous = [asset('role', 'old', { replacedBy: 'role:new' })]
  const next = [asset('role', 'new')]
  const proposal = proposeMigration(previous, next)
  assert.deepEqual(proposal.errors, [])
  assert.equal(proposal.entries[0]?.changeType, 'replace')
  assert.deepEqual(proposal.entries[0]?.to, ['role:new'])
  assert.equal(proposal.entries[0]?.autoRewritable, true)
})

test('多个旧引用合并到同一新引用时标记 merge 且可自动改写，仍逐条报告', () => {
  const previous = [
    asset('buff', 'a', { replacedBy: 'buff:merged' }),
    asset('buff', 'b', { replacedBy: 'buff:merged' }),
  ]
  const next = [asset('buff', 'merged')]
  const proposal = proposeMigration(previous, next)
  assert.deepEqual(proposal.errors, [])
  assert.equal(proposal.entries.length, 2)
  assert.ok(proposal.entries.every((item) => item.changeType === 'merge' && item.autoRewritable))
  assert.ok(proposal.entries.every((item) => item.to[0] === 'buff:merged'))

  const migrator = createMigrator(
    [manifest(null, '1.0.0', [entry('buff:a', ['buff:merged'], 'merge', true)]), manifest('1.0.0', '2.0.0', proposal.entries)],
    '2.0.0',
  )
  const result = migrator.migrateRefs(['buff:a', 'buff:b'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['buff:merged', 'buff:merged'])
  assert.equal(result.changes.length, 2)
  assert.deepEqual(result.changes.map((change) => change.originalRef), ['buff:a', 'buff:b'])
  assert.ok(result.changes.every((change) => change.changeType === 'merge' && change.finalRef === 'buff:merged'))
})

test('拆分成多个目标必须手工说明，迁移器保持原引用并报告 manual-required', () => {
  const previous = [asset('buff', 'a')]
  const next = [asset('buff', 'a-1'), asset('buff', 'a-2')]
  assert.ok(proposeMigration(previous, next).errors.length > 0)
  const manual = [entry('buff:a', ['buff:a-1', 'buff:a-2'], 'split', false, '拆成两个新效果')]
  const proposal = proposeMigration(previous, next, manual)
  assert.deepEqual(proposal.errors, [])
  assert.deepEqual(validateReleaseMigration(previous, next, manifest('1.0.0', '2.0.0', proposal.entries)), [])

  const migrator = createMigrator(
    [manifest(null, '1.0.0'), manifest('1.0.0', '2.0.0', proposal.entries)],
    '2.0.0',
  )
  const result = migrator.migrateRefs(['buff:a', 'buff:unknown'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['buff:a', 'buff:unknown'])
  assert.equal(result.changes.length, 0)
  assert.equal(result.issues.length, 1)
  assert.equal(result.issues[0]?.code, 'manual-required')
  assert.match(result.issues[0]?.message ?? '', /buff:a-1/u)
  assert.match(result.issues[0]?.message ?? '', /buff:a-2/u)
})

test('同键名称或 gameId 变化需要 semantic-change 人工说明，引用本身保持有效', () => {
  const previous = [asset('action', 'a', { gameId: '1', name: '旧名' })]
  const next = [asset('action', 'a', { gameId: '1', name: '新名' })]
  assert.equal(proposeMigration(previous, next).errors.length, 1)
  const manual = [entry('action:a', ['action:a'], 'semantic-change', false, '官方改名')]
  const proposal = proposeMigration(previous, next, manual)
  assert.deepEqual(proposal.errors, [])
  assert.deepEqual(validateReleaseMigration(previous, next, manifest('1.0.0', '1.1.0', proposal.entries)), [])

  const migrator = createMigrator(
    [manifest(null, '1.0.0'), manifest('1.0.0', '1.1.0', proposal.entries)],
    '1.1.0',
  )
  const result = migrator.migrateRefs(['action:a'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['action:a'])
  assert.deepEqual(result.issues, [])
})

test('退役条目需要手工说明，迁移时保持原引用并报告', () => {
  const previous = [asset('action', 'a')]
  const next: Asset[] = []
  assert.ok(proposeMigration(previous, next).errors.length > 0)
  const manual = [entry('action:a', [], 'retire', false, '效果已删除')]
  const proposal = proposeMigration(previous, next, manual)
  assert.deepEqual(proposal.errors, [])
  const migrator = createMigrator(
    [manifest(null, '1.0.0'), manifest('1.0.0', '2.0.0', proposal.entries)],
    '2.0.0',
  )
  const result = migrator.migrateRefs(['action:a'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['action:a'])
  assert.equal(result.issues[0]?.code, 'manual-required')
  assert.match(result.issues[0]?.message ?? '', /退役/u)
})

test('多版本链式迁移按顺序改写并报告原引用与最终引用；同版本幂等', () => {
  const manifests = [
    manifest(null, '1.0.0'),
    manifest('1.0.0', '1.1.0', [entry('buff:a', ['buff:b'], 'rename', true)]),
    manifest('1.1.0', '2.0.0', [entry('buff:b', ['buff:c'], 'replace', true)]),
  ]
  const migrator = createMigrator(manifests, '2.0.0')
  const result = migrator.migrateRefs(['buff:a', 'buff:keep'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['buff:c', 'buff:keep'])
  assert.equal(result.changes.length, 2)
  assert.equal(result.changes[0]?.from, 'buff:a')
  assert.equal(result.changes[0]?.to, 'buff:b')
  assert.equal(result.changes[0]?.originalRef, 'buff:a')
  assert.equal(result.changes[0]?.finalRef, 'buff:c')
  assert.equal(result.changes[1]?.from, 'buff:b')
  assert.equal(result.changes[1]?.to, 'buff:c')
  assert.deepEqual(result.issues, [])

  const noop = migrator.migrateRefs(['buff:c'], { fromVersion: '2.0.0' })
  assert.deepEqual(noop, { refs: ['buff:c'], changes: [], issues: [] })
  const backwards = migrator.migrateRefs(['buff:c'], { fromVersion: '2.0.0', toVersion: '1.0.0' })
  assert.deepEqual(backwards.refs, ['buff:c'])
  assert.equal(backwards.issues[0]?.code, 'no-path')
  const unknown = migrator.migrateRefs(['buff:c'], { fromVersion: '0.9.0' })
  assert.equal(unknown.issues[0]?.code, 'unknown-version')
  const invalid = migrator.migrateRefs(['not-a-ref'], { fromVersion: '1.0.0' })
  assert.deepEqual(invalid.refs, ['not-a-ref'])
  assert.equal(invalid.issues[0]?.code, 'invalid-ref')
})

test('migrateJson 只改写命中迁移的字符串引用，保留其他字符串并返回 JSON 路径', () => {
  const manifests = [
    manifest(null, '1.0.0'),
    manifest('1.0.0', '2.0.0', [
      entry('buff:a', ['buff:b'], 'rename', true),
      entry('role:split', ['role:x', 'role:y'], 'split', false, '拆分'),
    ]),
  ]
  const migrator = createMigrator(manifests, '2.0.0')
  const input = {
    steps: [{ buff: 'buff:a', note: 'buff:a 的旧说明', slot: '1', keep: 'not-a-ref' }],
    plain: 'role:split',
  }
  const snapshot = structuredClone(input)
  const result = migrator.migrateJson(input, { fromVersion: '1.0.0' })
  assert.deepEqual(input, snapshot)
  assert.deepEqual(result.value, {
    steps: [{ buff: 'buff:b', note: 'buff:a 的旧说明', slot: '1', keep: 'not-a-ref' }],
    plain: 'role:split',
  })
  assert.equal(result.changes.length, 1)
  assert.equal(result.changes[0]?.path, '$.steps[0].buff')
  assert.equal(result.changes[0]?.from, 'buff:a')
  assert.equal(result.changes[0]?.to, 'buff:b')
  assert.equal(result.issues.length, 1)
  assert.equal(result.issues[0]?.code, 'manual-required')
  assert.equal(result.issues[0]?.path, '$.plain')
})

test('检测迁移版本链的环与断链', () => {
  const cycle = validateMigrationManifests([
    manifest(null, '1.0.0'),
    manifest('1.0.0', '2.0.0'),
    manifest('2.0.0', '1.0.0'),
  ])
  assert.ok(cycle.issues.some((issue) => issue.code === 'cycle'))
  assert.ok(cycle.issues.some((issue) => issue.code === 'broken-chain'))

  const gap = validateMigrationManifests([
    manifest(null, '1.0.0'),
    manifest('2.0.0', '3.0.0'),
  ])
  assert.ok(gap.issues.some((issue) => issue.code === 'broken-chain'))

  const duplicate = validateMigrationManifests([
    manifest(null, '1.0.0'),
    manifest('1.0.0', '2.0.0'),
    manifest('1.0.0', '3.0.0'),
  ])
  assert.ok(duplicate.issues.some((issue) => issue.code === 'broken-chain'))
})

test('迁移清单结构校验拒绝空说明、自动改写拆分、退役和重复 from', () => {
  const migrator = createMigrator(
    [
      manifest(null, '1.0.0'),
      manifest('1.0.0', '2.0.0', [
        entry('buff:a', ['buff:x', 'buff:y'], 'split', true),
        entry('buff:b', ['buff:z'], 'rename', true, ''),
        entry('buff:c', ['buff:z'], 'rename', true),
        entry('buff:c', ['buff:w'], 'replace', true),
      ]),
    ],
    '2.0.0',
  )
  assert.ok(migrator.validationIssues.length >= 3)
  const result = migrator.migrateRefs(['buff:a', 'buff:c'], { fromVersion: '1.0.0' })
  assert.deepEqual(result.refs, ['buff:a', 'buff:c'])
  assert.ok(result.issues.length >= 3)
})

test('validateReleaseMigration 拒绝遗漏已删除引用和无说明的语义变化', () => {
  const previous = [
    asset('buff', 'gone'),
    asset('buff', 'renamed', { name: '旧名', gameId: '9' }),
  ]
  const next = [asset('buff', 'renamed', { name: '新名', gameId: '9' })]
  const errors = validateReleaseMigration(previous, next, manifest('1.0.0', '1.1.0'))
  assert.ok(errors.some((error) => error.includes('buff:gone') && error.includes('迁移清单没有对应条目')))
  assert.ok(errors.some((error) => error.includes('buff:renamed') && error.includes('semantic-change')))
})
