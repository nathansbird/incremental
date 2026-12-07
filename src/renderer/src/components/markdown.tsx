import type { ReactNode } from 'react'

const INLINE = /`([^`]+)`|\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)|\*\*([^*]+)\*\*|(?<![*\w])\*([^*\s][^*]*)\*(?!\w)|(?<![_\w])_([^_\s][^_]*)_(?!\w)/g

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = m.index
    if (m[1] !== undefined) out.push(<code key={key}>{m[1]}</code>)
    else if (m[2] !== undefined)
      out.push(
        <a key={key} href={m[3]} target="_blank" rel="noreferrer">
          {inline(m[2])}
        </a>
      )
    else if (m[4] !== undefined) out.push(<strong key={key}>{inline(m[4])}</strong>)
    else out.push(<em key={key}>{inline(m[5] ?? m[6])}</em>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())

const isTableRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

/** The Markdown subset agents write briefs in. Lines inside a paragraph keep their breaks, so plain text reads as written. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let paragraph: string[] = []

  const flush = () => {
    if (paragraph.length) blocks.push(<p key={blocks.length}>{inline(paragraph.join('\n'))}</p>)
    paragraph = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) {
      flush()
      continue
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      flush()
      const Tag = (['h1', 'h2', 'h3'] as const)[Math.min(heading[1].length, 3) - 1]
      blocks.push(<Tag key={blocks.length}>{inline(heading[2])}</Tag>)
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush()
      blocks.push(<hr key={blocks.length} />)
      continue
    }
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableRule(lines[i + 1])) {
      flush()
      const head = cells(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      i--
      blocks.push(
        <div key={blocks.length} className="md-table">
          <table>
            <thead>
              <tr>
                {head.map((h, c) => (
                  <th key={c}>{inline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {head.map((_, c) => (
                    <td key={c}>{inline(r[c] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }
    if (LIST_ITEM.test(line)) {
      flush()
      const ordered = /\d/.test(line.match(LIST_ITEM)![2])
      const items: ReactNode[] = []
      while (i < lines.length && LIST_ITEM.test(lines[i])) {
        const [, indent, , body] = lines[i].match(LIST_ITEM)!
        const depth = Math.min(Math.floor(indent.replace(/\t/g, '  ').length / 2), 3)
        items.push(
          <li key={items.length} style={depth ? { marginLeft: depth * 18 } : undefined}>
            {inline(body)}
          </li>
        )
        i++
      }
      i--
      blocks.push(ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>)
      continue
    }
    paragraph.push(trimmed)
  }
  flush()

  return <div className={`md ${className ?? ''}`}>{blocks}</div>
}
