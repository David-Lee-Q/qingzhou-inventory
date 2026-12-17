import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './paths.js'

function parseEnv(file) {
  const out = {}
  try {
    const text = fs.readFileSync(file, 'utf8')
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const idx = trimmed.indexOf('=')
      if (idx < 0) continue
      const key = trimmed.slice(0, idx).trim()
      let value = trimmed.slice(idx + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      out[key] = value
    }
  } catch {
    return out
  }
  return out
}

export function readMysqlConfig() {
  if (String(process.env.QINGZHOU_DB || '').toLowerCase() === 'sqlite') return null
  const file = path.join(ROOT, '.cosmocode', 'database.env')
  const fileEnv = parseEnv(file)
  const get = (key) => String(process.env[key] || fileEnv[key] || '').trim()
  const url = get('MYSQL_URL')
  const host = get('MYSQL_HOST')
  if (!url && !host) return null
  const config = {
    url,
    host: host || '127.0.0.1',
    port: Number(get('MYSQL_PORT') || 3306),
    user: get('MYSQL_USER'),
    password: get('MYSQL_PASSWORD'),
    database: get('MYSQL_DATABASE')
  }
  return config
}

export function mysqlConfigured() {
  return Boolean(readMysqlConfig())
}
