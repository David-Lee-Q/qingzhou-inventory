import fs from 'node:fs'
import path from 'node:path'

let sdkPromise = null
let cachedClient = null
let cachedKey = ''

function readNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function cleanPrefix(value) {
  const cleaned = String(value || 'qingzhou-inventory')
    .replace(/[^a-zA-Z0-9/_.-]/g, '-')
    .replace(/^\/+|\/+$/g, '')
  return cleaned || 'qingzhou-inventory'
}

function readConfig() {
  const bucket = String(process.env.S3_BUCKET || process.env.AWS_BUCKET || '').trim()
  const accessKeyId = String(process.env.S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = String(
    process.env.S3_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || ''
  ).trim()
  if (!bucket || !accessKeyId || !secretAccessKey) return null
  return {
    bucket,
    accessKeyId,
    secretAccessKey,
    sessionToken: String(process.env.S3_SESSION_TOKEN || process.env.AWS_SESSION_TOKEN || '').trim(),
    region: String(process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1').trim(),
    endpoint: String(process.env.S3_ENDPOINT || '').trim(),
    forcePathStyle: String(process.env.S3_FORCE_PATH_STYLE || '').toLowerCase() === 'true',
    prefix: cleanPrefix(process.env.S3_PREFIX),
    intervalMs: readNumber(process.env.CLOUD_SYNC_INTERVAL_MS, 5 * 60 * 1000)
  }
}

async function sdk() {
  if (!sdkPromise) sdkPromise = import('@aws-sdk/client-s3')
  return sdkPromise
}

async function clientFor(config) {
  const key = JSON.stringify([
    config.region,
    config.endpoint,
    config.forcePathStyle,
    config.accessKeyId,
    config.secretAccessKey.slice(-8),
    config.sessionToken ? config.sessionToken.slice(-8) : ''
  ])
  if (cachedClient && cachedKey === key) return cachedClient
  const { S3Client } = await sdk()
  if (cachedClient?.destroy) {
    try {
      cachedClient.destroy()
    } catch {
      /* ignore */
    }
  }
  cachedClient = new S3Client({
    region: config.region,
    ...(config.endpoint ? { endpoint: config.endpoint, forcePathStyle: config.forcePathStyle } : {}),
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      ...(config.sessionToken ? { sessionToken: config.sessionToken } : {})
    }
  })
  cachedKey = key
  return cachedClient
}

export function cloudConfigured() {
  return Boolean(readConfig())
}

export function cloudInfo() {
  const config = readConfig()
  if (!config) return { configured: false }
  return {
    configured: true,
    bucket: config.bucket,
    prefix: config.prefix,
    intervalMs: config.intervalMs
  }
}

export function latestKey() {
  const config = readConfig()
  return config ? `${config.prefix}/latest.db` : 'qingzhou-inventory/latest.db'
}

export function dailyKey(date = new Date()) {
  const config = readConfig()
  const prefix = config ? config.prefix : 'qingzhou-inventory'
  const day = new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10)
  return `${prefix}/daily/${day}.db`
}

export async function uploadFile(file, key, contentType = 'application/x-sqlite3') {
  const config = readConfig()
  if (!config) throw new Error('云端存储未配置')
  const { PutObjectCommand } = await sdk()
  const client = await clientFor(config)
  const body = fs.readFileSync(file)
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentLength: body.length,
      ContentType: contentType
    })
  )
  return { key, size: body.length }
}

export async function downloadObject(key, dest) {
  const config = readConfig()
  if (!config) throw new Error('云端存储未配置')
  const { GetObjectCommand } = await sdk()
  const client = await clientFor(config)
  const response = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }))
  const bytes = await response.Body.transformToByteArray()
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const temp = `${dest}.download-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  fs.writeFileSync(temp, Buffer.from(bytes))
  fs.renameSync(temp, dest)
  return { key, size: bytes.length }
}

export function isMissingObjectError(error) {
  return (
    error?.name === 'NoSuchKey' ||
    error?.name === 'NotFound' ||
    error?.$metadata?.httpStatusCode === 404 ||
    error?.Code === 'NoSuchKey'
  )
}
