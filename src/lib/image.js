import { api } from './api'

export function pickImages({ camera = false, multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (camera) input.setAttribute('capture', 'environment')
    if (multiple) input.multiple = true
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    document.body.appendChild(input)

    let settled = false
    const finish = (files) => {
      if (settled) return
      settled = true
      resolve(files)
      setTimeout(() => input.remove(), 200)
    }
    const selectedFiles = () => Array.from(input.files || [])

    input.addEventListener('change', () => finish(selectedFiles()))
    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => finish(selectedFiles()), 400)
      },
      { once: true }
    )
    input.click()
  })
}

export async function pickImage({ camera = false } = {}) {
  const files = await pickImages({ camera })
  return files[0] || null
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片格式暂不支持'))
    image.src = src
  })
}

export async function compressImage(file, maxSide = 1280, quality = 0.82) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('请选择图片文件')
  const dataUrl = await readFile(file)
  if (file.type === 'image/gif') return dataUrl
  const image = await loadImage(dataUrl)
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

export async function uploadImage(file) {
  if (!file) return null
  const dataUrl = await compressImage(file)
  const res = await api.post('/upload', { data: dataUrl })
  return res.url
}

export async function pickAndUpload({ camera = false } = {}) {
  const file = await pickImage({ camera })
  if (!file) return null
  return uploadImage(file)
}
