import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ClipboardEvent, DragEvent, FormEvent } from 'react'
import { renderMarkdown } from './markdown'
import { canCaptureNativeCamera, canRecognizeNativeText, captureNativeCameraPhoto } from './nativeBridge'
import {
  isVisionAiConfigured,
  loadOcrConfig,
  prepareScanImage,
  PROVIDER_DEFAULTS,
  runScanOcr,
  saveOcrConfig,
} from './scanOcr'
import type { OcrConfig, OcrEngineMode, OcrProvider } from './scanOcr'

export type ScanModalProps = {
  initialPhotoDataUrl?: string
  prepareImageImpl?: typeof prepareScanImage
  fetchImpl?: typeof fetch
  onInsert: (payload: { markdown: string; photoDataUrl?: string }) => Promise<void> | void
  onCancel: () => void
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Could not read image file.'))
    }
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.readAsDataURL(file)
  })
}

export default function ScanModal({
  initialPhotoDataUrl,
  prepareImageImpl = prepareScanImage,
  fetchImpl,
  onInsert,
  onCancel,
}: ScanModalProps) {
  const [config, setConfig] = useState<OcrConfig>(() => loadOcrConfig())
  const [engine, setEngine] = useState<OcrEngineMode>(() => {
    const loaded = loadOcrConfig()
    if (loaded.preferredEngine === 'ai' && isVisionAiConfigured(loaded)) return 'ai'
    return 'offline'
  })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [draftConfig, setDraftConfig] = useState<OcrConfig>(() => loadOcrConfig())

  const [rawPhotoUrl, setRawPhotoUrl] = useState<string>(initialPhotoDataUrl ?? '')
  const [preparedPhotoUrl, setPreparedPhotoUrl] = useState<string>(initialPhotoDataUrl ?? '')
  const [rotateTurns, setRotateTurns] = useState(0)
  const [enhance, setEnhance] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [engineUsed, setEngineUsed] = useState('')

  const [markdown, setMarkdown] = useState('')
  const [reviewTab, setReviewTab] = useState<'edit' | 'preview'>('edit')
  const [attachPhoto, setAttachPhoto] = useState(false)
  const [inserting, setInserting] = useState(false)

  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!rawPhotoUrl) return
    let cancelled = false
    void prepareImageImpl(rawPhotoUrl, { rotateQuarterTurns: rotateTurns, enhance })
      .then((nextUrl) => {
        if (!cancelled) setPreparedPhotoUrl(nextUrl)
      })
      .catch(() => {
        if (!cancelled) setPreparedPhotoUrl(rawPhotoUrl)
      })
    return () => {
      cancelled = true
    }
  }, [rawPhotoUrl, rotateTurns, enhance, prepareImageImpl])

  const activePhotoUrl = rawPhotoUrl ? (preparedPhotoUrl || rawPhotoUrl) : ''

  async function acceptImageFile(file: File | null | undefined) {
    if (!file || !file.type.startsWith('image/')) return
    setErrorMessage('')
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setRawPhotoUrl(dataUrl)
      setRotateTurns(0)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not load image.')
    }
  }

  async function handleTakePhoto() {
    setErrorMessage('')
    if (canCaptureNativeCamera()) {
      try {
        setStatusMessage('Opening camera…')
        const dataUrl = await captureNativeCameraPhoto()
        setRawPhotoUrl(dataUrl)
        setRotateTurns(0)
        setStatusMessage('')
      } catch (error) {
        setStatusMessage('')
        const msg = error instanceof Error ? error.message : 'Camera capture failed.'
        if (!/cancelled/i.test(msg)) setErrorMessage(msg)
      }
      return
    }
    cameraInputRef.current?.click()
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    void acceptImageFile(file)
  }

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    const items = event.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          event.preventDefault()
          void acceptImageFile(file)
          return
        }
      }
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    const file = event.dataTransfer?.files?.[0]
    void acceptImageFile(file)
  }

  function handleSelectProvider(provider: OcrProvider) {
    const defaults = PROVIDER_DEFAULTS[provider]
    setDraftConfig((curr) => ({
      ...curr,
      provider,
      model: defaults.model,
      endpoint: defaults.endpoint,
    }))
  }

  function handleSaveSettings(event: FormEvent) {
    event.preventDefault()
    const normalized: OcrConfig = {
      ...draftConfig,
      preferredEngine: isVisionAiConfigured(draftConfig) ? 'ai' : draftConfig.preferredEngine,
      apiKey: draftConfig.apiKey.trim(),
      model: draftConfig.model.trim() || PROVIDER_DEFAULTS[draftConfig.provider].model,
      endpoint: draftConfig.endpoint.trim() || PROVIDER_DEFAULTS[draftConfig.provider].endpoint,
    }
    setConfig(normalized)
    saveOcrConfig(normalized)
    if (isVisionAiConfigured(normalized)) setEngine('ai')
    setSettingsOpen(false)
    setErrorMessage('')
  }

  async function handleExtractMarkdown() {
    if (!activePhotoUrl) return
    setScanning(true)
    setErrorMessage('')
    setStatusMessage('Preparing image…')
    try {
      const processed = await prepareImageImpl(rawPhotoUrl || activePhotoUrl, {
        rotateQuarterTurns: rotateTurns,
        enhance,
      })
      setPreparedPhotoUrl(processed)
      const nextConfig: OcrConfig = { ...config, preferredEngine: engine }
      setConfig(nextConfig)
      saveOcrConfig(nextConfig)

      const result = await runScanOcr({
        imageDataUrl: processed,
        engine,
        config: nextConfig,
        fetchImpl,
        onProgress: (msg) => setStatusMessage(msg),
      })
      setMarkdown(result.markdown)
      setEngineUsed(result.engineLabel)
      setReviewTab('edit')
      setStatusMessage('')
    } catch (error) {
      setStatusMessage('')
      setErrorMessage(error instanceof Error ? error.message : 'Failed to extract Markdown.')
    } finally {
      setScanning(false)
    }
  }

  async function handleInsert() {
    const cleaned = markdown.trim()
    if (!cleaned || inserting) return
    setInserting(true)
    try {
      await onInsert({
        markdown: cleaned,
        photoDataUrl: attachPhoto && activePhotoUrl ? activePhotoUrl : undefined,
      })
    } finally {
      setInserting(false)
    }
  }

  const aiReady = isVisionAiConfigured(config)

  return (
    <div
      className="modal-backdrop scan-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !scanning && !inserting) onCancel()
      }}
    >
      <section
        ref={dialogRef}
        className="scan-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Scan handwritten note to Markdown"
        tabIndex={-1}
        onPaste={handlePaste}
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !scanning && !inserting) {
            event.preventDefault()
            event.stopPropagation()
            onCancel()
          }
        }}
      >
        <div className="scan-modal-head">
          <div>
            <p className="modal-eyebrow">handwriting to markdown</p>
            <h2>Scan Note</h2>
          </div>
          <div className="scan-head-actions">
            <button
              type="button"
              className={`mini-button ${settingsOpen ? 'active' : ''}`}
              aria-label="AI OCR settings"
              aria-expanded={settingsOpen}
              onClick={() => {
                setDraftConfig(config)
                setSettingsOpen((open) => !open)
              }}
            >
              [ai settings]
            </button>
            <button type="button" className="mini-button" aria-label="Close scan dialog" onClick={onCancel}>
              [close]
            </button>
          </div>
        </div>

        <div className="scan-modal-body">
          {settingsOpen && (
            <form className="scan-settings-box" onSubmit={handleSaveSettings}>
              <div className="scan-settings-tabs" role="tablist" aria-label="Vision AI provider">
                {(['gemini', 'openai', 'ollama'] as OcrProvider[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={draftConfig.provider === item}
                    className={draftConfig.provider === item ? 'active' : undefined}
                    onClick={() => handleSelectProvider(item)}
                  >
                    {`[${item}]`}
                  </button>
                ))}
              </div>
              <p className="sync-hint">
                Stored only in this device&apos;s localStorage (never exported in workspace backups). Best for messy cursive handwriting, tables, and diagrams.
              </p>
              {draftConfig.provider !== 'ollama' && (
                <label className="sync-field">
                  <span>API key</span>
                  <div className="sync-token-row">
                    <input
                      type={showKey ? 'text' : 'password'}
                      aria-label="API key"
                      value={draftConfig.apiKey}
                      onChange={(event) => setDraftConfig((curr) => ({ ...curr, apiKey: event.target.value }))}
                      placeholder={draftConfig.provider === 'gemini' ? 'AIza...' : 'sk-...'}
                    />
                    <button
                      type="button"
                      className="mini-button sync-toggle-token"
                      onClick={() => setShowKey((v) => !v)}
                    >
                      {showKey ? '[hide]' : '[show]'}
                    </button>
                  </div>
                </label>
              )}
              <label className="sync-field">
                <span>Model</span>
                <input
                  type="text"
                  aria-label="Vision model"
                  value={draftConfig.model}
                  onChange={(event) => setDraftConfig((curr) => ({ ...curr, model: event.target.value }))}
                />
              </label>
              <label className="sync-field">
                <span>Endpoint URL</span>
                <input
                  type="url"
                  aria-label="Endpoint URL"
                  value={draftConfig.endpoint}
                  onChange={(event) => setDraftConfig((curr) => ({ ...curr, endpoint: event.target.value }))}
                />
              </label>
              <div className="scan-settings-foot">
                <button type="button" className="mini-button" onClick={() => setSettingsOpen(false)}>
                  [cancel]
                </button>
                <button type="submit" className="primary-button" aria-label="Save AI settings">
                  [save settings]
                </button>
              </div>
            </form>
          )}

          <div className="scan-capture-row">
            <button
              type="button"
              className="primary-button"
              aria-label="Take photo with camera"
              onClick={() => void handleTakePhoto()}
            >
              [take photo]
            </button>
            <button
              type="button"
              className="mini-button"
              aria-label="Choose photo from device"
              onClick={() => galleryInputRef.current?.click()}
            >
              [choose photo]
            </button>
            <div className="scan-engine-tabs" role="tablist" aria-label="OCR engine">
              <button
                type="button"
                role="tab"
                aria-selected={engine === 'offline'}
                className={engine === 'offline' ? 'active' : undefined}
                onClick={() => setEngine('offline')}
              >
                [offline]
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={engine === 'ai'}
                className={engine === 'ai' ? 'active' : undefined}
                onClick={() => setEngine('ai')}
              >
                {aiReady ? '[vision ai]' : '[vision ai · setup]'}
              </button>
            </div>
            <input
              ref={cameraInputRef}
              className="sr-only-file-input"
              type="file"
              aria-label="Capture photo from camera"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
            />
            <input
              ref={galleryInputRef}
              className="sr-only-file-input"
              type="file"
              aria-label="Choose photo file"
              accept="image/*"
              onChange={handleFileChange}
            />
          </div>

          {!activePhotoUrl ? (
            <div className="scan-dropzone">
              <p>
                Snap a handwritten notebook page, whiteboard, or printed sheet — or paste (<code>Ctrl+V</code>) / drop an image here.
              </p>
              <span>
                {canRecognizeNativeText()
                  ? 'Offline mode uses Android ML Kit on-device. Switch to [vision ai] for messy cursive & tables.'
                  : 'Offline mode runs browser OCR on demand. Switch to [vision ai] (Gemini / OpenAI / local Ollama) for best handwriting accuracy.'}
              </span>
            </div>
          ) : (
            <div className="scan-preview-card">
              <div className="scan-preview-frame">
                <img src={activePhotoUrl} alt="Captured note preview" />
              </div>
              <div className="scan-preview-tools">
                <button
                  type="button"
                  className="mini-button"
                  aria-label="Rotate photo 90 degrees"
                  onClick={() => setRotateTurns((t) => (t + 1) % 4)}
                >
                  [rotate 90°]
                </button>
                <button
                  type="button"
                  className={`mini-button ${enhance ? 'active' : ''}`}
                  aria-label="Toggle high-contrast enhance"
                  aria-pressed={enhance}
                  onClick={() => setEnhance((v) => !v)}
                >
                  {enhance ? '[enhanced]' : '[enhance]'}
                </button>
                <button
                  type="button"
                  className="primary-button"
                  aria-label="Extract Markdown from photo"
                  disabled={scanning}
                  onClick={() => void handleExtractMarkdown()}
                >
                  {scanning ? '[scanning…]' : markdown ? '[re-scan]' : '[extract markdown]'}
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <p className="scan-status" role="status" aria-live="polite">
              {statusMessage}
            </p>
          )}

          {errorMessage && (
            <p className="sync-error" role="alert">
              {errorMessage}
            </p>
          )}

          {(markdown || engineUsed) && (
            <div className="scan-result-box">
              <div className="scan-result-head">
                <div className="scan-engine-tabs" role="tablist" aria-label="Extracted Markdown view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'edit'}
                    className={reviewTab === 'edit' ? 'active' : undefined}
                    onClick={() => setReviewTab('edit')}
                  >
                    [edit]
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'preview'}
                    className={reviewTab === 'preview' ? 'active' : undefined}
                    onClick={() => setReviewTab('preview')}
                  >
                    [preview]
                  </button>
                </div>
                {engineUsed && <span className="scan-engine-badge">{engineUsed}</span>}
              </div>

              {reviewTab === 'edit' ? (
                <textarea
                  className="scan-markdown-input"
                  aria-label="Extracted Markdown"
                  rows={8}
                  value={markdown}
                  onChange={(event) => setMarkdown(event.target.value)}
                />
              ) : (
                <div className="scan-markdown-preview markdown-preview">
                  {renderMarkdown(markdown)}
                </div>
              )}

              <label className="scan-attach-toggle">
                <input
                  type="checkbox"
                  checked={attachPhoto}
                  onChange={(event) => setAttachPhoto(event.target.checked)}
                />
                <span>Also attach original photo below Markdown</span>
              </label>
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="modal-cancel" onClick={onCancel} disabled={inserting}>
            <span>[cancel]</span>
          </button>
          <button
            type="button"
            className="modal-confirm rename-submit"
            aria-label="Insert Markdown into note"
            disabled={!markdown.trim() || scanning || inserting}
            onClick={() => void handleInsert()}
          >
            <span>{inserting ? '[inserting…]' : '[insert markdown]'}</span>
          </button>
        </div>
      </section>
    </div>
  )
}
