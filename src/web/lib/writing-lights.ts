import { Extension, type Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { firstSentence, type Lights } from '@/lib/writing-checks'

// The words a writing check means, lit in the text when the person presses the check: the first
// sentence, or each word it found. The words are found again in the document as it is, so they stay
// lit while the person writes around them, and go when they are gone.

const key = new PluginKey<Lights | null>('writingLights')

/** How a lit word looks: as the review marks the words a source says (source-review.tsx). */
const LIT =
  'rounded-xs bg-[var(--mark-link)] box-decoration-clone underline decoration-[var(--mark-link-line)] decoration-2 underline-offset-3'

type Range = { from: number; to: number }

/**
 * A block's text as agents read it, a mention as its words, with where each character is in the
 * document: a mention's words all stand on the mention.
 */
function readBlock(block: Node, start: number) {
  let text = ''
  const at: Range[] = []
  block.forEach((child, offset) => {
    const pos = start + offset
    const label = (child.attrs as { label?: unknown }).label
    const words = child.isText ? (child.text ?? '') : typeof label === 'string' ? label : ''
    for (let i = 0; i < words.length; i++)
      at.push(
        child.isText ? { from: pos + i, to: pos + i + 1 } : { from: pos, to: pos + child.nodeSize },
      )
    text += words
  })
  return { text, at }
}

/** The document range of characters `from` to `to` of a block read by readBlock. */
const span = (at: Range[], from: number, to: number): Range => ({
  from: at[from]!.from,
  to: at[to - 1]!.to,
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Where the words a check means are in a document: the first block's first sentence, or each word. */
export function lightRanges(doc: Node, lights: Lights): Range[] {
  const blocks: ReturnType<typeof readBlock>[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    blocks.push(readBlock(node, pos + 1))
    return false
  })
  const ranges: Range[] = []
  if (lights.sentence) {
    const first = blocks.find((b) => b.text.trim())
    if (first) {
      const lead = firstSentence(first.text)
      const from = first.text.indexOf(lead)
      if (lead && from >= 0) ranges.push(span(first.at, from, from + lead.length))
    }
  }
  const words = [...new Set(lights.words)].filter(Boolean).sort((a, b) => b.length - a.length)
  if (words.length) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}])`,
      'gu',
    )
    for (const block of blocks)
      for (const m of block.text.matchAll(pattern))
        ranges.push(span(block.at, m.index, m.index + m[0].length))
  }
  return ranges
}

/** Lights what a check means in the editor's text, or puts the lights out with null. */
export function setLights(editor: Editor, lights: Lights | null) {
  if (editor.isDestroyed) return
  editor.view.dispatch(editor.state.tr.setMeta(key, lights).setMeta('addToHistory', false))
}

/** The first lit word's element, to bring into view. */
export function firstLit(editor: Editor): HTMLElement | null {
  return editor.view.dom.querySelector<HTMLElement>('[data-lit]')
}

export const WritingLights = Extension.create({
  name: 'writingLights',
  addProseMirrorPlugins() {
    return [
      new Plugin<Lights | null>({
        key,
        state: {
          init: () => null,
          apply: (tr, lights) => {
            const next = tr.getMeta(key) as Lights | null | undefined
            return next === undefined ? lights : next
          },
        },
        props: {
          decorations(state) {
            const lights = key.getState(state)
            if (!lights) return null
            return DecorationSet.create(
              state.doc,
              lightRanges(state.doc, lights).map((r) =>
                Decoration.inline(r.from, r.to, { class: LIT, 'data-lit': '' }),
              ),
            )
          },
        },
      }),
    ]
  },
})
