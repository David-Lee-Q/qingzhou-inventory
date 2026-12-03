import fs from 'node:fs'
import path from 'node:path'
import { db, DB_PATH, BACKUP_DIR, dbEngine } from './db.js'
import {
  cloudConfigured,
  cloudInfo,
  dailyKey,
  latestKey,
  uploadFile
} from './cloud-store.js'

const state = {
  lastSnapshotAt: 0,
  lastCloudSyncAt: 0,
  lastCloudError: '',
  syncing: false,
  pendingSync: false,
  debounceTimer: null,
  started: false
}

function snapshotIntervalMs() {
  const n = Number(process.env.LOCAL_SNAPSHOT_INTERVAL_MS)
  return Number.isFinite(n) && n >= 60_000 ? n : 6 * 60 * 60 * 1000
}

function snapshotTimeTag(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-')
}

export function createSnapshot(tag = 'auto', { fixed = false } = {}) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  const safeTag = String(tag || 'auto').replace(/[^a-zA-Z0-9_-]/g, '-')
  const name = fixed ? `${safeTag}.db` : `${safeTag}-${snapshotTimeTag()}-${Math.random().toString(36).slice(2, 7)}.db`
  const file = path.join(BACKUP_DIR, name)
  if (fs.existsSync(file)) fs.rmSync(file, { force: true })
  db.prepare('VACUUM INTO ?').run(file)
  const stat = fs.statSync(file)
  state.lastSnapshotAt = stat.mtimeMs
  return { name, file, size: stat.size, createdAt: stat.mtimeMs }
}

function publicSnapshot(snapshot) {
  return { name: snapshot.name, size: snapshot.size, createdAt: snapshot.createdAt }
}

export function snapshotSummary() {
  try {
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((name) => name.endsWith('.db'))
      .map((name) => {
        const stat = fs.statSync(path.join(BACKUP_DIR, name))
        return { name, size: stat.size, createdAt: stat.mtimeMs }
      })
      .sort((a, b) => b.createdAt - a.createdAt)
    return {
      count: files.length,
      last: files[0] || null
    }
  } catch {
    return { count: 0, last: null }
  }
}

export function scheduleCloudSync(reason = 'change') {
  if (!cloudConfigured()) return
  clearTimeout(state.debounceTimer)
  state.debounceTimer = setTimeout(() => {
    syncCloudNow(reason).catch(() => {})
  }, 15_000)
  state.debounceTimer.unref?.()
}

export async function syncCloudNow(reason = 'manual') {
  if (!cloudConfigured()) {
    return { ok: false, configured: false, error: '云端存储未配置' }
  }
  if (state.syncing) {
    state.pendingSync = true
    return { ok: false, configured: true, pending: true }
  }

  state.syncing = true
  try {
    const snapshot = createSnapshot('cloud-latest', { fixed: true })
    await uploadFile(snapshot.file, latestKey())
    await uploadFile(snapshot.file, dailyKey())
    state.lastCloudSyncAt = Date.now()
    state.lastCloudError = ''
    return {
      ok: true,
      configured: true,
      reason,
      snapshot: publicSnapshot(snapshot),
      cloud: cloudInfo()
    }
  } catch (error) {
    state.lastCloudError = error?.message || String(error)
    return { ok: false, configured: true, error: state.lastCloudError }
  } finally {
    state.syncing = false
    if (state.pendingSync) {
      state.pendingSync = false
      setTimeout(() => {
        syncCloudNow('pending').catch(() => {})
      }, 1500).unref?.()
    }
  }
}

function fileSize(file) {
  try {
    return fs.statSync(file).size
  } catch {
    return 0
  }
}

export function storageStatus() {
  const summary = snapshotSummary()
  const cloud = cloudInfo()
  return {
    mode: cloud.configured ? 'local+cloud' : 'local',
    local: {
      engine: dbEngine === 'mysql' ? 'MySQL' : 'SQLite (WAL)',
      dbSize: dbEngine === 'mysql' ? 0 : fileSize(DB_PATH) + fileSize(`${DB_PATH}-wal`),
      snapshotCount: summary.count,
      lastSnapshotAt: summary.last?.createdAt || null,
      snapshotIntervalMs: snapshotIntervalMs()
    },
    cloud: {
      ...cloud,
      lastSyncAt: state.lastCloudSyncAt || null,
      lastError: state.lastCloudError || '',
      syncing: state.syncing
    }
  }
}

export function startStorageTasks() {
  if (state.started) return
  state.started = true

  const interval = snapshotIntervalMs()
  const summary = snapshotSummary()
  const shouldSnapshot = !summary.last || Date.now() - summary.last.createdAt > Math.min(interval, 60 * 60 * 1000)
  if (shouldSnapshot) {
    try {
      createSnapshot('auto')
    } catch (error) {
      console.error('[storage] 启动快照失败：', error.message)
    }
  }

  setInterval(() => {
    try {
      createSnapshot('auto')
    } catch (error) {
      console.error('[storage] 自动快照失败：', error.message)
    }
  }, interval).unref()

  if (cloudConfigured()) {
    const info = cloudInfo()
    setTimeout(() => {
      syncCloudNow('startup').catch(() => {})
    }, 8_000).unref?.()
    setInterval(() => {
      syncCloudNow('interval').catch(() => {})
    }, info.intervalMs || 5 * 60 * 1000).unref()
    console.log(`[storage] 云端同步已启用：bucket=${info.bucket} prefix=${info.prefix}`)
  } else {
    console.log('[storage] 未配置云端对象存储，使用本地持久化与自动快照')
  }
}
