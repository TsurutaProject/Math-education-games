// Keep the mode in this game frame's history entry, separate from player saves.
export const isAdminMode = typeof window !== 'undefined' && window.history?.state?.cakeAdmin === true

export function switchGameMode() {
  window.history.replaceState({ ...window.history.state, cakeAdmin: !isAdminMode }, '')
  window.location.reload()
}

const memory = new Map<string, string>()
export const gameStorage = {
  getItem(key: string): string | null { return isAdminMode ? memory.get(key) ?? null : window.localStorage.getItem(key) },
  setItem(key: string, value: string): void { if (isAdminMode) memory.set(key, value); else window.localStorage.setItem(key, value) },
}
