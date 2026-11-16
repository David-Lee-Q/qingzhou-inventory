import { api } from './api'
import { compressImage, pickImages } from './image'

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片加载失败'))
    image.src = src
  })
}

async function detectBarcode(dataUrl) {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return ''
  try {
    const Detector = window.BarcodeDetector
    const supported = Detector.getSupportedFormats ? await Detector.getSupportedFormats() : []
    const wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'].filter((format) =>
      supported.includes(format)
    )
    if (!wanted.length) return ''
    const image = await loadImage(dataUrl)
    const detector = new Detector({ formats: wanted })
    const codes = await detector.detect(image)
    return codes?.[0]?.rawValue || ''
  } catch {
    return ''
  }
}

export async function pickRecognitionImages({ camera = false, limit = 3 } = {}) {
  const files = await pickImages({ camera, multiple: !camera })
  const selected = files.slice(0, Math.max(0, limit))
  const images = []
  for (const file of selected) {
    images.push(await compressImage(file, 1600, 0.86))
  }
  return images
}

export async function pickRecognitionImage(camera = false) {
  const images = await pickRecognitionImages({ camera, limit: 1 })
  return images[0] || null
}

export async function recognizeProductImages(dataUrls) {
  const images = (Array.isArray(dataUrls) ? dataUrls : []).filter(Boolean)
  if (!images.length) throw new Error('请至少上传一张识别图片')
  if (images.length > 3) throw new Error('最多支持 3 张图片同时识别')

  const [result, detectedBarcodes] = await Promise.all([
    api.post('/ocr', { images }),
    Promise.all(images.map((dataUrl) => detectBarcode(dataUrl)))
  ])

  const fields = { ...(result.fields || {}) }
  const detectedBarcode = detectedBarcodes.find(Boolean)
  if (detectedBarcode) fields.barcode = detectedBarcode
  const matched = [...new Set([...(result.matched || []), ...(detectedBarcode ? ['barcode'] : [])])]

  return { ...result, fields, matched, preview: images[0] }
}

export async function recognizeProductPhoto({ camera = false } = {}) {
  const dataUrl = await pickRecognitionImage(camera)
  if (!dataUrl) return null
  return recognizeProductImages([dataUrl])
}
