import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

function loadEnv() {
  const file = path.join(process.cwd(), '.env')
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx < 0) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1).trim()
    if (!process.env[key]) process.env[key] = value
  }
}

function b64url(input) {
  return Buffer.from(input).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

loadEnv()
const username = String(process.argv[2] || '').trim()
if (!username) {
  console.error('用法：node server/mcp-token.js <username>')
  process.exit(1)
}
const secret = String(process.env.MCP_TOKEN_SECRET || process.env.MCP_API_KEY || '').trim()
if (!secret) {
  console.error('请先配置 MCP_TOKEN_SECRET')
  process.exit(1)
}
const days = Number(process.argv[3] || 365)
const payload = b64url(JSON.stringify({ u: username, exp: Date.now() + days * 86400000 }))
const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64')
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
console.log(`qzt_${payload}.${sig}`)
