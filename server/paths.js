import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const ROOT = path.resolve(__dirname, '..')

const envDataDir = String(process.env.DATA_DIR || '').trim()
export const DATA_DIR = envDataDir ? path.resolve(envDataDir) : path.join(ROOT, 'data')
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
export const DB_PATH = path.join(DATA_DIR, 'inventory.db')
