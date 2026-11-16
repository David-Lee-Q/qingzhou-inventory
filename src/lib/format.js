export function money(value, withSymbol = true) {
  const n = Number(value) || 0
  const text = n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return withSymbol ? `¥${text}` : text
}

export function smartMoney(value) {
  const n = Number(value) || 0
  if (Math.abs(n) >= 10000) {
    return `¥${(n / 10000).toFixed(n % 10000 === 0 ? 0 : 1)}万`
  }
  return money(n)
}

export function qty(value) {
  const n = Number(value) || 0
  return Number.isInteger(n) ? n.toLocaleString('zh-CN') : n.toFixed(2)
}

export function pad(n) {
  return String(n).padStart(2, '0')
}

export function bjParts(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 3600000)
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    min: shifted.getUTCMinutes()
  }
}

export function dayKey(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value)
  const { y, m, d: day } = bjParts(d)
  return `${y}-${pad(m)}-${pad(day)}`
}

export function daysAgoKey(n = 0) {
  return dayKey(new Date(Date.now() - n * 86400000))
}

export function fmtDateTime(iso) {
  if (!iso) return '-'
  const p = bjParts(new Date(iso))
  return `${pad(p.m)}-${pad(p.d)} ${pad(p.h)}:${pad(p.min)}`
}

export function fmtFullDateTime(iso) {
  if (!iso) return '-'
  const p = bjParts(new Date(iso))
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.h)}:${pad(p.min)}`
}

export function fmtDayLabel(key) {
  if (!key) return ''
  const [y, m, d] = key.split('-')
  return `${Number(m)}月${Number(d)}日`
}

export function fmtShortDay(key) {
  if (!key) return ''
  const [, m, d] = key.split('-')
  return `${Number(m)}/${Number(d)}`
}

export function relativeTime(iso) {
  if (!iso) return '-'
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 86400000 * 7) return `${Math.floor(diff / 86400000)} 天前`
  return fmtDateTime(iso)
}

export function greeting() {
  const h = bjParts().h
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export function weekday() {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(Date.now() + 8 * 3600000).getUTCDay()]
}

const TYPE_META = {
  in: { label: '入库', className: 'in', sign: '+' },
  out: { label: '出库', className: 'out', sign: '-' },
  adjust: { label: '盘点', className: 'adjust', sign: '' }
}

export function typeMeta(type) {
  return TYPE_META[type] || { label: type, className: '', sign: '' }
}
