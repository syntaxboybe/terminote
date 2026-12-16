export type SaveResult = { ok: true } | { ok: false; error: unknown }

export function persistNotes<T>(storage: Pick<Storage, 'setItem'>, key: string, notes: T): SaveResult {
  try {
    storage.setItem(key, JSON.stringify(notes))
    return { ok: true }
  } catch (error) {
    return { ok: false, error }
  }
}
