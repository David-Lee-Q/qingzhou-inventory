import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import mysql from 'mysql2/promise'
import { readMysqlConfig } from './mysql-config.js'
import { ROOT } from './paths.js'

const TABLES = {
  users: ['id', 'username', 'password', 'name', 'role', 'active', 'owner_id', 'created_at'],
  settings: ['key', 'value'],
  user_settings: ['owner_id', 'key', 'value'],
  products: [
    'id', 'owner_id', 'sku', 'name', 'category', 'unit', 'spec', 'model', 'params', 'description',
    'barcode', 'sn', 'images', 'purchase_price', 'sale_price', 'stock', 'min_stock', 'image',
    'note', 'active', 'created_at', 'updated_at'
  ],
  records: [
    'id', 'owner_id', 'no', 'type', 'product_id', 'product_name', 'sku', 'unit', 'qty',
    'unit_price', 'amount', 'cost_price', 'before_stock', 'after_stock', 'partner', 'note',
    'photo', 'operator', 'created_at'
  ]
}

function connectionOptions() {
  const config = readMysqlConfig()
  if (!config) throw new Error('未找到 MySQL 配置')
  if (config.url) {
    const u = new URL(config.url)
    return {
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: decodeURIComponent(u.pathname.replace(/^\//, '')),
      allowPublicKeyRetrieval: true
    }
  }
  return {
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    allowPublicKeyRetrieval: true
  }
}

async function main() {
  const sqlitePath = path.join(ROOT, 'data', 'inventory.db')
  if (!fs.existsSync(sqlitePath)) throw new Error(`SQLite 数据库不存在：${sqlitePath}`)
  const sqlite = new DatabaseSync(sqlitePath)
  const conn = await mysql.createConnection(connectionOptions())
  console.log('[migrate] 已连接 MySQL')

  await conn.query('SET FOREIGN_KEY_CHECKS = 0')
  for (const table of Object.keys(TABLES)) {
    await conn.query(`TRUNCATE TABLE \`${table}\``)
  }

  let total = 0
  for (const [table, preferred] of Object.entries(TABLES)) {
    const info = sqlite.prepare(`PRAGMA table_info(${table})`).all()
    const available = new Set(info.map((column) => column.name))
    const columns = preferred.filter((column) => available.has(column))
    const rows = sqlite.prepare(`SELECT * FROM ${table}`).all()
    if (!rows.length) {
      console.log(`[migrate] ${table}: 0`)
      continue
    }
    const quoted = columns.map((column) => `\`${column}\``).join(', ')
    const placeholders = `(${columns.map(() => '?').join(', ')})`
    const values = rows.map((row) => columns.map((column) => row[column] ?? null))
    const chunkSize = 200
    for (let i = 0; i < values.length; i += chunkSize) {
      const chunk = values.slice(i, i + chunkSize)
      await conn.query(`INSERT INTO \`${table}\` (${quoted}) VALUES ${chunk.map(() => placeholders).join(', ')}`, chunk.flat())
    }
    total += rows.length
    console.log(`[migrate] ${table}: ${rows.length}`)
  }

  for (const table of ['users', 'products', 'records']) {
    const [rows] = await conn.query(`SELECT COALESCE(MAX(id), 0) AS max_id FROM \`${table}\``)
    const next = Number(rows[0]?.max_id || 0) + 1
    await conn.query(`ALTER TABLE \`${table}\` AUTO_INCREMENT = ${next}`)
  }

  await conn.query('SET FOREIGN_KEY_CHECKS = 1')
  sqlite.close()
  await conn.end()
  console.log(`[migrate] 完成，共迁移 ${total} 行`)
}

main().catch((error) => {
  console.error('[migrate] 失败：', error.message)
  process.exit(1)
})
