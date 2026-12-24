import type { ReactNode } from 'react'
import { isSafeImageSrc, parseLocalImageId } from './noteImages'
import type { StoredImage } from './noteImages'

export type RenderMarkdownOptions = {
  images?: Record<string, StoredImage>
  onCopyImage?: (resolvedSrc: string, alt: string, imageKey: string) => void
  copiedImageKey?: string | null
}

const STANDALONE_IMAGE_PATTERN = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function formatInlineHtml(text: string) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

function resolveDisplaySrc(src: string, images?: Record<string, StoredImage>): string | null {
  if (!isSafeImageSrc(src)) return null
  const localId = parseLocalImageId(src)
  if (localId) return images?.[localId]?.dataUrl ?? null
  return src
}

function renderImageFigure(
  alt: string,
  src: string,
  key: string,
  options?: RenderMarkdownOptions,
): ReactNode {
  const displayAlt = alt.trim() || 'image'
  const resolvedSrc = resolveDisplaySrc(src, options?.images)
  if (!resolvedSrc) {
    return (
      <figure key={key} className="md-image md-image-unavailable">
        <span className="md-image-missing">{`[image unavailable: ${displayAlt}]`}</span>
      </figure>
    )
  }
  const copied = options?.copiedImageKey === key
  return (
    <figure key={key} className="md-image">
      <img src={resolvedSrc} alt={displayAlt} loading="lazy" referrerPolicy="no-referrer" />
      <figcaption className="md-image-bar">
        <span className="md-image-caption">{displayAlt}</span>
        {options?.onCopyImage && (
          <button
            type="button"
            className="md-image-copy"
            aria-label={`Copy image ${displayAlt}`}
            onClick={() => options.onCopyImage?.(resolvedSrc, displayAlt, key)}
          >
            {copied ? '[copied]' : '[copy]'}
          </button>
        )}
      </figcaption>
    </figure>
  )
}

export function renderMarkdown(body: string, options?: RenderMarkdownOptions): ReactNode[] {
  return body.split('\n').map((line, index) => {
    if (!line) return <br key={index} />
    const standalone = line.match(STANDALONE_IMAGE_PATTERN)
    if (standalone && isSafeImageSrc(standalone[2])) {
      return renderImageFigure(standalone[1], standalone[2], `md-img-${index}-${standalone[2]}`, options)
    }
    const headingLevel = line.startsWith('### ') ? 3 : line.startsWith('## ') ? 2 : line.startsWith('# ') ? 1 : 0
    const isListItem = line.startsWith('- ')
    const isBlockquote = line.startsWith('> ')
    const prefixLength = headingLevel === 3 ? 4 : headingLevel === 2 ? 3 : headingLevel === 1 || isListItem || isBlockquote ? 2 : 0
    const safe = formatInlineHtml(line.slice(prefixLength))
    if (headingLevel === 3) return <h3 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (headingLevel === 2) return <h2 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (headingLevel === 1) return <h1 key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (isListItem) return <li key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    if (isBlockquote) return <blockquote key={index} dangerouslySetInnerHTML={{ __html: safe }} />
    return <p key={index} dangerouslySetInnerHTML={{ __html: safe }} />
  })
}
