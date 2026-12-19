import { formatAssetRef, parseAssetRef } from './core.ts'
import type { Asset, AssetKind } from './types.ts'

export const MIGRATION_FORMAT_VERSION = 1 as const

export const MIGRATION_CHANGE_TYPES = [
  'rename',
  'replace',
  'merge',
  'split',
  'retire',
  'semantic-change',
] as const

export type MigrationChangeType = (typeof MIGRATION_CHANGE_TYPES)[number]

/**
 * 一条迁移记录：上一版本里的一个引用，在下一版本里应该变成什么。
 * `autoRewritable` 为 true 表示能安全地自动改写（只有一个明确目标且不丢失语义）；
 * 否则工具只能报告，由调用方或维护者按 note 手工处理。
 */
export interface MigrationEntry {
  readonly from: string
  readonly to: readonly string[]
  readonly changeType: MigrationChangeType
  readonly autoRewritable: boolean
  readonly note: string
}

export interface MigrationManifest {
  readonly formatVersion: typeof MIGRATION_FORMAT_VERSION
  readonly fromVersion: string | null
  readonly toVersion: string
  readonly entries: readonly MigrationEntry[]
}

export type MigrationIssueCode =
  | 'invalid-manifest'
  | 'broken-chain'
  | 'cycle'
  | 'unknown-version'
  | 'no-path'
  | 'manual-required'
  | 'invalid-ref'

export interface MigrationIssue {
  readonly code: MigrationIssueCode
  readonly message: string
  readonly ref?: string
  readonly path?: string
  readonly fromVersion?: string
  readonly toVersion?: string
}

export interface MigrationChange {
  /** 改写前的引用。 */
  readonly from: string
  /** 改写后的引用（每一步只跟一个目标，所以自动改写时 to 是单个引用）。 */
  readonly to: string
  readonly fromVersion: string
  readonly toVersion: string
  readonly changeType: MigrationChangeType
  readonly note: string
  /** migrateJson 中的 JSON 路径；migrateRefs 中不会出现。 */
  readonly path?: string
  /** 经过多步迁移时，最初传入的引用。 */
  readonly originalRef?: string
  /** 经过多步迁移时，最终得到的引用。 */
  readonly finalRef?: string
}

export interface MigrationOptions {
  fromVersion: string
  toVersion?: string
}

export interface MigrateRefsResult {
  readonly refs: string[]
  readonly changes: MigrationChange[]
  readonly issues: MigrationIssue[]
}

export interface MigrateJsonResult<T> {
  readonly value: T
  readonly changes: MigrationChange[]
  readonly issues: MigrationIssue[]
}

export interface MigrationValidation {
  readonly issues: MigrationIssue[]
  /** 按版本顺序排列的完整迁移链；校验失败时仍尽量列出已识别部分。 */
  readonly chain: MigrationManifest[]
}

function entryShapeErrors(entry: MigrationEntry, label: string): string[] {
  const errors: string[] = []
  if (!parseAssetRef(entry.from)) errors.push(`${label}: from 不是规范引用：${String(entry.from)}`)
  if (!Array.isArray(entry.to)) {
    errors.push(`${label}: to 必须是数组`)
  } else {
    for (const target of entry.to) {
      if (!parseAssetRef(target)) errors.push(`${label}: to 含非规范引用：${String(target)}`)
    }
    const unique = new Set(entry.to)
    if (unique.size !== entry.to.length) errors.push(`${label}: to 含重复目标`)
  }
  if (!MIGRATION_CHANGE_TYPES.includes(entry.changeType)) {
    errors.push(`${label}: 未知 changeType：${String(entry.changeType)}`)
  }
  if (typeof entry.note !== 'string' || entry.note.trim() === '') {
    errors.push(`${label}: note 不能为空，必须说明迁移依据`)
  }
  if (typeof entry.autoRewritable !== 'boolean') errors.push(`${label}: autoRewritable 必须是布尔值`)
  const to = Array.isArray(entry.to) ? entry.to : []
  if (entry.changeType === 'split' && to.length < 2) {
    errors.push(`${label}: split 必须列出至少两个目标，且不能自动改写`)
  }
  if (entry.changeType === 'retire' && to.length !== 0) {
    errors.push(`${label}: retire 的 to 必须为空数组`)
  }
  if (
    (entry.changeType === 'rename' ||
      entry.changeType === 'replace' ||
      entry.changeType === 'merge' ||
      entry.changeType === 'semantic-change') &&
    to.length !== 1
  ) {
    errors.push(`${label}: ${entry.changeType} 必须且只能有一个目标`)
  }
  if (entry.changeType === 'semantic-change' && to.length === 1 && entry.to[0] !== entry.from) {
    errors.push(`${label}: semantic-change 的目标必须是同一个引用`)
  }
  if (entry.autoRewritable) {
    if (entry.changeType === 'split' || entry.changeType === 'retire' || entry.changeType === 'semantic-change') {
      errors.push(`${label}: ${entry.changeType} 不能标记为 autoRewritable`)
    }
    if (to.length !== 1) errors.push(`${label}: 自动改写的条目必须只有一个目标`)
    if (to.length === 1 && to[0] === entry.from) errors.push(`${label}: 自动改写的目标不能是自身`)
  }
  return errors
}

/** 校验单条迁移记录的字段与自动改写约束。 */
export function validateMigrationEntry(entry: MigrationEntry, label = 'entry'): string[] {
  return entryShapeErrors(entry, label)
}

/** 校验一条迁移清单自身的结构（不检查版本链）。 */
export function validateManifestShape(manifest: MigrationManifest): MigrationIssue[] {
  const issues: MigrationIssue[] = []
  const add = (message: string): void => {
    issues.push({ code: 'invalid-manifest', message, fromVersion: manifest.fromVersion ?? undefined, toVersion: manifest.toVersion })
  }
  if (manifest.formatVersion !== MIGRATION_FORMAT_VERSION) add(`formatVersion 必须是 ${MIGRATION_FORMAT_VERSION}`)
  if (typeof manifest.toVersion !== 'string' || manifest.toVersion.trim() === '') add('toVersion 不能为空')
  if (manifest.fromVersion !== null && (typeof manifest.fromVersion !== 'string' || manifest.fromVersion.trim() === '')) {
    add('fromVersion 必须是版本字符串或 null')
  }
  if (manifest.fromVersion !== null && manifest.fromVersion === manifest.toVersion) {
    add(`fromVersion 与 toVersion 不能相同：${manifest.toVersion}`)
  }
  if (!Array.isArray(manifest.entries)) {
    add('entries 必须是数组')
    return issues
  }
  const seenFrom = new Set<string>()
  for (const [index, entry] of manifest.entries.entries()) {
    const label = `${manifest.fromVersion ?? '(初始)'} → ${manifest.toVersion} 第 ${index + 1} 条（${String(entry?.from)}）`
    for (const message of entryShapeErrors(entry, label)) add(message)
    if (seenFrom.has(entry.from)) add(`${label}: from 重复，上一版本的一个引用只能有一条迁移记录`)
    seenFrom.add(entry.from)
  }
  return issues
}

/** 校验迁移清单序列：版本链首尾相接、无环、无断链、无重复版本。 */
export function validateMigrationManifests(manifests: readonly MigrationManifest[]): MigrationValidation {
  const issues: MigrationIssue[] = []
  for (const manifest of manifests) issues.push(...validateManifestShape(manifest))

  const byFrom = new Map<string | null, MigrationManifest>()
  for (const manifest of manifests) {
    const previous = byFrom.get(manifest.fromVersion)
    if (previous) {
      issues.push({
        code: 'broken-chain',
        message: `版本 ${String(manifest.fromVersion)} 有多条外出迁移清单：${previous.toVersion} 与 ${manifest.toVersion}`,
        fromVersion: manifest.fromVersion ?? undefined,
        toVersion: manifest.toVersion,
      })
    } else {
      byFrom.set(manifest.fromVersion, manifest)
    }
  }

  const chain: MigrationManifest[] = []
  const first = byFrom.get(null)
  if (manifests.length > 0 && !first) {
    issues.push({
      code: 'broken-chain',
      message: '迁移清单缺少 fromVersion 为 null 的第一版清单，版本链不完整',
    })
    return { issues, chain }
  }
  const visited = new Set<string>()
  let current = first
  while (current) {
    if (visited.has(current.toVersion)) {
      issues.push({
        code: 'cycle',
        message: `版本链出现环：${current.toVersion}`,
        fromVersion: current.fromVersion ?? undefined,
        toVersion: current.toVersion,
      })
      break
    }
    chain.push(current)
    visited.add(current.toVersion)
    const next = byFrom.get(current.toVersion)
    if (!next) break
    current = next
  }
  if (first && visited.size !== manifests.length) {
    const reachable = new Set(chain)
    for (const manifest of manifests) {
      if (reachable.has(manifest)) continue
      issues.push({
        code: 'broken-chain',
        message: `迁移清单 ${String(manifest.fromVersion)} → ${manifest.toVersion} 没有接在版本链上（断链或存在环）`,
        fromVersion: manifest.fromVersion ?? undefined,
        toVersion: manifest.toVersion,
      })
    }
  }
  if (manifests.length > 0 && chain.length > 0) {
    const last = chain[chain.length - 1]
    if (!last) throw new Error('unreachable')
    const known = new Set(chain.map((item) => item.toVersion))
    for (const version of known) {
      if (chain.some((item) => item.fromVersion === version)) continue
      // 最新版本后面没有清单是正常的；只有非最新版本缺后续清单才由上面的断链检查覆盖。
    }
  }
  return { issues, chain }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value) as unknown
  return proto === Object.prototype || proto === null
}

/**
 * 创建一个迁移器。清单里无法自动改写的引用会原样保留并在 issues 中报告；
 * 已发布版本没有迁移路径或版本未知时同样报告并保留原引用，静默返回空结果被视为错误。
 */
export function createMigrator(manifests: readonly MigrationManifest[], currentVersion: string) {
  const validationIssues = validateMigrationManifests(manifests)
  const issueList: MigrationIssue[] = [...validationIssues.issues]
  let chain = validationIssues.chain
  if (chain.length > 0) {
    const last = chain[chain.length - 1]
    if (last && last.toVersion !== currentVersion) {
      issueList.push({
        code: 'invalid-manifest',
        message: `当前版本 ${currentVersion} 与迁移链最后一个版本 ${last.toVersion} 不一致`,
        toVersion: currentVersion,
      })
    }
  } else if (currentVersion !== '' && manifests.length === 0) {
    issueList.push({
      code: 'broken-chain',
      message: '没有任何迁移清单，无法确认当前版本链',
      toVersion: currentVersion,
    })
  }
  const manifestsByFrom = new Map<string, MigrationManifest>()
  for (const manifest of chain) {
    if (manifest.fromVersion !== null) manifestsByFrom.set(manifest.fromVersion, manifest)
  }
  const manifestByTo = new Map<string, MigrationManifest>()
  for (const manifest of chain) manifestByTo.set(manifest.toVersion, manifest)
  const entriesByManifest = new Map<MigrationManifest, Map<string, MigrationEntry>>()
  for (const manifest of chain) {
    const map = new Map<string, MigrationEntry>()
    for (const entry of manifest.entries) map.set(entry.from, entry)
    entriesByManifest.set(manifest, map)
  }

  function pathFor(fromVersion: string, toVersion: string): { path: MigrationManifest[]; issues: MigrationIssue[] } {
    const pathIssues: MigrationIssue[] = []
    if (fromVersion === toVersion) return { path: [], issues: pathIssues }
    if (issueList.length > 0) {
      return { path: [], issues: [...issueList] }
    }
    if (!manifestByTo.has(fromVersion) && !manifestsByFrom.has(fromVersion)) {
      pathIssues.push({
        code: 'unknown-version',
        message: `未知的起始版本：${fromVersion}`,
        fromVersion,
        toVersion,
      })
      return { path: [], issues: pathIssues }
    }
    if (!manifestByTo.has(toVersion)) {
      pathIssues.push({
        code: 'unknown-version',
        message: `未知的目标版本：${toVersion}`,
        fromVersion,
        toVersion,
      })
      return { path: [], issues: pathIssues }
    }
    if (fromVersion === currentVersion) {
      pathIssues.push({
        code: 'no-path',
        message: `没有从 ${fromVersion} 到 ${toVersion} 的迁移路径（不能回退版本）`,
        fromVersion,
        toVersion,
      })
      return { path: [], issues: pathIssues }
    }
    const result: MigrationManifest[] = []
    const visited = new Set<string>()
    let cursor = fromVersion
    while (cursor !== toVersion) {
      if (visited.has(cursor)) {
        pathIssues.push({ code: 'cycle', message: `版本迁移出现环：${cursor}`, fromVersion, toVersion })
        return { path: [], issues: pathIssues }
      }
      visited.add(cursor)
      const manifest = manifestsByFrom.get(cursor)
      if (!manifest) {
        pathIssues.push({
          code: 'no-path',
          message: `没有从 ${fromVersion} 到 ${toVersion} 的迁移路径（在 ${cursor} 断开）`,
          fromVersion,
          toVersion,
        })
        return { path: [], issues: pathIssues }
      }
      result.push(manifest)
      cursor = manifest.toVersion
    }
    return { path: result, issues: pathIssues }
  }

  function migrateOne(
    ref: string,
    fromVersion: string,
    toVersion: string,
    path: MigrationManifest[],
  ): { ref: string; changes: MigrationChange[]; issues: MigrationIssue[] } {
    if (!parseAssetRef(ref)) {
      return {
        ref,
        changes: [],
        issues: [{ code: 'invalid-ref', message: `不是规范素材引用，保持原样：${ref}`, ref, fromVersion, toVersion }],
      }
    }
    if (path.length === 0) return { ref, changes: [], issues: [] }
    let cursor = ref
    const changes: MigrationChange[] = []
    for (const manifest of path) {
      const entry = entriesByManifest.get(manifest)?.get(cursor)
      if (!entry) continue
      const stepFrom = manifest.fromVersion ?? '(初始)'
      if (entry.changeType === 'semantic-change' && entry.to.length === 1 && entry.to[0] === cursor) {
        // 引用本身不变，只是语义信息变了；不需要改写这个引用。
        continue
      }
      if (!entry.autoRewritable || entry.to.length !== 1) {
        const targets = entry.to.length > 0 ? entry.to.join('、') : '（退役，无替代）'
        return {
          ref,
          changes: [],
          issues: [
            {
              code: 'manual-required',
              message: `${cursor} 在 ${manifest.fromVersion ?? '(初始)'} → ${manifest.toVersion} 需要手工处理（${entry.changeType}）：目标 ${targets}；${entry.note}`,
              ref: cursor,
              fromVersion: stepFrom,
              toVersion: manifest.toVersion,
            },
          ],
        }
      }
      const next = entry.to[0]
      if (next === undefined) throw new Error('unreachable')
      changes.push({
        from: cursor,
        to: next,
        fromVersion: stepFrom,
        toVersion: manifest.toVersion,
        changeType: entry.changeType,
        note: entry.note,
        originalRef: ref,
        finalRef: next,
      })
      cursor = next
    }
    if (changes.length === 0) return { ref, changes: [], issues: [] }
    for (let i = 0; i < changes.length; i += 1) {
      const change = changes[i]
      if (change) changes[i] = { ...change, finalRef: cursor }
    }
    return { ref: cursor, changes, issues: [] }
  }

  function migrateRefs(refs: readonly string[], options: MigrationOptions): MigrateRefsResult {
    const toVersion = options.toVersion ?? currentVersion
    if (options.fromVersion === toVersion) {
      return { refs: [...refs], changes: [], issues: [] }
    }
    const { path, issues } = pathFor(options.fromVersion, toVersion)
    if (issues.length > 0) return { refs: [...refs], changes: [], issues }
    const output: string[] = []
    const changes: MigrationChange[] = []
    const allIssues: MigrationIssue[] = []
    for (const ref of refs) {
      const result = migrateOne(ref, options.fromVersion, toVersion, path)
      output.push(result.ref)
      changes.push(...result.changes)
      allIssues.push(...result.issues)
    }
    return { refs: output, changes, issues: allIssues }
  }

  function migrateJson<T>(value: T, options: MigrationOptions): MigrateJsonResult<T> {
    const toVersion = options.toVersion ?? currentVersion
    if (options.fromVersion === toVersion) {
      return { value, changes: [], issues: [] }
    }
    const { path, issues } = pathFor(options.fromVersion, toVersion)
    if (issues.length > 0) return { value, changes: [], issues }
    const changes: MigrationChange[] = []
    const allIssues: MigrationIssue[] = []
    const walk = (node: unknown, jsonPath: string, isRoot: boolean): unknown => {
      if (typeof node === 'string') {
        if (!parseAssetRef(node)) return node
        const result = migrateOne(node, options.fromVersion, toVersion, path)
        if (result.changes.length > 0) {
          for (const change of result.changes) {
            changes.push({ ...change, path: jsonPath })
          }
        }
        for (const issue of result.issues) {
          allIssues.push({ ...issue, ...(isRoot ? {} : { path: jsonPath }) })
        }
        return result.ref
      }
      if (Array.isArray(node)) {
        let changed = false
        const next = node.map((item, index) => {
          const child = walk(item, `${jsonPath}[${index}]`, false)
          if (child !== item) changed = true
          return child
        })
        return changed ? next : node
      }
      if (isPlainObject(node)) {
        let changed = false
        const next: Record<string, unknown> = {}
        for (const [key, item] of Object.entries(node)) {
          const childPath = /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(key)
            ? `${jsonPath}.${key}`
            : `${jsonPath}[${JSON.stringify(key)}]`
          const child = walk(item, childPath, false)
          if (child !== item) changed = true
          next[key] = child
        }
        return changed ? next : node
      }
      return node
    }
    const migrated = walk(value, '$', true) as T
    return { value: migrated, changes, issues: allIssues }
  }

  return {
    currentVersion,
    manifests: chain,
    validationIssues: issueList,
    migrateRefs,
    migrateJson,
    versions: chain.map((manifest) => manifest.toVersion),
  }
}

export interface MigrationProposal {
  readonly entries: MigrationEntry[]
  readonly errors: string[]
}

function sortEntries(entries: readonly MigrationEntry[]): MigrationEntry[] {
  return [...entries].sort((a, b) => a.from.localeCompare(b.from))
}

function canonicalEntry(
  from: string,
  to: readonly string[],
  changeType: MigrationChangeType,
  autoRewritable: boolean,
  note: string,
): MigrationEntry {
  return { from, to: [...to], changeType, autoRewritable, note }
}

/**
 * 对比相邻两版目录，生成迁移清单的自动部分并收集必须人工补充的问题。
 * 名称或 gameId 改变、缺失替代线索、多个候选、拆分、退役都必须由 manualEntries 给出说明。
 */
export function proposeMigration(
  previousAssets: readonly Asset[],
  nextAssets: readonly Asset[],
  manualEntries: readonly MigrationEntry[] = [],
): MigrationProposal {
  const errors: string[] = []
  const prevByRef = new Map<string, Asset>()
  const nextByRef = new Map<string, Asset>()
  for (const asset of previousAssets) {
    const ref = formatAssetRef(asset.kind, asset.key)
    if (prevByRef.has(ref)) errors.push(`上一版本存在重复引用：${ref}`)
    prevByRef.set(ref, asset)
  }
  for (const asset of nextAssets) {
    const ref = formatAssetRef(asset.kind, asset.key)
    if (nextByRef.has(ref)) errors.push(`下一版本存在重复引用：${ref}`)
    nextByRef.set(ref, asset)
  }
  const manualByFrom = new Map<string, MigrationEntry>()
  for (const [index, entry] of manualEntries.entries()) {
    const label = `手工迁移第 ${index + 1} 条（${String(entry.from)}）`
    for (const message of entryShapeErrors(entry, label)) errors.push(message)
    if (manualByFrom.has(entry.from)) errors.push(`${label}: from 重复`)
    manualByFrom.set(entry.from, entry)
    if (!prevByRef.has(entry.from)) errors.push(`${label}: from 不在上一版本目录中`)
    if (entry.changeType === 'retire') {
      if (nextByRef.has(entry.from)) errors.push(`${label}: 下一版本仍存在 ${entry.from}，不能标记 retire`)
    } else {
      for (const target of entry.to) {
        if (!nextByRef.has(target)) errors.push(`${label}: 目标不在下一版本目录中：${target}`)
      }
      if (entry.changeType === 'semantic-change' && nextByRef.has(entry.from)) {
        const before = prevByRef.get(entry.from)
        const after = nextByRef.get(entry.from)
        if (before && after && before.name === after.name && before.gameId === after.gameId) {
          errors.push(`${label}: semantic-change 但名称与 gameId 都没有变化，可能是多余的说明`)
        }
      } else if (entry.changeType !== 'semantic-change' && nextByRef.has(entry.from)) {
        errors.push(`${label}: ${entry.from} 在下一版本仍存在，不能使用 ${entry.changeType}`)
      }
    }
  }

  const provisional: MigrationEntry[] = []
  for (const [ref, before] of prevByRef) {
    const manual = manualByFrom.get(ref)
    if (manual) {
      if (nextByRef.has(ref) && manual.changeType !== 'semantic-change') {
        // 已在上面报错，这里不重复加入自动条目。
        continue
      }
    }
    const after = nextByRef.get(ref)
    if (after) {
      if (manual) continue
      if (before.name !== after.name || before.gameId !== after.gameId) {
        errors.push(
          `${ref}: 名称或 gameId 在下一版本已改变（${before.name}/${before.gameId ?? '无'} → ${after.name}/${after.gameId ?? '无'}），需要手工迁移说明（changeType: semantic-change）`,
        )
      }
      continue
    }
    if (manual) continue
    if (before.replacedBy !== undefined) {
      const targetRef = parseAssetRef(before.replacedBy)
      if (!targetRef) {
        errors.push(`${ref}: replacedBy 不是规范引用：${before.replacedBy}，需要手工迁移说明`)
        continue
      }
      const target = formatAssetRef(targetRef.kind, targetRef.key)
      if (!nextByRef.has(target)) {
        errors.push(`${ref}: replacedBy 指向的 ${target} 不在下一版本目录中，需要手工迁移说明`)
        continue
      }
      provisional.push(
        canonicalEntry(ref, [target], 'replace', true, `上一版本记录的 replacedBy 指向 ${target}`),
      )
      continue
    }
    if (before.gameId !== undefined) {
      const candidates = [...nextByRef.entries()]
        .filter(([, asset]) => asset.kind === before.kind && asset.gameId === before.gameId)
        .map(([candidateRef]) => candidateRef)
      if (candidates.length === 1) {
        const target = candidates[0] as string
        provisional.push(
          canonicalEntry(ref, [target], 'rename', true, `按相同类别与 gameId（${before.gameId}）匹配到 ${target}`),
        )
      } else if (candidates.length > 1) {
        errors.push(
          `${ref}: gameId ${before.gameId} 在下一版本匹配到多个候选（${candidates.join('、')}），需要手工迁移说明（split/merge 或明确目标）`,
        )
      } else {
        errors.push(`${ref}: 在下一版本找不到同 gameId 的条目，也没有 replacedBy，需要手工迁移说明`)
      }
      continue
    }
    errors.push(`${ref}: 在下一版本消失了，没有 gameId 或 replacedBy，需要手工迁移说明`)
  }

  // 多个旧引用指向同一个目标时标记成 merge，迁移结果中会报告每条旧引用。
  const targetCounts = new Map<string, number>()
  for (const entry of provisional) {
    if (entry.to.length === 1) {
      const target = entry.to[0] as string
      targetCounts.set(target, (targetCounts.get(target) ?? 0) + 1)
    }
  }
  const autoEntries = provisional.map((entry) => {
    if (entry.to.length !== 1) return entry
    const target = entry.to[0] as string
    if ((targetCounts.get(target) ?? 0) > 1) {
      return canonicalEntry(
        entry.from,
        entry.to,
        'merge',
        true,
        `${entry.note}；多个旧引用合并到 ${target}`,
      )
    }
    return entry
  })
  return { entries: sortEntries([...autoEntries, ...manualEntries]), errors }
}

/**
 * 校验相邻两版的迁移清单是否覆盖所有删除、改名和语义变化，并确认每个目标都存在于下一版本。
 * 返回的错误为空才允许发布该版本。
 */
export function validateReleaseMigration(
  previousAssets: readonly Asset[],
  nextAssets: readonly Asset[],
  manifest: MigrationManifest,
): string[] {
  const errors: string[] = []
  for (const issue of validateManifestShape(manifest)) errors.push(issue.message)
  const prevByRef = new Map<string, Asset>()
  const nextByRef = new Map<string, Asset>()
  for (const asset of previousAssets) prevByRef.set(formatAssetRef(asset.kind, asset.key), asset)
  for (const asset of nextAssets) nextByRef.set(formatAssetRef(asset.kind, asset.key), asset)
  const entriesByFrom = new Map<string, MigrationEntry>()
  for (const entry of manifest.entries) {
    if (entriesByFrom.has(entry.from)) errors.push(`${manifest.toVersion}: 迁移条目 from 重复：${entry.from}`)
    entriesByFrom.set(entry.from, entry)
  }
  for (const [from, entry] of entriesByFrom) {
    if (!prevByRef.has(from)) errors.push(`${manifest.toVersion}: 迁移条目的 from 不在上一版本中：${from}`)
    if (entry.changeType === 'retire') {
      if (nextByRef.has(from)) errors.push(`${manifest.toVersion}: ${from} 仍在下一版本中，不能 retire`)
    } else {
      for (const target of entry.to) {
        if (!nextByRef.has(target)) errors.push(`${manifest.toVersion}: 迁移目标不在下一版本中：${from} → ${target}`)
      }
    }
  }
  for (const [ref, before] of prevByRef) {
    const after = nextByRef.get(ref)
    if (!after) {
      if (!entriesByFrom.has(ref)) {
        errors.push(`${manifest.toVersion}: 上一版本的 ${ref} 在下一版本被删除或改名，但迁移清单没有对应条目`)
      }
      continue
    }
    if (before.name !== after.name || before.gameId !== after.gameId) {
      const entry = entriesByFrom.get(ref)
      if (!entry) {
        errors.push(`${manifest.toVersion}: ${ref} 的名称或 gameId 已改变，缺少 semantic-change 人工说明`)
      } else if (entry.changeType !== 'semantic-change' || entry.to.length !== 1 || entry.to[0] !== ref) {
        errors.push(`${manifest.toVersion}: ${ref} 的名称或 gameId 已改变，必须用 semantic-change 指向自身说明`)
      } else if (entry.autoRewritable) {
        errors.push(`${manifest.toVersion}: semantic-change 不能自动改写：${ref}`)
      }
    }
  }
  return errors
}
