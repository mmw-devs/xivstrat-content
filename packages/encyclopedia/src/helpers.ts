import { formatAssetId } from '@xivstrat/game-assets'
import type { AssetKind } from '@xivstrat/game-assets'
import type { InlineNode, Paragraph, RefNode, TextNode } from './types.ts'

/** 素材对应的基础词条标识，例如 buff + 215520 → buff:215520。 */
export function assetEntryId(kind: AssetKind, id: string): string {
  return formatAssetId(kind, id)
}

export function text(value: string): TextNode {
  return { type: 'text', text: value }
}

export function ref(target: string, label?: string): RefNode {
  return label === undefined ? { type: 'ref', target } : { type: 'ref', target, label }
}

export function paragraph(...nodes: InlineNode[]): Paragraph {
  return nodes
}
