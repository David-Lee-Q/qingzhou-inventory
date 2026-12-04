export function normalizeCode(value) {
  return String(value || '').trim().toLowerCase()
}

function variants(value) {
  const raw = String(value || '').trim()
  const compact = raw.replace(/[\s\-_.]/g, '')
  const alnum = raw.replace(/[^A-Za-z0-9]/g, '')
  const digits = raw.replace(/\D/g, '')
  const noLeadingZero = digits.replace(/^0+/, '')
  return [...new Set([raw, raw.toLowerCase(), compact, compact.toLowerCase(), alnum.toLowerCase(), digits, noLeadingZero].filter(Boolean))]
}

export function findProductByCode(products, code, { activeOnly = true } = {}) {
  const keys = variants(code)
  if (!keys.length) return null
  const list = (Array.isArray(products) ? products : []).filter((item) => !activeOnly || item.active !== 0)
  const exact = list.find((item) =>
    [item.barcode, item.sn, item.sku].some((value) => variants(value).some((key) => keys.includes(key)))
  )
  if (exact) return exact
  const key = normalizeCode(code)
  return (
    list.find((item) =>
      [item.barcode, item.sn, item.sku, item.name].some((value) => normalizeCode(value).includes(key))
    ) || null
  )
}
