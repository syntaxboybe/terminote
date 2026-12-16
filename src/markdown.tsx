import type { ReactNode } from 'react'

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function renderMarkdown(body: string): ReactNode[] {
  return body.split('\n').map((line, index) => {
    if (!line) return <br key={index} />
    const headingLevel = line.startsWith('### ') ? 3 : line.startsWith('## ') ? 2 : line.startsWith('# ') ? 1 : 0
    const isListItem = line.startsWith('- ')
    const isBlockquote = line.startsWith('> ')
    const prefixLength = headingLevel === 3 ? 4 : headingLevel === 2 ? 3 : headingLevel === 1 || isListItem || isBlockquote ? 2 : 0
    const safe = escapeHtml(line.slice(prefixLength))
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    if (headingLevel === 3) return <h3 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (headingLevel === 2) return <h2 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (headingLevel === 1) return <h1 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (isListItem) return <li key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (isBlockquote) return <blockquote key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    return <p key={index} dangerouslySetInnerHTML={{ __html: safe }} />
  })
}
