import type { Asset, AssetKind } from '@mmw-devs/xivstrat-reference'

/** 词条关联到游戏素材目录中的哪一条素材。 */
export interface AssetRef {
  readonly kind: AssetKind
  readonly key: string
}

/** 正文里的一段普通文字。 */
export interface TextNode {
  readonly type: 'text'
  readonly text: string
}

/** 正文里的一次词条引用；label 是显示出来的文字，省略时由渲染方取目标词条的标题。 */
export interface RefNode {
  readonly type: 'ref'
  readonly target: string
  readonly label?: string
}

export type InlineNode = TextNode | RefNode

/** 一个段落由若干文字与引用节点组成。 */
export type Paragraph = readonly InlineNode[]

/** 词条来源：由素材目录自动生成，或由手工登记/补充。 */
export type EntryOrigin = 'catalog' | 'authored'

/**
 * 手工维护的词条草稿。
 * 如果 id 与素材目录生成的基础词条相同（例如 `buff:215520`），就是给那条词条补充或覆盖内容；
 * 否则会生成一条独立词条。asset 可省略，此时会自动按 id 关联同名素材。
 */
export interface EntryDraft {
  readonly id: string
  readonly title?: string
  readonly aliases?: readonly string[]
  readonly asset?: AssetRef
  readonly body?: readonly Paragraph[]
}

/** 编译完成的词条，供站点渲染悬停内容使用。 */
export interface Entry {
  readonly id: string
  readonly title: string
  readonly aliases: readonly string[]
  readonly asset?: AssetRef
  readonly body: readonly Paragraph[]
  readonly origin: EntryOrigin
}

export type EntryIssueSeverity = 'error' | 'warning'

export type EntryIssueCode =
  | 'empty-id'
  | 'duplicate-id'
  | 'missing-title'
  | 'unknown-asset'
  | 'asset-mismatch'
  | 'invalid-node'
  | 'empty-text'
  | 'invalid-ref'
  | 'unresolved-ref'
  | 'cycle'

export interface EntryIssue {
  readonly severity: EntryIssueSeverity
  readonly code: EntryIssueCode
  readonly entryId?: string
  readonly target?: string
  readonly message: string
}

export interface CompileInput {
  readonly assets: readonly Asset[]
  readonly drafts?: readonly EntryDraft[]
}

export interface CompileResult {
  readonly entries: readonly Entry[]
  readonly issues: readonly EntryIssue[]
}

/**
 * 渲染器/提示组件消费的编译后数据文件形态（由 scripts/build-data.ts 生成）。
 * entries 中的 RefNode 通过 id 关联，显示文字取 label，缺省取目标词条 title。
 */
export interface CompiledEncyclopediaData {
  readonly formatVersion: 1
  readonly generator: string
  readonly entries: readonly Entry[]
}
