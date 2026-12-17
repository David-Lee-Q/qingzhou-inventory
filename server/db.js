import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { ROOT, DATA_DIR, UPLOAD_DIR, BACKUP_DIR, DB_PATH } from './paths.js'
import { readMysqlConfig } from './mysql-config.js'
import { createMysqlSyncDatabase } from './mysql-sync.js'

export { ROOT, DATA_DIR, UPLOAD_DIR, BACKUP_DIR, DB_PATH }

export const DEFAULT_BRANDING = {
  system_name: '轻舟进销存',
  system_subtitle: '让每一件货都心中有数',
  low_stock_default: '5',
  theme: 'mint',
  logo: ''
}

const BRANDING_KEYS = Object.keys(DEFAULT_BRANDING)

fs.mkdirSync(UPLOAD_DIR, { recursive: true })
fs.mkdirSync(BACKUP_DIR, { recursive: true })

function restoreLocalSnapshotIfNeeded() {
  if (fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0) return
  let latest = null
  try {
    const entries = fs
      .readdirSync(BACKUP_DIR)
      .filter((name) => name.endsWith('.db'))
      .map((name) => {
        const file = path.join(BACKUP_DIR, name)
        return { file, time: fs.statSync(file).mtimeMs }
      })
      .sort((a, b) => b.time - a.time)
    latest = entries[0] || null
  } catch {
    latest = null
  }
  if (!latest) return
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(DB_PATH + suffix)) {
      fs.renameSync(DB_PATH + suffix, `${DB_PATH}${suffix}.orphan-${Date.now()}`)
    }
  }
  fs.copyFileSync(latest.file, DB_PATH)
  console.log(`[db] 本地数据库缺失，已从快照恢复：${path.basename(latest.file)}`)
}

const mysqlConfig = readMysqlConfig()
const useMysql = Boolean(mysqlConfig)

if (!useMysql) restoreLocalSnapshotIfNeeded()

export const dbEngine = useMysql ? 'mysql' : 'sqlite'
export const db = useMysql ? createMysqlSyncDatabase(mysqlConfig) : new DatabaseSync(DB_PATH)

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'staff',
    active INTEGER NOT NULL DEFAULT 1,
    owner_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'standard',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    owner_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (owner_id, key)
  );

  CREATE TABLE IF NOT EXISTS mcp_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    key_hash VARCHAR(128) NOT NULL UNIQUE,
    key_prefix VARCHAR(24) NOT NULL,
    name VARCHAR(80) DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS mcp_call_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    key_id INTEGER,
    key_name VARCHAR(80) DEFAULT '',
    auth_mode VARCHAR(32) NOT NULL DEFAULT '',
    tool VARCHAR(64) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'ok',
    error TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL DEFAULT 0,
    sku TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '未分类',
    unit TEXT NOT NULL DEFAULT '件',
    spec TEXT DEFAULT '',
    model TEXT DEFAULT '',
    params TEXT DEFAULT '',
    description TEXT DEFAULT '',
    barcode TEXT DEFAULT '',
    sn TEXT DEFAULT '',
    images TEXT DEFAULT '[]',
    purchase_price REAL NOT NULL DEFAULT 0,
    sale_price REAL NOT NULL DEFAULT 0,
    stock REAL NOT NULL DEFAULT 0,
    min_stock REAL NOT NULL DEFAULT 5,
    image TEXT DEFAULT '',
    note TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(owner_id, sku)
  );

  CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL DEFAULT 0,
    no TEXT NOT NULL,
    type TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    sku TEXT DEFAULT '',
    unit TEXT DEFAULT '',
    qty REAL NOT NULL,
    unit_price REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL DEFAULT 0,
    cost_price REAL NOT NULL DEFAULT 0,
    before_stock REAL NOT NULL DEFAULT 0,
    after_stock REAL NOT NULL DEFAULT 0,
    partner TEXT DEFAULT '',
    note TEXT DEFAULT '',
    photo TEXT DEFAULT '',
    operator TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_records_created ON records(created_at);
  CREATE INDEX IF NOT EXISTS idx_records_product ON records(product_id);
  CREATE INDEX IF NOT EXISTS idx_records_type ON records(type);

  CREATE TABLE IF NOT EXISTS gift_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    reason TEXT DEFAULT '',
    need TEXT DEFAULT '',
    budget REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    quantity REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'ai',
    tiers TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_gift_plans_owner ON gift_plans(owner_id, created_at);
`)

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password, stored) {
  try {
    const [salt, hash] = String(stored).split(':')
    const calc = crypto.scryptSync(String(password), salt, 32)
    const target = Buffer.from(hash, 'hex')
    return calc.length === target.length && crypto.timingSafeEqual(calc, target)
  } catch {
    return false
  }
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : fallback
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value))
}

export function getSettings(publicOnly = false) {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  const out = {}
  for (const row of rows) {
    if (publicOnly && !['system_name', 'system_subtitle', 'theme', 'logo'].includes(row.key)) continue
    out[row.key] = row.value
  }
  if (out.theme == null) out.theme = 'mint'
  if (out.logo == null) out.logo = ''
  return out
}

export function getUserSetting(ownerId, key, fallback = '') {
  const row = db
    .prepare('SELECT value FROM user_settings WHERE owner_id = ? AND key = ?')
    .get(Number(ownerId) || 0, key)
  return row ? row.value : fallback
}

export function setUserSetting(ownerId, key, value) {
  db.prepare(
    'INSERT INTO user_settings (owner_id, key, value) VALUES (?, ?, ?) ON CONFLICT(owner_id, key) DO UPDATE SET value = excluded.value'
  ).run(Number(ownerId) || 0, key, String(value))
}

export function getUserSettings(ownerId) {
  const rows = db
    .prepare('SELECT key, value FROM user_settings WHERE owner_id = ?')
    .all(Number(ownerId) || 0)
  const out = { ...DEFAULT_BRANDING }
  for (const row of rows) {
    if (BRANDING_KEYS.includes(row.key)) out[row.key] = row.value
  }
  if (out.theme == null || !out.theme) out.theme = DEFAULT_BRANDING.theme
  if (out.logo == null) out.logo = ''
  return out
}

export function getTenant(id) {
  const tenantId = Number(id) || 0
  if (!tenantId) return null
  return db
    .prepare('SELECT id, name, plan, status, created_at, updated_at FROM tenants WHERE id = ?')
    .get(tenantId)
}

export function upsertTenant(id, name, plan = 'standard') {
  const tenantId = Number(id) || 0
  if (!tenantId) return null
  const tenantName = String(name || '').trim().slice(0, 30) || `工作区 ${tenantId}`
  const safePlan = plan === 'platform' ? 'platform' : 'standard'
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO tenants (id, name, plan, status, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = CASE WHEN tenants.name = '' THEN excluded.name ELSE tenants.name END,
       plan = CASE WHEN excluded.plan = 'platform' THEN 'platform' ELSE tenants.plan END,
       updated_at = excluded.updated_at`
  ).run(tenantId, tenantName, safePlan, now, now)
  return getTenant(tenantId)
}

export function renameTenant(id, name) {
  const tenantId = Number(id) || 0
  const tenantName = String(name || '').trim().slice(0, 30)
  if (!tenantId || !tenantName) return null
  db.prepare('UPDATE tenants SET name = ?, updated_at = ? WHERE id = ?').run(
    tenantName,
    new Date().toISOString(),
    tenantId
  )
  return getTenant(tenantId)
}

export function ensureTenants() {
  const platformUsername = String(process.env.PLATFORM_TENANT_USERNAME || 'openlabadmin').trim()
  const owners = db
    .prepare('SELECT DISTINCT owner_id FROM users WHERE owner_id IS NOT NULL AND owner_id > 0')
    .all()
  for (const row of owners) {
    const ownerId = Number(row.owner_id)
    if (!ownerId || getTenant(ownerId)) continue
    const admin = db
      .prepare("SELECT name, username FROM users WHERE owner_id = ? AND role = 'admin' ORDER BY id LIMIT 1")
      .get(ownerId)
    const fallback = db.prepare('SELECT name, username FROM users WHERE owner_id = ? ORDER BY id LIMIT 1').get(ownerId)
    const profile = admin || fallback || {}
    const isPlatform = String(profile.username || '') === platformUsername
    const label = isPlatform
      ? '平台管理工作区'
      : String(profile.name || profile.username || '').trim()
        ? `${String(profile.name || profile.username).trim()}的工作区`
        : `工作区 ${ownerId}`
    upsertTenant(ownerId, label, isPlatform ? 'platform' : 'standard')
  }
  const platformOwner = db
    .prepare('SELECT owner_id FROM users WHERE username = ? AND owner_id IS NOT NULL')
    .get(platformUsername)
  if (platformOwner?.owner_id) {
    const current = getTenant(platformOwner.owner_id)
    if (current && current.plan !== 'platform') {
      db.prepare("UPDATE tenants SET plan = 'platform', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        platformOwner.owner_id
      )
    }
  }
}

function ensureSecret() {
  if (!getSetting('auth_secret')) {
    setSetting('auth_secret', crypto.randomBytes(32).toString('hex'))
  }
}

function columnExists(table, column) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((item) => item.name === column)
}

function needsScopeMigration() {
  return (
    !columnExists('users', 'owner_id') ||
    !columnExists('products', 'owner_id') ||
    !columnExists('records', 'owner_id')
  )
}

function backupBeforeMigration() {
  const target = path.join(BACKUP_DIR, `pre-account-scope-${Date.now()}.db`)
  db.prepare('VACUUM INTO ?').run(target)
  console.log(`[db] 账号数据迁移前备份：${target}`)
}

function rebuildProductsWithOwner() {
  db.exec(`
    DROP TABLE IF EXISTS products_scope_new;
    CREATE TABLE products_scope_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL DEFAULT 0,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '未分类',
      unit TEXT NOT NULL DEFAULT '件',
      spec TEXT DEFAULT '',
      barcode TEXT DEFAULT '',
      sn TEXT DEFAULT '',
      images TEXT DEFAULT '[]',
      purchase_price REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      min_stock REAL NOT NULL DEFAULT 5,
      image TEXT DEFAULT '',
      note TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(owner_id, sku)
    );

    INSERT INTO products_scope_new (
      id, owner_id, sku, name, category, unit, spec, barcode,
      purchase_price, sale_price, stock, min_stock, image, note, active, created_at, updated_at
    )
    SELECT
      id, 0, sku, name, category, unit, spec, barcode,
      purchase_price, sale_price, stock, min_stock, image, note, active, created_at, updated_at
    FROM products;

    DROP TABLE products;
    ALTER TABLE products_scope_new RENAME TO products;
  `)
}

function migrateScopeSchema() {
  if (!needsScopeMigration()) return
  backupBeforeMigration()
  db.exec('BEGIN')
  try {
    if (!columnExists('users', 'owner_id')) {
      db.exec('ALTER TABLE users ADD COLUMN owner_id INTEGER')
    }
    if (!columnExists('records', 'owner_id')) {
      db.exec('ALTER TABLE records ADD COLUMN owner_id INTEGER')
    }
    if (!columnExists('products', 'owner_id')) {
      rebuildProductsWithOwner()
    }
    db.exec('COMMIT')
    console.log('[db] 账号数据隔离结构迁移完成')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

function ensureAccounts() {
  const now = new Date().toISOString()
  let legacy = db.prepare('SELECT * FROM users WHERE username = ?').get('admin')
  let openlab = db.prepare('SELECT * FROM users WHERE username = ?').get('openlabadmin')

  if (!openlab && legacy) {
    db.prepare('UPDATE users SET username = ?, name = ?, role = ?, active = 1 WHERE id = ?').run(
      'openlabadmin',
      'openlabadmin',
      'admin',
      legacy.id
    )
    openlab = db.prepare('SELECT * FROM users WHERE id = ?').get(legacy.id)
  }

  if (!openlab) {
    const info = db
      .prepare(
        'INSERT INTO users (username, password, name, role, active, owner_id, created_at) VALUES (?, ?, ?, ?, 1, NULL, ?)'
      )
      .run('openlabadmin', hashPassword('123456'), 'openlabadmin', 'admin', now)
    openlab = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid))
  } else if (openlab.role !== 'admin' || !openlab.active) {
    db.prepare("UPDATE users SET role = 'admin', active = 1 WHERE id = ?").run(openlab.id)
    openlab = db.prepare('SELECT * FROM users WHERE id = ?').get(openlab.id)
  }

  let demo = db.prepare('SELECT * FROM users WHERE username = ?').get('demo')
  if (!demo) {
    const info = db
      .prepare(
        'INSERT INTO users (username, password, name, role, active, owner_id, created_at) VALUES (?, ?, ?, ?, 1, NULL, ?)'
      )
      .run('demo', hashPassword('123456'), '演示账号', 'staff', now)
    demo = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid))
  }

  db.prepare('UPDATE users SET owner_id = ? WHERE id = ?').run(openlab.id, openlab.id)
  db.prepare('UPDATE users SET owner_id = ? WHERE id = ?').run(demo.id, demo.id)
  db.prepare('UPDATE users SET owner_id = ? WHERE owner_id IS NULL OR owner_id = 0').run(openlab.id)

  openlab = db.prepare('SELECT * FROM users WHERE id = ?').get(openlab.id)
  demo = db.prepare('SELECT * FROM users WHERE id = ?').get(demo.id)
  return { openlab, demo }
}

function assignLegacyDemoData(demoId) {
  const products = db
    .prepare('UPDATE products SET owner_id = ? WHERE owner_id IS NULL OR owner_id = 0')
    .run(demoId)
  const records = db
    .prepare('UPDATE records SET owner_id = ? WHERE owner_id IS NULL OR owner_id = 0')
    .run(demoId)
  if (products.changes || records.changes) {
    console.log(`[db] 已将历史演示数据归属到演示账号（商品 ${products.changes} 条，台账 ${records.changes} 条）`)
  }
}

function migrateProductColumns() {
  if (!columnExists('products', 'sn')) {
    db.exec("ALTER TABLE products ADD COLUMN sn TEXT DEFAULT ''")
  }
  if (!columnExists('products', 'images')) {
    db.exec("ALTER TABLE products ADD COLUMN images TEXT DEFAULT '[]'")
  }
  if (!columnExists('products', 'model')) {
    db.exec("ALTER TABLE products ADD COLUMN model TEXT DEFAULT ''")
  }
  if (!columnExists('products', 'params')) {
    db.exec("ALTER TABLE products ADD COLUMN params TEXT DEFAULT ''")
  }
  if (!columnExists('products', 'description')) {
    db.exec("ALTER TABLE products ADD COLUMN description TEXT DEFAULT ''")
  }
  let rows = []
  try {
    rows = db
      .prepare("SELECT id, image FROM products WHERE image <> '' AND (images IS NULL OR images = '' OR images = '[]')")
      .all()
  } catch {
    rows = []
  }
  if (rows.length) {
    const update = db.prepare('UPDATE products SET images = ? WHERE id = ?')
    for (const row of rows) update.run(JSON.stringify([row.image]), row.id)
  }
}

function seedSettings(openlab) {
  ensureSecret()
  if (!getSetting('system_name')) {
    setSetting('system_name', DEFAULT_BRANDING.system_name)
    setSetting('system_subtitle', DEFAULT_BRANDING.system_subtitle)
    setSetting('low_stock_default', DEFAULT_BRANDING.low_stock_default)
  }
  if (openlab?.id && !getSetting('branding_scope_migrated')) {
    for (const key of BRANDING_KEYS) {
      const value = getSetting(key)
      if (value !== '') setUserSetting(openlab.id, key, value)
    }
    setSetting('branding_scope_migrated', '1')
  }
}

function migrateMcpKeyCipher() {
  if (!columnExists('mcp_keys', 'key_cipher')) {
    db.exec('ALTER TABLE mcp_keys ADD COLUMN key_cipher TEXT')
  }
}

const SECRET_CIPHER_KEY = crypto
  .createHash('sha256')
  .update(`qingzhou-mcp-reveal:${process.env.MCP_TOKEN_SECRET || process.env.MCP_API_KEY || 'qingzhou-inventory'}`)
  .digest()

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', SECRET_CIPHER_KEY, iv)
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()])
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.')
}

export function decryptSecret(blob) {
  const parts = String(blob || '').split('.')
  if (parts.length !== 3) return ''
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', SECRET_CIPHER_KEY, Buffer.from(parts[0], 'base64'))
    decipher.setAuthTag(Buffer.from(parts[1], 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(parts[2], 'base64')), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}

function initialize() {
  migrateScopeSchema()
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_products_owner ON products(owner_id);
    CREATE INDEX IF NOT EXISTS idx_records_owner ON records(owner_id, created_at);
  `)
  migrateProductColumns()
  migrateMcpKeyCipher()
  const { openlab, demo } = ensureAccounts()
  assignLegacyDemoData(demo.id)
  seedSettings(openlab)
  ensureTenants()
}

initialize()

export function makeDocumentNo(type, ownerId) {
  const owner = Number(ownerId) || 0
  const prefix = type === 'in' ? 'RK' : type === 'out' ? 'CK' : 'PD'
  const dayKey = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10).replaceAll('-', '')
  let seq = 1
  let no = ''
  do {
    const row = db
      .prepare('SELECT COUNT(*) AS c FROM records WHERE owner_id = ? AND no LIKE ?')
      .get(owner, `${prefix}${dayKey}%`)
    seq = Number(row.c) + 1
    no = `${prefix}${dayKey}${String(seq).padStart(4, '0')}`
  } while (db.prepare('SELECT 1 FROM records WHERE owner_id = ? AND no = ?').get(owner, no))
  return no
}
