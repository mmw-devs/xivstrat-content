import type { Entry, InlineNode, Paragraph, RefNode } from './types.ts'

/** 渲染器可直接消费的正文节点：普通文字，或已解析到目标词条的引用。 */
export type ResolvedInlineNode =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'ref'; readonly target: Entry; readonly label: string }

/**
 * 解析一次词条引用。目标必须存在于索引中，否则返回 undefined；
 * 引用自带 label 时显示 label，否则显示目标词条的标题。
 */
export function resolveRefNode(
  node: RefNode,
  index: ReadonlyMap<string, Entry>,
): ResolvedInlineNode | undefined {
  const target = index.get(node.target)
  if (!target) return undefined
  const label = typeof node.label === 'string' && node.label.trim() !== '' ? node.label : target.title
  return { type: 'ref', target, label }
}

/**
 * 把一段正文解析成渲染器可直接消费的节点数组。
 * 只要有一个引用目标不存在就返回 undefined，不猜测、不降级成普通文字。
 */
export function resolveParagraph(
  paragraph: Paragraph,
  index: ReadonlyMap<string, Entry>,
): readonly ResolvedInlineNode[] | undefined {
  const resolved: ResolvedInlineNode[] = []
  for (const node of paragraph) {
    if (node.type === 'text') {
      resolved.push({ type: 'text', text: node.text })
      continue
    }
    const value = resolveRefNode(node, index)
    if (!value) return undefined
    resolved.push(value)
  }
  return resolved
}

export function resolveBody(
  body: readonly Paragraph[],
  index: ReadonlyMap<string, Entry>,
): readonly (readonly ResolvedInlineNode[])[] | undefined {
  const paragraphs: (readonly ResolvedInlineNode[])[] = []
  for (const paragraph of body) {
    const resolved = resolveParagraph(paragraph, index)
    if (!resolved) return undefined
    paragraphs.push(resolved)
  }
  return paragraphs
}
