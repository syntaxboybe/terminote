# Folder Multi-Note Slide Presentation Design

**Date:** 2026-12-25
**Status:** Approved

## Goal

Allow users to present all visible notes in a single folder (or active list view) as one continuous slide deck so `[prev]` / `[next]` flows seamlessly from note to note in exact drag/list order.

## Scope

### In Scope
- `parseNotesToDeck(deckTitle, notes)` in `src/slides.ts`: expands each note in order with `parseNoteToSlides`, attaches `noteId` and `noteTitle` to every slide, and re-indexes `0..N-1`.
- Multi-note `SlideDeck` (`src/SlideDeck.tsx`): accepts `deckTitle` + `notes: SlideDeckNote[]`, displays `deckTitle · currentSlide.noteTitle` in the HUD when presenting multiple notes, shows source note labels in the overview grid (`o`), and scopes `tableStylesByNoteId` per slide's `noteId`.
- Note list header `[present]` button in `src/App.tsx` (disabled in `Trash` or when 0 notes) presenting `filteredNotes` in current order.
- Folder `[menu]` item `[present folder]` (`p` shortcut when menu is open, disabled when folder has 0 visible notes) launching that folder's direct visible notes.
- TDD unit, component, integration, and `axe-core` accessibility tests.

### Out of Scope
- Recursive sub-folder merging (direct folder notes only, matching the note list).
- Bulk-selected note subset presentation.

## Architecture & Interfaces

1. **`src/slides.ts`**:
   - `Slide` adds optional `noteId?: string` and `noteTitle?: string`.
   - `SlideNoteInput = { id: string; title: string; body: string; tags?: string[]; status?: string }`.
   - `parseNotesToDeck(deckTitle: string, entries: SlideNoteInput[]): Slide[]`:
     - Empty `entries` -> single cover slide `{ index: 0, kind: 'cover', title: deckTitle || 'Presentation', markdown: 'No notes to present.' }`.
     - Single or multiple `entries` -> flat-maps each entry via `parseNoteToSlides(entry.title, entry.body, { tags: entry.tags, status: entry.status })`, attaches `noteId: entry.id` and `noteTitle: entry.title.trim() || 'Untitled note'`, re-indexes sequentially.
2. **`src/SlideDeck.tsx`**:
   - `SlideDeckNote = { id: string; title: string; body: string; tags: string[]; statusLabel: string }`.
   - `SlideDeckProps` accepts `deckTitle: string`, `notes: SlideDeckNote[]`, `images: Record<string, StoredImage>`, `tableStylesByNoteId?: Record<string, Record<string, TableStyle>>`, `onClose: () => void`.
   - Multi-note mode (`notes.length > 1`):
     - HUD shows `${displayDeckTitle} · ${currentSlide.noteTitle}` when `currentSlide.noteTitle` exists.
     - Overview grid card meta shows `01 · Note Title` so presenter sees which note each slide belongs to.
3. **`src/App.tsx`**:
   - `presentingState` becomes `{ deckTitle: string; noteIds: string[]; tableStylesByNoteId: Record<string, Record<string, TableStyle>> } | null`.
   - Live notes resolved from `notes` preserving `noteIds` order (filtering out any deleted notes).
   - List header `[present]` button (`aria-label="Present folder notes"`, `data-tooltip="Present visible notes as slides"`).
   - Folder `[menu]` `[present folder]` button (`role="menuitem"`, `aria-label="Present folder"`, `<kbd>p</kbd>`, disabled when folder has 0 visible non-trashed notes).
