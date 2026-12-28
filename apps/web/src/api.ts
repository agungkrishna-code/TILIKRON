export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { signal: AbortSignal.timeout(30000), ...init })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || response.statusText)
  return body
}
export function post<T>(path: string, body: unknown) {
  return api<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
export function download(name: string, text: string, mime = 'text/plain') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 3000)
}
