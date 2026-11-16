async function request(path, options = {}) {
  const opts = { credentials: 'same-origin', ...options }
  if (opts.body && typeof opts.body !== 'string') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) }
    opts.body = JSON.stringify(opts.body)
  }
  let res
  try {
    res = await fetch('/api' + path, opts)
  } catch {
    const err = new Error('网络连接失败，请检查网络后重试')
    err.status = 0
    throw err
  }
  const payload = await res.json().catch(() => ({}))
  if (!res.ok || payload.ok === false) {
    const err = new Error(payload.message || '请求失败')
    err.status = res.status
    throw err
  }
  return payload.data
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  del: (path) => request(path, { method: 'DELETE' })
}

export async function downloadCsv(path, filename) {
  const res = await fetch('/api' + path, { credentials: 'same-origin' })
  if (!res.ok) throw new Error('导出失败，请稍后重试')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'export.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
