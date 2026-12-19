import type { Asset } from '@mmw-devs/xivstrat-reference'
import { assetEntryId } from './helpers.ts'
import type {
  CompileInput,
  CompileResult,
  Entry,
  EntryIssue,
  InlineNode,
  Paragraph,
} from './types.ts'

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function assetKey(asset: Pick<Asset, 'kind' | 'key'>): string {
  return assetEntryId(asset.kind, asset.key)
}

function bodyFromDescription(description: string | undefined): readonly Paragraph[] {
  const value = normalizeText(description)
  return value === '' ? [] : [[{ type: 'text', text: value }]]
}

function freezeEntry(entry: Entry): Entry {
  const aliases = Object.freeze([...entry.aliases])
  const body = Object.freeze(
    entry.body.map((paragraph) => Object.freeze([...paragraph])),
  )
  if (entry.asset) {
    return Object.freeze({
      id: entry.id,
      title: entry.title,
      aliases,
      asset: Object.freeze({ ...entry.asset }),
      body,
      origin: entry.origin,
    })
  }
  return Object.freeze({ id: entry.id, title: entry.title, aliases, body, origin: entry.origin })
}

function normalizeAliases(aliases: readonly string[] | undefined): string[] {
  if (!Array.isArray(aliases)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const alias of aliases) {
    const value = normalizeText(alias)
    if (value === '' || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function normalizeBody(
  body: readonly Paragraph[],
  entryId: string,
  issues: EntryIssue[],
): readonly Paragraph[] | undefined {
  if (!Array.isArray(body)) {
    issues.push({
      severity: 'error',
      code: 'invalid-node',
      entryId,
      message: '正文必须是段落数组',
    })
    return undefined
  }

  let valid = true
  const paragraphs: Paragraph[] = []

  body.forEach((value, paragraphIndex) => {
    if (!Array.isArray(value)) {
      valid = false
      issues.push({
        severity: 'error',
        code: 'invalid-node',
        entryId,
        message: `第 ${paragraphIndex + 1} 段不是节点数组`,
      })
      return
    }

    const nodes: InlineNode[] = []
    value.forEach((node, nodeIndex) => {
      const where = `第 ${paragraphIndex + 1} 段第 ${nodeIndex + 1} 个节点`
      if (node === null || typeof node !== 'object') {
        valid = false
        issues.push({
          severity: 'error',
          code: 'invalid-node',
          entryId,
          message: `${where}不是对象`,
        })
        return
      }

      if (node.type === 'text') {
        if (typeof node.text !== 'string' || node.text.trim() === '') {
          valid = false
          issues.push({
            severity: 'error',
            code: 'empty-text',
            entryId,
            message: `${where}的文本为空`,
          })
          return
        }
        nodes.push({ type: 'text', text: node.text })
      } else if (node.type === 'ref') {
        const target = normalizeText(node.target)
        if (target === '') {
          valid = false
          issues.push({
            severity: 'error',
            code: 'invalid-ref',
            entryId,
            message: `${where}的引用目标为空`,
          })
          return
        }
        const label = normalizeText(node.label)
        nodes.push(label === '' ? { type: 'ref', target } : { type: 'ref', target, label })
      } else {
        valid = false
        issues.push({
          severity: 'error',
          code: 'invalid-node',
          entryId,
          message: `${where}的类型无法识别`,
        })
      }
    })
    paragraphs.push(Object.freeze(nodes))
  })

  return valid ? Object.freeze(paragraphs) : undefined
}

function canonicalCycleKey(nodes: readonly string[]): string {
  if (nodes.length === 0) return ''
  let best = nodes.join('\u0000')
  for (let index = 1; index < nodes.length; index++) {
    const rotated = [...nodes.slice(index), ...nodes.slice(0, index)].join('\u0000')
    if (rotated < best) best = rotated
  }
  return best
}

/** 检查已经编译好的词条：标识、标题、素材关联、引用目标，以及引用形成的循环。 */
export function validateEntries(
  entries: readonly Entry[],
  assets: readonly Asset[],
): EntryIssue[] {
  const issues: EntryIssue[] = []
  const assetKeys = new Set(assets.map(assetKey))
  const entryById = new Map<string, Entry>()

  for (const entry of entries) {
    const id = normalizeText(entry.id)
    if (id === '') {
      issues.push({
        severity: 'error',
        code: 'empty-id',
        message: '词条标识为空',
      })
      continue
    }
    if (entryById.has(id)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-id',
        entryId: id,
        message: '词条标识重复',
      })
      continue
    }
    entryById.set(id, entry)

    if (normalizeText(entry.title) === '') {
      issues.push({
        severity: 'error',
        code: 'missing-title',
        entryId: id,
        message: '词条标题为空',
      })
    }

    if (entry.asset) {
      const key = assetKey(entry.asset)
      if (!assetKeys.has(key)) {
        issues.push({
          severity: 'error',
          code: 'unknown-asset',
          entryId: id,
          target: key,
          message: `词条关联的素材不存在：${key}`,
        })
      }
    }
  }

  const graph = new Map<string, string[]>()
  for (const [id, entry] of entryById) {
    const body = normalizeBody(
      (Array.isArray(entry.body) ? entry.body : []) as readonly Paragraph[],
      id,
      issues,
    )
    const targets: string[] = []
    if (body) {
      for (const paragraph of body) {
        for (const node of paragraph) {
          if (node.type !== 'ref') continue
          targets.push(node.target)
          if (!entryById.has(node.target)) {
            issues.push({
              severity: 'error',
              code: 'unresolved-ref',
              entryId: id,
              target: node.target,
              message: `引用了不存在的词条：${node.target}`,
            })
          }
        }
      }
    }
    graph.set(id, targets)
  }

  const state = new Map<string, 0 | 1 | 2>()
  const stack: string[] = []
  const reportedCycles = new Set<string>()

  const visit = (id: string): void => {
    state.set(id, 1)
    stack.push(id)
    for (const target of graph.get(id) ?? []) {
      if (!entryById.has(target)) continue
      const targetState = state.get(target) ?? 0
      if (targetState === 1) {
        const cycleStart = stack.indexOf(target)
        const cycle = [...stack.slice(cycleStart), target]
        const key = canonicalCycleKey(cycle.slice(0, -1))
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key)
          issues.push({
            severity: 'error',
            code: 'cycle',
            entryId: cycle[0],
            message: `引用形成循环：${cycle.join(' → ')}`,
          })
        }
      } else if (targetState === 0) {
        visit(target)
      }
    }
    stack.pop()
    state.set(id, 2)
  }

  for (const id of entryById.keys()) {
    if ((state.get(id) ?? 0) === 0) visit(id)
  }

  return issues
}

/**
 * 根据素材目录生成基础词条，再应用手工词条草稿。
 * 名称为空的素材不生成基础词条，需要补充时可在草稿里给它们指定标题。
 */
export function compileEntries({ assets, drafts = [] }: CompileInput): CompileResult {
  const issues: EntryIssue[] = []
  const entriesById = new Map<string, Entry>()
  const assetByEntryId = new Map<string, Asset>()

  for (const asset of assets) {
    assetByEntryId.set(assetEntryId(asset.kind, asset.key), asset)
  }

  for (const asset of assets) {
    const id = assetEntryId(asset.kind, asset.key)
    const title = normalizeText(asset.name)
    if (title === '') continue
    entriesById.set(
      id,
      freezeEntry({
        id,
        title,
        aliases: [],
        asset: { kind: asset.kind, key: asset.key },
        body: bodyFromDescription(asset.description),
        origin: 'catalog',
      }),
    )
  }

  const seenDraftIds = new Set<string>()
  for (const draft of drafts) {
    const id = normalizeText(draft.id)
    if (id === '') {
      issues.push({
        severity: 'error',
        code: 'empty-id',
        message: '词条标识为空',
      })
      continue
    }
    if (seenDraftIds.has(id)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-id',
        entryId: id,
        message: '手工词条的标识重复',
      })
      continue
    }
    seenDraftIds.add(id)

    const matchedAsset = assetByEntryId.get(id)
    let asset: Asset | undefined

    if (draft.asset !== undefined) {
      if (draft.asset === null || typeof draft.asset !== 'object') {
        issues.push({
          severity: 'error',
          code: 'unknown-asset',
          entryId: id,
          message: '词条的素材关联格式不正确',
        })
        continue
      }
      const linkedKey = assetEntryId(draft.asset.kind, draft.asset.key)
      const linkedAsset = assetByEntryId.get(linkedKey)
      if (!linkedAsset) {
        issues.push({
          severity: 'error',
          code: 'unknown-asset',
          entryId: id,
          target: linkedKey,
          message: `词条关联的素材不存在：${linkedKey}`,
        })
        continue
      }
      if (
        matchedAsset &&
        (matchedAsset.kind !== linkedAsset.kind || matchedAsset.key !== linkedAsset.key)
      ) {
        issues.push({
          severity: 'error',
          code: 'asset-mismatch',
          entryId: id,
          target: linkedKey,
          message: `词条标识 ${id} 对应的是 ${assetKey(matchedAsset)}，不能关联到 ${linkedKey}`,
        })
        continue
      }
      asset = linkedAsset
    } else {
      asset = matchedAsset
    }

    const title =
      draft.title !== undefined ? normalizeText(draft.title) : normalizeText(asset?.name)
    if (title === '') {
      issues.push({
        severity: 'error',
        code: 'missing-title',
        entryId: id,
        message: '词条标题为空',
      })
      continue
    }

    let body: readonly Paragraph[]
    if (draft.body !== undefined) {
      const normalized = normalizeBody(draft.body, id, issues)
      if (normalized === undefined) continue
      body = normalized
    } else {
      body = bodyFromDescription(asset?.description)
    }

    const aliases = normalizeAliases(draft.aliases)
    entriesById.set(
      id,
      freezeEntry({
        id,
        title,
        aliases,
        ...(asset ? { asset: { kind: asset.kind, key: asset.key } } : {}),
        body,
        origin: 'authored',
      }),
    )
  }

  const entries = Object.freeze([...entriesById.values()])
  const validationIssues = validateEntries(entries, assets)
  return Object.freeze({
    entries,
    issues: Object.freeze([...issues, ...validationIssues]),
  })
}
