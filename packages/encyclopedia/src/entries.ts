import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSET_KEY_PATTERN, isAssetKind } from '@mmw-devs/xivstrat-reference'
import type { AssetKind } from '@mmw-devs/xivstrat-reference'
import type { EntryDraft } from './types.ts'

/**
 * 人工维护的词条草稿目录。
 *
 * - `entries/<命名空间>/<标识>.json`：独立词条。
 * - `overrides/<素材类别>/<内容键>.json`：补充素材目录生成的基础词条。
 *
 * 每个文件是一个 `EntryDraft` 对象，id 必须与文件路径一致；构建产物仍是派生数据，不要手改。
 */
export const AUTHORED_ENTRIES_ROOT = fileURLToPath(
  new URL('../../../data/encyclopedia/', import.meta.url),
)

/** 词条 id 命名空间允许的字符；素材类别也在其中，但由单独的分支处理。 */
export const ENTRY_NAMESPACE_PATTERN = /^[a-z][a-z0-9-]*$/u

export interface AuthoredEntryFile {
  /** 磁盘上的绝对路径。 */
  readonly file: string
  /** 相对 `AUTHORED_ENTRIES_ROOT` 的路径，例如 `entries/concept/bait.json`。 */
  readonly relativePath: string
  readonly draft: EntryDraft
}

interface EntryIdParts {
  readonly namespace: string
  readonly slug: string
}

function parseEntryId(id: string): EntryIdParts {
  const colon = id.indexOf(':')
  if (colon <= 0 || colon !== id.lastIndexOf(':') || colon === id.length - 1) {
    throw new Error(`词条 id 必须形如 <命名空间>:<标识>：${id}`)
  }
  const namespace = id.slice(0, colon)
  const slug = id.slice(colon + 1)
  if (!ENTRY_NAMESPACE_PATTERN.test(namespace)) {
    throw new Error(`词条 id 的命名空间不合规范：${id}`)
  }
  if (!ASSET_KEY_PATTERN.test(slug)) {
    throw new Error(`词条 id 的标识部分不合规范：${id}`)
  }
  return { namespace, slug }
}

interface EntryFileCandidate {
  readonly file: string
  readonly relativePath: string
  readonly namespace: string
  readonly slug: string
}

function listCategoryFiles(root: string, category: 'entries' | 'overrides'): EntryFileCandidate[] {
  const dir = path.join(root, category)
  if (!fs.existsSync(dir)) return []

  const files: EntryFileCandidate[] = []
  const namespaces = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  for (const namespaceEntry of namespaces) {
    if (namespaceEntry.name.startsWith('.')) continue
    const namespaceDir = path.join(dir, namespaceEntry.name)
    if (!namespaceEntry.isDirectory()) {
      throw new Error(`data/encyclopedia/${category}/ 下只能放按类别分的目录，发现文件：${namespaceEntry.name}`)
    }
    if (!ENTRY_NAMESPACE_PATTERN.test(namespaceEntry.name)) {
      throw new Error(`词条目录名不合规范：${category}/${namespaceEntry.name}`)
    }
    if (category === 'overrides' && !isAssetKind(namespaceEntry.name)) {
      throw new Error(`overrides/ 下只能是素材类别目录，发现：${namespaceEntry.name}`)
    }

    const entries = fs.readdirSync(namespaceDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (!entry.isFile() || !entry.name.endsWith('.json')) {
        throw new Error(`词条目录里只能放单个 .json 文件：${category}/${namespaceEntry.name}/${entry.name}`)
      }
      const slug = entry.name.slice(0, -'.json'.length)
      if (!ASSET_KEY_PATTERN.test(slug)) {
        throw new Error(`词条文件名不合规范：${category}/${namespaceEntry.name}/${entry.name}`)
      }
      files.push({
        file: path.join(namespaceDir, entry.name),
        relativePath: path.posix.join(category, namespaceEntry.name, entry.name),
        namespace: namespaceEntry.name,
        slug,
      })
    }
  }
  return files
}

/** 读取全部人工词条的逐文件来源；顺序由目录名和文件名排序决定。 */
export function readAuthoredEntryFiles(root: string = AUTHORED_ENTRIES_ROOT): readonly AuthoredEntryFile[] {
  const result: AuthoredEntryFile[] = []
  const seenIds = new Set<string>()
  for (const category of ['entries', 'overrides'] as const) {
    for (const candidate of listCategoryFiles(root, category)) {
      const parsed: unknown = JSON.parse(fs.readFileSync(candidate.file, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`${candidate.relativePath} 必须是单个词条 JSON 对象`)
      }
      const draft = parsed as EntryDraft
      if (typeof draft.id !== 'string') {
        throw new Error(`${candidate.relativePath} 缺少字符串类型的 id`)
      }
      const expectedId = `${candidate.namespace}:${candidate.slug}`
      if (draft.id !== expectedId) {
        throw new Error(`${candidate.relativePath} 的 id（${draft.id}）与路径不一致，应为 ${expectedId}`)
      }
      if (seenIds.has(draft.id)) {
        throw new Error(`词条 id 在多个文件里重复出现：${draft.id}（${candidate.relativePath}）`)
      }
      seenIds.add(draft.id)
      result.push(Object.freeze({ file: candidate.file, relativePath: candidate.relativePath, draft }))
    }
  }
  return Object.freeze(result)
}

/** 每次调用都重新读磁盘，供需要检查最新内容的脚本或编辑器使用。 */
export function readAuthoredEntries(root: string = AUTHORED_ENTRIES_ROOT): readonly EntryDraft[] {
  return Object.freeze(readAuthoredEntryFiles(root).map((item) => item.draft))
}

export const authoredEntries: readonly EntryDraft[] = readAuthoredEntries()

/**
 * 决定新词条应写入的相对路径。
 *
 * 如果 id 指向一条当前在用的素材，就写进 `overrides/<kind>/<key>.json`；
 * 否则写进 `entries/<namespace>/<slug>.json`。
 */
export function resolveAuthoredEntryRelativePath(
  draft: Pick<EntryDraft, 'id'>,
  assetExists: (kind: AssetKind, key: string) => boolean,
): string {
  const { namespace, slug } = parseEntryId(draft.id)
  if (isAssetKind(namespace) && assetExists(namespace, slug)) {
    return path.posix.join('overrides', namespace, `${slug}.json`)
  }
  return path.posix.join('entries', namespace, `${slug}.json`)
}

function resolveInsideRoot(root: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) throw new Error(`词条路径必须是相对路径：${relativePath}`)
  const full = path.resolve(root, relativePath)
  const relative = path.relative(root, full)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`词条路径超出词条目录：${relativePath}`)
  }
  return full
}

/** 原子写入单个词条文件：先写同目录临时文件，再重命名覆盖目标。 */
export function writeAuthoredEntryFile(
  root: string,
  relativePath: string,
  draft: EntryDraft,
): void {
  const file = resolveInsideRoot(root, relativePath)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp-${process.pid}-${randomUUID()}`
  fs.writeFileSync(temp, `${JSON.stringify(draft, null, 2)}\n`, 'utf8')
  fs.renameSync(temp, file)
}

/** 删除单个词条文件。 */
export function removeAuthoredEntryFile(root: string, relativePath: string): void {
  fs.rmSync(resolveInsideRoot(root, relativePath))
}
