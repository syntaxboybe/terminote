export function normalizeTags(value: string): string[] {
  const seen = new Set<string>()
  return value.split(',').map((tag) => tag.trim()).filter((tag) => {
    const key = tag.toLocaleLowerCase()
    if (!tag || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
