import fs from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import mysql from 'mysql2/promise'

const { config, sab } = workerData
const state = new Int32Array(sab, 0, 1)
const meta = new Uint32Array(sab, 4, 1)
const bytes = new Uint8Array(sab, 8)
const encoder = new TextEncoder()

function publish(payload) {
  const json = encoder.encode(JSON.stringify(payload))
  if (json.length > bytes.length) {
    const fallback = encoder.encode(JSON.stringify({ ok: false, error: { message: 'MCP 查询结果过大' } }))
    bytes.set(fallback, 0)
    meta[0] = fallback.length
  } else {
    bytes.set(json, 0)
    meta[0] = json.length
  }
  Atomics.store(state, 0, payload.ok ? 1 : -1)
  Atomics.notify(state, 0)
}

function parseUrl(url) {
  const u = new URL(url)
  return {
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
    ssl: u.searchParams.get('ssl') === 'true' ? {} : undefined
  }
}

const base = config.url ? parseUrl(config.url) : {
  host: config.host,
  port: config.port,
  user: config.user,
  password: config.password,
  database: config.database
}

const pool = mysql.createPool({
  ...base,
  charset: 'utf8mb4',
  connectionLimit: 1,
  waitForConnections: true,
  multipleStatements: true,
  dateStrings: true,
  allowPublicKeyRetrieval: true
})

let txConn = null

function translate(sql) {
  let s = String(sql || '')
  s = s.replace(/PRAGMA[^;]*;?/gi, '')
  s = s.replace(/CREATE\s+INDEX[\s\S]*?;/gi, '')
  s = s.replace(/date\(\s*created_at\s*,\s*'\+8 hours'\s*\)/gi, 'DATE(DATE_ADD(created_at, INTERVAL 8 HOUR))')
  s = s.replace(/date\(\s*'now'\s*,\s*'\+8 hours'\s*\)/gi, 'DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))')
  s = s.replace(/INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/gi, 'INT NOT NULL AUTO_INCREMENT PRIMARY KEY')
  s = s.replace(/\bREAL\b/gi, 'DOUBLE')
  s = s.replace(/\busername\s+TEXT\s+NOT\s+NULL\s+UNIQUE/gi, 'username VARCHAR(64) NOT NULL UNIQUE')
  s = s.replace(/\bpassword\s+TEXT\s+NOT\s+NULL/gi, 'password VARCHAR(255) NOT NULL')
  s = s.replace(/\bsku\s+TEXT\s+NOT\s+NULL/gi, 'sku VARCHAR(64) NOT NULL')
  s = s.replace(/\bkey\s+TEXT\s+PRIMARY\s+KEY/gi, '`key` VARCHAR(128) PRIMARY KEY')
  s = s.replace(/\bkey\s+TEXT\s+NOT\s+NULL/gi, '`key` VARCHAR(128) NOT NULL')
  s = s.replace(/(TEXT|VARCHAR\(\d+\))(\s+NOT\s+NULL)?\s+DEFAULT\s+('[^']*'|"[^"]*"|\d+)/gi, '$1$2')
  s = s.replace(/ON\s+CONFLICT\s*\([^)]*\)\s+DO\s+UPDATE\s+SET\s+/gi, 'ON DUPLICATE KEY UPDATE ')
  s = s.replace(/excluded\.([A-Za-z0-9_]+)/gi, 'VALUES($1)')
  s = s.replace(/(?<![A-Za-z_`])key(?![A-Za-z_`])/g, '`key`')
  s = s.replace(/(?<![A-Za-z_`])role(?![A-Za-z_`])/g, '`role`')
  return s
}

async function execute(sql, params = []) {
  const trimmed = String(sql || '').trim()
  if (/^PRAGMA\s+table_info\(([A-Za-z0-9_]+)\)$/i.test(trimmed)) {
    const table = trimmed.match(/^PRAGMA\s+table_info\(([A-Za-z0-9_]+)\)$/i)[1]
    const [rows] = await (txConn || pool).query(`SHOW COLUMNS FROM \`${table}\``)
    return { rows: rows.map((row) => ({ name: row.Field })), affectedRows: 0, insertId: 0 }
  }
  if (/^(BEGIN|START\s+TRANSACTION)$/i.test(trimmed)) {
    if (!txConn) {
      txConn = await pool.getConnection()
      await txConn.query('START TRANSACTION')
    }
    return { rows: [], affectedRows: 1, insertId: 0 }
  }
  if (/^(COMMIT|ROLLBACK)$/i.test(trimmed)) {
    if (txConn) {
      const conn = txConn
      txConn = null
      await conn.query(trimmed)
      conn.release()
    } else {
      await pool.query(trimmed)
    }
    return { rows: [], affectedRows: 1, insertId: 0 }
  }
  const translated = translate(sql)
  if (!translated.trim()) return { rows: [], affectedRows: 0, insertId: 0 }
  const conn = txConn || pool
  const [result] = await conn.query(translated, params)
  if (Array.isArray(result)) return { rows: result, affectedRows: 0, insertId: 0 }
  return { rows: [], affectedRows: result.affectedRows || 0, insertId: result.insertId || 0 }
}

async function exportSnapshot(file) {
  const tables = ['tenants', 'users', 'settings', 'user_settings', 'products', 'records']
  const data = { engine: 'mysql', exportedAt: new Date().toISOString(), tables: {} }
  for (const table of tables) {
    const [rows] = await pool.query(`SELECT * FROM \`${table}\``)
    data.tables[table] = rows
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 2))
  return { rows: [], affectedRows: 1, insertId: 0 }
}

parentPort.on('message', async (msg) => {
  try {
    let result
    if (msg.op === 'vacuum') result = await exportSnapshot(msg.path)
    else result = await execute(msg.sql, msg.params || [])
    publish({ ok: true, ...result })
  } catch (error) {
    publish({ ok: false, error: { message: error.message, code: error.code } })
  }
})

pool.query('SELECT 1')
  .then(() => publish({ ok: true, ready: true, rows: [], affectedRows: 0, insertId: 0 }))
  .catch((error) => publish({ ok: false, error: { message: error.message, code: error.code } }))
