import fs from 'node:fs'
import { DATA_DIR, DB_PATH } from './paths.js'
import { mysqlConfigured } from './mysql-config.js'
import {
  cloudConfigured,
  cloudInfo,
  downloadObject,
  isMissingObjectError,
  latestKey
} from './cloud-store.js'

async function main() {
  if (mysqlConfigured()) {
    console.log('[storage] MySQL 模式，跳过 SQLite 云端恢复')
    return 0
  }
  if (!cloudConfigured()) {
    console.log('[storage] 云端存储未配置，跳过云端恢复')
    return 0
  }
  if (fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0) {
    console.log('[storage] 本地数据库已存在，跳过云端恢复')
    return 0
  }

  fs.mkdirSync(DATA_DIR, { recursive: true })
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(DB_PATH + suffix)) {
      fs.renameSync(DB_PATH + suffix, `${DB_PATH}${suffix}.orphan-${Date.now()}`)
    }
  }

  try {
    const result = await downloadObject(latestKey(), DB_PATH)
    const info = cloudInfo()
    console.log(`[storage] 已从云端恢复数据库：${info.bucket}/${latestKey()}（${result.size} bytes）`)
    return 0
  } catch (error) {
    if (isMissingObjectError(error)) {
      console.log('[storage] 云端暂无历史快照，将使用新数据库')
      return 0
    }
    console.error('[storage] 云端恢复失败：', error?.message || error)
    return 1
  }
}

const code = await main()
process.exit(code)
