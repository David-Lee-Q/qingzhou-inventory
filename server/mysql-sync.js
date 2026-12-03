import { Worker } from 'node:worker_threads'

const BUFFER_SIZE = 32 * 1024 * 1024

export function createMysqlSyncDatabase(config) {
  const sab = new SharedArrayBuffer(BUFFER_SIZE + 8)
  const signal = new Int32Array(sab, 0, 1)
  const meta = new Uint32Array(sab, 4, 1)
  const data = new Uint8Array(sab, 8)
  const decoder = new TextDecoder()
  Atomics.store(signal, 0, 0)
  const worker = new Worker(new URL('./mysql-worker.js', import.meta.url), {
    workerData: { config, sab }
  })

  let closed = false
  let lastError = null

  worker.on('exit', () => {
    closed = true
  })
  worker.on('error', (error) => {
    lastError = error
    Atomics.store(signal, 0, -1)
    Atomics.notify(signal, 0)
  })

  const ready = Atomics.wait(signal, 0, 0, 30000)
  if (ready === 'timed-out') throw new Error('MySQL 连接超时')
  const readyPayload = readPayload()
  if (!readyPayload.ok) throw new Error(readyPayload.error?.message || 'MySQL 连接失败')

  function readPayload() {
    const length = meta[0]
    if (!length) return { ok: false, error: { message: 'MySQL 返回空结果' } }
    const text = decoder.decode(data.slice(0, length))
    return JSON.parse(text)
  }

  function call(message) {
    if (closed) throw new Error('MySQL 连接已关闭')
    Atomics.store(signal, 0, 0)
    worker.postMessage(message)
    const status = Atomics.wait(signal, 0, 0, 120000)
    if (status === 'timed-out') throw new Error('MySQL 查询超时')
    const payload = readPayload()
    if (!payload.ok) {
      const error = new Error(payload.error?.message || 'MySQL 查询失败')
      error.code = payload.error?.code
      throw error
    }
    return payload
  }

  function query(sql, params = [], op = 'query') {
    return call({ op, sql, params })
  }

  return {
    engine: 'mysql',
    prepare(sql) {
      return {
        all(...params) {
          return query(sql, params).rows || []
        },
        get(...params) {
          return (query(sql, params).rows || [])[0]
        },
        run(...params) {
          if (/^\s*VACUUM\s+INTO\s+\?\s*$/i.test(String(sql))) {
            return call({ op: 'vacuum', path: params[0] })
          }
          const result = query(sql, params)
          return { changes: result.affectedRows || 0, lastInsertRowid: result.insertId || 0 }
        }
      }
    },
    exec(sql) {
      return query(sql, []).rows || []
    },
    close() {
      if (!closed) {
        closed = true
        worker.terminate().catch(() => {})
      }
    }
  }
}
