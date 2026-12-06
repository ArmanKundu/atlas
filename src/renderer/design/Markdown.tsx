import { memo, type ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import { Link } from 'react-router'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'
// Chemistry notation: \\ce{H2SO4}, reaction arrows and state symbols.
import 'katex/dist/contrib/mhchem.mjs'
import { wrapBareChem } from '@shared/bare-chem'
import { CALLOUTS, readCallout, type CalloutKind } from '@shared/house-style'
import { cn } from '@/lib/cn'
import { EnergyBlock } from './EnergyBlock'
import { ChartBlock, DiagramBlock, NetworkBlock, SpectrumBlock } from './FigureBlocks'
import { GraphBlock } from './GraphBlock'

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

/**
 * Turns a blockquote that starts with "[!definition] Heading" into a labelled box: the marker is
 * taken out of the text and kept on the blockquote as data for the renderer.
 */
function rehypeCallouts() {
  const walk = (node: HastNode): void => {
    for (const child of node.children ?? []) {
      if (child.type === 'element' && child.tagName === 'blockquote') markCallout(child)
      walk(child)
    }
  }
  return (tree: HastNode) => walk(tree)
}

function markCallout(quote: HastNode): void {
  const para = quote.children?.find((c) => c.type === 'element')
  if (!para || para.tagName !== 'p' || !para.children) return
  const first = para.children[0]
  if (!first || first.type !== 'text' || !first.value) return
  const newline = first.value.indexOf('\n')
  const callout = readCallout(newline < 0 ? first.value : first.value.slice(0, newline))
  if (!callout) return
  // The heading runs to the end of the marker's line, and may hold maths or bold text.
  const title: HastNode[] = callout.title ? [{ type: 'text', value: `${callout.title} ` }] : []
  let rest: HastNode[]
  if (newline >= 0) {
    rest = [{ type: 'text', value: first.value.slice(newline + 1) }, ...para.children.slice(1)]
  } else {
    rest = []
    let done = false
    for (const node of para.children.slice(1)) {
      if (done) rest.push(node)
      else if (node.type === 'text' && node.value?.includes('\n')) {
        const at = node.value.indexOf('\n')
        title.push({ type: 'text', value: node.value.slice(0, at) })
        rest.push({ type: 'text', value: node.value.slice(at + 1) })
        done = true
      } else title.push(node)
    }
  }
  const head: HastNode = {
    type: 'element',
    tagName: 'div',
    properties: { className: ['atlas-callout-head'] },
    children: [
      {
        type: 'element',
        tagName: 'span',
        properties: { className: ['atlas-callout-pill'] },
        children: [{ type: 'text', value: CALLOUTS[callout.kind].label }],
      },
      ...(title.length
        ? [
            {
              type: 'element',
              tagName: 'span',
              properties: { className: ['atlas-callout-title'] },
              children: title,
            },
          ]
        : []),
    ],
  }
  para.children = rest
  const empty = rest.every((c) => c.type === 'text' && !c.value?.trim())
  quote.children = [head, ...(quote.children ?? []).filter((c) => !(empty && c === para))]
  quote.properties = { ...quote.properties, dataCallout: callout.kind }
}

function Callout({ kind, children }: { kind: CalloutKind; children: ReactNode }) {
  return (
    <aside className="atlas-callout" data-tone={CALLOUTS[kind].tone} data-kind={kind}>
      <div className="atlas-callout-body">{children}</div>
    </aside>
  )
}

const DEFAULT_BLOCKS: Record<string, (code: string) => ReactNode> = {
  graph: (code) => <GraphBlock code={code} />,
  energy: (code) => <EnergyBlock code={code} />,
  chart: (code) => <ChartBlock code={code} />,
  network: (code) => <NetworkBlock code={code} />,
  spectrum: (code) => <SpectrumBlock code={code} />,
  diagram: (code) => <DiagramBlock code={code} />,
  svg: (code) => <DiagramBlock code={code} />,
}

/** Models often write \( \) and \[ \]; remark-math reads $ and $$. */
function normaliseMath(source: string): string {
  return (
    wrapBareChem(source)
      .replace(/\\\[([\s\S]*?)\\\]/g, (_, body: string) => `$$${body}$$`)
      .replace(/\\\(([\s\S]*?)\\\)/g, (_, body: string) => `$${body}$`)
      // A one-line $$...$$ (also inside a box) becomes its own display block, centred.
      .replace(
        /^((?:>\s?)*)\$\$((?:(?!\$\$).)+)\$\$[ \t]*$/gm,
        (_, quote: string, body: string) =>
          `${quote.trimEnd()}\n${quote}$$\n${quote}${body}\n${quote}$$\n${quote.trimEnd()}`,
      )
  )
}

/**
 * Renders Markdown with tables and KaTeX maths. Raw HTML in the source is not rendered, so
 * model output and imported text cannot inject markup.
 */
export const Markdown = memo(function Markdown({
  children,
  className,
  blocks,
}: {
  children: string
  className?: string
  /** Fenced blocks rendered as UI instead of code, by language (e.g. `atlas-share`). */
  blocks?: Record<string, (code: string) => ReactNode>
}) {
  const components: Components = {
    a: ({ href, children: label }) => {
      const shared = href?.match(/^atlas:\/\/shared\/([\w-]+)$/)
      if (shared) {
        return (
          <Link
            to={`/shared?item=${shared[1]}`}
            className="text-blue underline-offset-2 hover:underline"
          >
            {label}
          </Link>
        )
      }
      return (
        <a href={href} target="_blank" rel="noreferrer">
          {label}
        </a>
      )
    },
    pre: ({ children: inner, node }) => {
      const code = node?.children[0]
      const lang =
        code && 'properties' in code
          ? (code.properties['className'] as string[] | undefined)
              ?.find((c) => c.startsWith('language-'))
              ?.slice(9)
          : undefined
      const render = lang ? (blocks?.[lang] ?? DEFAULT_BLOCKS[lang]) : undefined
      if (render && code && 'children' in code) {
        const text = code.children.map((c) => ('value' in c ? String(c.value) : '')).join('')
        return <>{render(text)}</>
      }
      return <pre>{inner}</pre>
    },
    blockquote: ({ children: inner, node }) => {
      const kind = node?.properties?.['dataCallout'] as CalloutKind | undefined
      if (kind && kind in CALLOUTS) return <Callout kind={kind}>{inner}</Callout>
      return <blockquote>{inner}</blockquote>
    },
  }
  return (
    <div className={cn('atlas-prose', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeCallouts, rehypeKatex]}
        components={components}
        urlTransform={(url) => (url.startsWith('atlas://shared/') ? url : defaultUrlTransform(url))}
      >
        {normaliseMath(children)}
      </ReactMarkdown>
    </div>
  )
})
