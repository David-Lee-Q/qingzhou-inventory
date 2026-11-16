import { onBeforeUnmount, ref } from 'vue'

const ERROR_TEXT = {
  'not-allowed': '麦克风权限被拒绝，请在浏览器中允许麦克风',
  'service-not-allowed': '当前环境不允许使用麦克风',
  'no-speech': '',
  'audio-capture': '未检测到可用的麦克风',
  network: '语音识别网络异常，请稍后重试',
  aborted: ''
}

export function useSpeech({ onResult, onInterim, onError, silenceMs = 5000, maxDurationMs = 60000 } = {}) {
  const SpeechRecognition =
    typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
  const supported = Boolean(SpeechRecognition)
  const listening = ref(false)
  const interim = ref('')
  const error = ref('')

  let recognition = null
  let committedFinal = ''
  let finalText = ''
  let interimText = ''
  let alternatives = []
  let silenceTimer = null
  let maxTimer = null
  let stopTimer = null
  let restartTimer = null
  let emitted = false
  let manualStop = false
  let restartCount = 0
  let deadline = 0
  let sessionId = 0

  function clearTimers() {
    clearTimeout(silenceTimer)
    clearTimeout(maxTimer)
    clearTimeout(stopTimer)
    clearTimeout(restartTimer)
    silenceTimer = null
    maxTimer = null
    stopTimer = null
    restartTimer = null
  }

  function finish() {
    manualStop = true
    clearTimers()
    const text = `${finalText} ${interimText}`.replace(/\s+/g, ' ').trim()
    if (!emitted && text) {
      emitted = true
      onResult?.(text, { alternatives: [...new Set(alternatives)].slice(0, 5) })
    }
    listening.value = false
    interim.value = ''
    recognition = null
  }

  function requestStop() {
    manualStop = true
    const current = recognition
    if (!current) {
      finish()
      return
    }
    try {
      current.stop()
    } catch {
      finish()
      return
    }
    clearTimeout(stopTimer)
    stopTimer = setTimeout(() => {
      if (listening.value) finish()
    }, 1800)
  }

  function scheduleSilence() {
    clearTimeout(silenceTimer)
    silenceTimer = setTimeout(requestStop, silenceMs)
  }

  function launch(id) {
    if (id !== sessionId || manualStop) return
    try {
      const rec = new SpeechRecognition()
      recognition = rec
      rec.lang = 'zh-CN'
      rec.continuous = true
      rec.interimResults = true
      rec.maxAlternatives = 5

      rec.onstart = () => {
        if (id !== sessionId) return
        listening.value = true
      }

      rec.onresult = (event) => {
        if (id !== sessionId) return
        let finals = ''
        let interims = ''
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i]
          if (result.isFinal) {
            finals += `${finals ? ' ' : ''}${result[0].transcript}`
            for (let a = 0; a < result.length; a += 1) {
              const candidate = String(result[a]?.transcript || '').trim()
              if (candidate) alternatives.push(candidate)
            }
          } else {
            interims += `${interims ? ' ' : ''}${result[0].transcript}`
          }
        }
        finalText = `${committedFinal}${finals ? ` ${finals}` : ''}`.replace(/\s+/g, ' ').trim()
        interimText = interims.replace(/\s+/g, ' ').trim()
        const preview = `${finalText}${interimText ? ` ${interimText}` : ''}`.trim()
        if (preview) {
          interim.value = preview
          onInterim?.(preview)
        }
        scheduleSilence()
      }

      rec.onerror = (event) => {
        if (id !== sessionId) return
        if (event.error === 'aborted') {
          if (manualStop) finish()
          return
        }
        if (event.error === 'no-speech') return
        const message = ERROR_TEXT[event.error]
        if (message) {
          error.value = message
          onError?.(message)
        }
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(event.error)) {
          requestStop()
        }
      }

      rec.onend = () => {
        if (id !== sessionId) return
        if (manualStop) {
          finish()
          return
        }
        const now = Date.now()
        if (now >= deadline || restartCount >= 20) {
          finish()
          return
        }
        committedFinal = `${finalText} ${interimText}`.replace(/\s+/g, ' ').trim()
        finalText = committedFinal
        interimText = ''
        restartCount += 1
        clearTimeout(restartTimer)
        restartTimer = setTimeout(() => launch(id), 260)
      }

      rec.start()
      listening.value = true
    } catch {
      error.value = '语音识别启动失败，请稍后重试'
      onError?.(error.value)
      finish()
    }
  }

  function start() {
    if (!supported) {
      error.value = '当前浏览器不支持语音输入，请使用 Chrome 或 Edge'
      onError?.(error.value)
      return false
    }
    if (listening.value) {
      requestStop()
      return false
    }

    error.value = ''
    interim.value = ''
    committedFinal = ''
    finalText = ''
    interimText = ''
    alternatives = []
    emitted = false
    manualStop = false
    restartCount = 0
    deadline = Date.now() + maxDurationMs
    const id = ++sessionId

    launch(id)
    if (listening.value) {
      scheduleSilence()
      maxTimer = setTimeout(() => {
        if (id === sessionId) requestStop()
      }, maxDurationMs)
    }
    return true
  }

  function stop() {
    requestStop()
  }

  function toggle() {
    return listening.value ? (requestStop(), false) : start()
  }

  onBeforeUnmount(() => {
    sessionId += 1
    manualStop = true
    clearTimers()
    try {
      recognition?.abort()
    } catch {
      /* ignore */
    }
    recognition = null
    listening.value = false
  })

  return { supported, listening, interim, error, start, stop, toggle }
}
