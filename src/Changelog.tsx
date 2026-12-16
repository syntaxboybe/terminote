type ChangelogProps = { version: string }

export default function Changelog({ version }: ChangelogProps) {
  return (
    <section className="changelog-page" aria-labelledby="changelog-title">
      <header className="changelog-header">
        <p className="changelog-eyebrow">Release notes</p>
        <h1 id="changelog-title">Terminote <span>v{version}</span></h1>
        <p>What’s new in this alpha release.</p>
      </header>
      <article className="changelog-release">
        <div className="changelog-release-heading">
          <h2>v{version} <span>Alpha 1</span></h2>
          <time dateTime="2026-12-16">December 16, 2026</time>
        </div>
        <p>First public alpha of Terminote: a local-first Markdown notes workspace.</p>
        <ul>
          <li>Create, edit, search, organize, and preview Markdown notes.</li>
          <li>Organize notes in nested folders; rename and delete complete subtrees.</li>
          <li>Recover deleted notes from Trash, and edit tags and note status.</li>
          <li>Import and export JSON backups and Markdown files, including ZIP archives.</li>
          <li>Keep edits safer with autosave feedback and cross-tab synchronization.</li>
          <li>Install as a PWA and launch the cached app shell offline after first online load.</li>
          <li>Use keyboard shortcuts, accessible dialogs, and adjustable workspace panes.</li>
        </ul>
        <p className="changelog-notice">Notes are stored locally in this browser. This alpha does not sync notes between devices; export backups regularly.</p>
      </article>
    </section>
  )
}
