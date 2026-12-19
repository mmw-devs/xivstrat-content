import type { Entry } from './types.ts'

export { compileEntries, validateEntries } from './compile.ts'
export { assetEntryId, paragraph, ref, text } from './helpers.ts'
export { authoredEntries } from './data/entries.ts'
export { resolveBody, resolveParagraph, resolveRefNode } from './resolve.ts'
export type { ResolvedInlineNode } from './resolve.ts'
export type {
  AssetRef,
  CompileInput,
  CompileResult,
  CompiledEncyclopediaData,
  Entry,
  EntryDraft,
  EntryIssue,
  EntryIssueCode,
  EntryIssueSeverity,
  EntryOrigin,
  InlineNode,
  Paragraph,
  RefNode,
  TextNode,
} from './types.ts'

/** 把词条列表按标识建成查询表，供渲染器从引用目标直接找到词条。 */
export function createEntryIndex(entries: readonly Entry[]): ReadonlyMap<string, Entry> {
  const index = new Map<string, Entry>()
  for (const entry of entries) index.set(entry.id, entry)
  return index
}
