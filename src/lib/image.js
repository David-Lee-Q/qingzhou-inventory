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

function convertToPng(file, maxSide = 512) {
  return new Promise(async (resolve, reject) => {
    try {
      if (!file?.type?.startsWith('image/')) throw new Error('请选择图片文件')
      const dataUrl = await readFile(file)
      const image = await loadImage(dataUrl)
      const naturalW = image.naturalWidth || image.width || 512
      const naturalH = image.naturalHeight || image.height || 512
      const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH))
      const width = Math.max(1, Math.round(naturalW * scale))
      const height = Math.max(1, Math.round(naturalH * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(image, 0, 0, width, height)
      resolve(canvas.toDataURL('image/png'))
    } catch (err) {
      reject(err)
    }
  })
}

export async function pickAndUploadPng({ maxSide = 512 } = {}) {
  const file = await pickImage({ camera: false })
  if (!file) return null
  const dataUrl = await convertToPng(file, maxSide)
  const res = await api.post('/upload', { data: dataUrl })
  return res.url
}

export async function downloadImageAsPng(url, filename, { maxSide = 1024 } = {}) {
  const image = await loadImage(url)
  const naturalW = image.naturalWidth || image.width || 512
  const naturalH = image.naturalHeight || image.height || 512
  const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH))
  const width = Math.max(1, Math.round(naturalW * scale))
  const height = Math.max(1, Math.round(naturalH * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0, width, height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Logo 转换失败')
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 2000)
}

export async function pickAndUpload({ camera = false } = {}) {
  const file = await pickImage({ camera })
  if (!file) return null
  return uploadImage(file)
}
