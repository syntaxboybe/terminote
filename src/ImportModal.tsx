import { useEffect, useState } from 'react'
import { summarizeImportPayload } from './workspaceTransfer'
import type { ParsedImportPayload } from './workspaceTransfer'

export type ImportConfirmOptions = {
  mode: 'merge' | 'replace'
  applyPreferences: boolean
}

type ImportModalProps = {
  payload: ParsedImportPayload
  onCancel: () => void
  onConfirm: (options: ImportConfirmOptions) => void
}

function plural(count: number, singular: string, pluralWord = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralWord}`
}

export default function ImportModal({ payload, onCancel, onConfirm }: ImportModalProps) {
  const summary = summarizeImportPayload(payload)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [applyPreferences, setApplyPreferences] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCancel()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  function selectMode(nextMode: 'merge' | 'replace') {
    setMode(nextMode)
    if (summary.hasPreferences) {
      setApplyPreferences(nextMode === 'replace')
    }
  }

  const notesStat = summary.trashedNotes > 0
    ? `${plural(summary.totalNotes, 'note')} (${summary.trashedNotes} trashed)`
    : plural(summary.totalNotes, 'note')

  const foldersStat = summary.emptyFolders > 0
    ? `${plural(summary.totalFolders, 'folder')} (${summary.emptyFolders} empty)`
    : plural(summary.totalFolders, 'folder')

  const imagesStat = summary.sketchCount > 0
    ? `${plural(summary.imageCount, 'image')} (${plural(summary.sketchCount, 'sketch', 'sketches')})`
    : plural(summary.imageCount, 'image')

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
      >
        <p className="import-modal-eyebrow">{payload.label}</p>
        <h2 id="import-modal-title">Import workspace data</h2>

        <dl className="import-summary-grid">
          <div>
            <dt>Notes</dt>
            <dd>{notesStat}</dd>
          </div>
          <div>
            <dt>Folders</dt>
            <dd>{foldersStat}</dd>
          </div>
          {summary.imageCount > 0 && (
            <div>
              <dt>Media</dt>
              <dd>{imagesStat}</dd>
            </div>
          )}
          {payload.hiddenFolders.length > 0 && (
            <div>
              <dt>Hidden</dt>
              <dd>{plural(payload.hiddenFolders.length, 'hidden folder')}</dd>
            </div>
          )}
        </dl>

        {payload.allowReplace && (
          <div className="import-mode-group" role="group" aria-label="Import mode">
            <button
              type="button"
              className={`import-mode-btn ${mode === 'merge' ? 'active' : ''}`}
              aria-pressed={mode === 'merge'}
              onClick={() => selectMode('merge')}
            >
              <strong>Merge into device</strong>
              <span>Keep current data and add incoming notes &amp; folders.</span>
            </button>
            <button
              type="button"
              className={`import-mode-btn danger ${mode === 'replace' ? 'active' : ''}`}
              aria-pressed={mode === 'replace'}
              onClick={() => selectMode('replace')}
            >
              <strong>Replace all data</strong>
              <span>Downloads a safety backup first, then replaces this device.</span>
            </button>
          </div>
        )}

        {summary.hasPreferences && (
          <label className="import-prefs-toggle">
            <input
              type="checkbox"
              checked={applyPreferences}
              onChange={(event) => setApplyPreferences(event.target.checked)}
            />
            <span>Apply theme, font &amp; corner radius from archive</span>
          </label>
        )}

        {mode === 'replace' && (
          <p className="import-warning">
            A safety backup (.zip) of your current workspace will download automatically before replacing.
          </p>
        )}

        <div className="modal-actions">
          <button type="button" onClick={onCancel}>[cancel]</button>
          <button
            type="button"
            className={mode === 'replace' ? 'danger' : 'primary-button'}
            onClick={() => onConfirm({ mode, applyPreferences: summary.hasPreferences && applyPreferences })}
          >
            {mode === 'replace' ? '[replace all]' : '[merge data]'}
          </button>
        </div>
      </div>
    </div>
  )
}
