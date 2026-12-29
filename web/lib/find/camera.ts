/*
 * lib/find/camera.ts: the phone's camera, reading a barcode.
 *
 * Why: request 305: "the camera on a phone (iPhone or Android)". An iPhone's
 * browser cannot read a barcode by itself, so the app brings its own reader
 * (zxing-wasm, free and open source, MIT). It comes down only the first time
 * somebody scans, and works the same on every phone.
 *
 * Never: keep or send a picture. Each one is read on the phone and dropped.
 */
import { cleanCode } from './barcode'

export type CameraProblem = 'not allowed' | 'none' | 'failed'

// Reads one picture. The kinds are the ones printed on packs and cartons.
type Reader = (picture: ImageData) => Promise<string | null>
let reader: Promise<Reader> | null = null

async function openReader(): Promise<Reader> {
  const zxing = await import('zxing-wasm/reader')
  const file = new URL('zxing-wasm/reader/zxing_reader.wasm', import.meta.url).href
  await zxing.prepareZXingModule({ overrides: { locateFile: () => file }, fireImmediately: true })
  return async (picture) => {
    const [found] = await zxing.readBarcodes(picture, {
      formats: ['EAN13', 'EAN8', 'UPCA', 'ITF14', 'Code128', 'DataMatrix'],
      textMode: 'Plain',
      maxNumberOfSymbols: 1,
    })
    return found?.isValid ? cleanCode(found.text) : null
  }
}

function getReader(): Promise<Reader> {
  reader ??= openReader().catch((error) => {
    // No internet the first time: the next scan tries again.
    reader = null
    throw error
  })
  return reader
}

// Shows the camera in `video` and calls onCode once, with the first barcode
// read the same twice. Answers the way to stop it.
export function startCamera(
  video: HTMLVideoElement,
  onCode: (code: string) => void,
  onProblem: (problem: CameraProblem) => void,
): () => void {
  let stopped = false
  let stream: MediaStream | null = null
  const stop = () => {
    stopped = true
    stream?.getTracks().forEach((track) => track.stop())
    video.srcObject = null
  }

  async function run() {
    // ===== 1. The camera at the back =====
    if (!navigator.mediaDevices?.getUserMedia) return onProblem('none')
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : ''
      if (!stopped) {
        onProblem(
          name === 'NotAllowedError' ? 'not allowed' : name === 'NotFoundError' ? 'none' : 'failed',
        )
      }
      return
    }
    // Closed while the phone was asking for permission.
    if (stopped) return stop()

    try {
      video.srcObject = stream
      await video.play()
      const read = await getReader()

      // ===== 2. Look again and again, until the same code comes twice =====
      const canvas = document.createElement('canvas')
      const pen = canvas.getContext('2d', { willReadFrequently: true })
      let last: string | null = null
      while (!stopped && pen) {
        if (video.videoWidth > 0) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          pen.drawImage(video, 0, 0)
          const code = await read(pen.getImageData(0, 0, canvas.width, canvas.height))
          if (stopped) return
          if (code && code === last) {
            navigator.vibrate?.(60)
            stop()
            onCode(code)
            return
          }
          if (code) last = code
        }
        await new Promise((next) => setTimeout(next, 80))
      }
    } catch {
      if (stopped) return
      stop()
      onProblem('failed')
    }
  }
  void run()
  return stop
}
