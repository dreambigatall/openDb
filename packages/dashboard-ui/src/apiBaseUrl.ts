/** Same origin as demo API (schema, chat, suggestions). Uses VITE_API_BASE_URL when set. */
export function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL
  if (typeof raw === 'string') {
    const t = raw.trim()
    if (t.length > 0) return t.replace(/\/$/, '')
  }
  return 'http://127.0.0.1:3005'
}
