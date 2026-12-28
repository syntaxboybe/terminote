import { useState } from 'react'
import type { FormEvent } from 'react'
import { DEFAULT_BRIDGE_URL } from './bridgeSync'
import type { BridgeStatus } from './bridgeSync'

export type SyncMode = 'browser' | 'folder' | 'bridge'

type SyncModalProps = {
  mode: SyncMode
  folderName: string | null
  folderSupported: boolean
  bridgeUrl: string
  bridgeToken: string
  bridgeStatus: BridgeStatus
  lastSyncedAt: number | null
  syncBusy: boolean
  syncError: string | null
  onClose: () => void
  onConnectFolder: () => Promise<void>
  onConnectBridge: (url: string, token: string) => Promise<void>
  onTestBridge: (url: string) => Promise<string>
  onSyncNow: () => Promise<void>
  onDisconnect: () => void
}

type AgentTab = 'antigravity' | 'claude' | 'codex'

const AGENT_TABS: AgentTab[] = ['antigravity', 'claude', 'codex']

const AGENT_SNIPPETS: Record<AgentTab, { label: string; format: string; wrap: boolean; hint: string; code: string }> = {
  antigravity: {
    label: 'Antigravity',
    format: 'mcp_config.json',
    wrap: false,
    hint: 'Add to your Antigravity MCP server config (~/.gemini/config/mcp_config.json):',
    code: `{
  "mcpServers": {
    "terminote": {
      "command": "npx",
      "args": ["-y", "terminote-mcp", "--vault", "~/terminote-vault"]
    }
  }
}`,
  },
  claude: {
    label: 'Claude Code',
    format: 'cli',
    wrap: true,
    hint: 'Register once via Claude Code CLI (no repo clone required):',
    code: 'claude mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault',
  },
  codex: {
    label: 'Codex CLI',
    format: 'cli',
    wrap: true,
    hint: 'Register once via OpenAI Codex CLI (no repo clone required):',
    code: 'codex mcp add terminote -- npx -y terminote-mcp --vault ~/terminote-vault',
  },
}

const BRIDGE_COMMAND = 'npx -y terminote-mcp bridge --vault ~/terminote-vault'

export default function SyncModal({
  mode,
  folderName,
  folderSupported,
  bridgeUrl,
  bridgeToken,
  bridgeStatus,
  lastSyncedAt,
  syncBusy,
  syncError,
  onClose,
  onConnectFolder,
  onConnectBridge,
  onTestBridge,
  onSyncNow,
  onDisconnect,
}: SyncModalProps) {
  const [urlDraft, setUrlDraft] = useState(bridgeUrl || DEFAULT_BRIDGE_URL)
  const [tokenDraft, setTokenDraft] = useState(bridgeToken)
  const [showToken, setShowToken] = useState(false)
  const [agentTab, setAgentTab] = useState<AgentTab>('antigravity')
  const [testNotice, setTestNotice] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const statusText = mode === 'folder'
    ? `Local folder: ${folderName || 'connected'}`
    : mode === 'bridge'
      ? `Live bridge: ${bridgeStatus}`
      : 'Browser storage only (not synced to disk)'

  async function handleCopy(key: string, text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        setCopiedKey(key)
        window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600)
      }
    } catch {
      // Ignore clipboard failure.
    }
  }

  async function handleBridgeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTestNotice(null)
    await onConnectBridge(urlDraft, tokenDraft)
  }

  async function handleTestClick() {
    setTestNotice(null)
    try {
      const result = await onTestBridge(urlDraft)
      setTestNotice(result)
    } catch (error) {
      setTestNotice(error instanceof Error ? error.message : 'Bridge check failed.')
    }
  }

  const activeSnippet = AGENT_SNIPPETS[agentTab]

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="sync-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-modal-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }}
      >
        <div className="modal-copy">
          <p className="modal-eyebrow">hybrid vault &amp; agent bridge</p>
          <h2 id="sync-modal-title">Sync &amp; Agent Bridge</h2>
          <p>Sync Terminote notes to a local Markdown vault so Antigravity, Claude Code, and Codex can read and write notes directly.</p>
        </div>

        <div className={`sync-status-bar ${mode !== 'browser' ? 'active' : ''} sync-status-${mode === 'bridge' ? bridgeStatus : mode}`} role="status">
          <div className="sync-status-meta">
            <span className="sync-status-line">
              <i className="sync-status-dot" aria-hidden="true" />
              <strong>{statusText}</strong>
            </span>
            {lastSyncedAt && (
              <span>{`Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}</span>
            )}
          </div>
          {mode !== 'browser' && (
            <div className="sync-status-actions">
              <button type="button" onClick={() => void onSyncNow()} disabled={syncBusy} aria-label="Sync now">
                {syncBusy ? '[syncing...]' : '[sync now]'}
              </button>
              <button type="button" className="danger" onClick={onDisconnect} aria-label="Disconnect sync">
                [disconnect]
              </button>
            </div>
          )}
        </div>

        {syncError && <p className="sync-error" role="alert">{syncError}</p>}

        <div className="sync-section">
          <div className="sync-section-head">
            <h3><span className="sync-step-badge">01</span> Local Folder Vault <span className="sync-section-meta">Chromium · zero daemon</span></h3>
            <button
              type="button"
              className="primary-button"
              disabled={!folderSupported || syncBusy}
              aria-label="Connect local folder"
              onClick={() => void onConnectFolder()}
            >
              {mode === 'folder' ? '[switch folder]' : '[connect folder]'}
            </button>
          </div>
          <p className="sync-hint">
            {folderSupported
              ? 'Pick ~/terminote-vault/ to read and write real .md files directly (auto-syncs every 2s and on tab focus).'
              : 'File System Access API is not available in this browser. Use Local Bridge below for Firefox/Safari.'}
          </p>
        </div>

        <div className="sync-section">
          <div className="sync-section-head">
            <h3><span className="sync-step-badge">02</span> Localhost Live Bridge <span className="sync-section-meta">Chromium + Firefox · instant SSE</span></h3>
          </div>
          <p className="sync-hint">Run in any terminal (Node 20+, no repo clone needed), then paste the printed pairing token below:</p>
          <div className="sync-code-box">
            <div className="sync-code-head">
              <span className="sync-code-label">bridge</span>
              <button
                type="button"
                className={`mini-button sync-copy-button ${copiedKey === 'bridge' ? 'copied' : ''}`}
                aria-label="Copy bridge start command"
                onClick={() => void handleCopy('bridge', BRIDGE_COMMAND)}
              >
                {copiedKey === 'bridge' ? '[copied]' : '[copy]'}
              </button>
            </div>
            <pre className="sync-code-wrap"><code>{BRIDGE_COMMAND}</code></pre>
          </div>
          <form className="sync-bridge-form" onSubmit={(event) => void handleBridgeSubmit(event)}>
            <label className="sync-field">
              <span>Bridge URL</span>
              <input
                type="text"
                aria-label="Bridge URL"
                value={urlDraft}
                onChange={(event) => setUrlDraft(event.target.value)}
                placeholder={DEFAULT_BRIDGE_URL}
              />
            </label>
            <div className="sync-field">
              <label htmlFor="sync-bridge-token">Pairing token</label>
              <div className="sync-token-row">
                <input
                  id="sync-bridge-token"
                  type={showToken ? 'text' : 'password'}
                  aria-label="Bridge pairing token"
                  value={tokenDraft}
                  onChange={(event) => setTokenDraft(event.target.value)}
                  placeholder="Paste token printed by npx -y terminote-mcp bridge"
                />
                <button
                  type="button"
                  className="mini-button sync-toggle-token"
                  aria-label={showToken ? 'Hide pairing token' : 'Show pairing token'}
                  onClick={() => setShowToken((value) => !value)}
                >
                  {showToken ? '[hide]' : '[show]'}
                </button>
              </div>
            </div>
            <div className="sync-bridge-buttons">
              <button type="button" className="mini-button" aria-label="Test bridge connection" onClick={() => void handleTestClick()}>
                [test]
              </button>
              <button type="submit" className="primary-button" disabled={syncBusy || !tokenDraft.trim()} aria-label="Connect local bridge">
                [connect bridge]
              </button>
            </div>
            {testNotice && <p className="sync-hint">{testNotice}</p>}
          </form>
        </div>

        <div className="sync-section">
          <div className="sync-section-head">
            <h3><span className="sync-step-badge">03</span> Agent MCP Setup <span className="sync-section-meta">zero clone · npx</span></h3>
            <div className="sync-agent-tabs" role="tablist" aria-label="Agent setup target">
              {AGENT_TABS.map((tab, index) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={agentTab === tab}
                  className={agentTab === tab ? 'active' : undefined}
                  onClick={() => setAgentTab(tab)}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                      event.preventDefault()
                      event.stopPropagation()
                      const delta = event.key === 'ArrowRight' ? 1 : -1
                      const nextTab = AGENT_TABS[(index + delta + AGENT_TABS.length) % AGENT_TABS.length]
                      setAgentTab(nextTab)
                      const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                      buttons?.[(index + delta + AGENT_TABS.length) % AGENT_TABS.length]?.focus()
                    }
                  }}
                >
                  {`[${AGENT_SNIPPETS[tab].label.toLowerCase()}]`}
                </button>
              ))}
            </div>
          </div>
          <p className="sync-hint">{activeSnippet.hint}</p>
          <div className="sync-code-box">
            <div className="sync-code-head">
              <span className="sync-code-label">{activeSnippet.format}</span>
              <button
                type="button"
                className={`mini-button sync-copy-button ${copiedKey === agentTab ? 'copied' : ''}`}
                aria-label={`Copy ${activeSnippet.label} setup snippet`}
                onClick={() => void handleCopy(agentTab, activeSnippet.code)}
              >
                {copiedKey === agentTab ? '[copied]' : '[copy]'}
              </button>
            </div>
            <pre className={activeSnippet.wrap ? 'sync-code-wrap' : undefined}><code>{activeSnippet.code}</code></pre>
          </div>
          <p className="sync-hint">Tip: Use the same --vault path in your agent config as your connected folder (01) or bridge (02). Agents can read, search, create, update, organize, and soft-trash notes (never hard-delete).</p>
        </div>

        <div className="modal-actions">
          <button type="button" className="modal-confirm" aria-label="Close" onClick={onClose}>
            <span>[close]</span>
            <kbd>esc</kbd>
          </button>
        </div>
      </section>
    </div>
  )
}
