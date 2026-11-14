// Publish a texture set only after every image loads; cancellation also guards saved callbacks.
export function preloadGlassImages(urls: string[], ready: () => void, failed: () => void) {
  const images = urls.map(() => new Image())
  let remaining = images.length
  let stopped = false
  const cancel = () => {
    stopped = true
    for (const image of images) image.onload = image.onerror = null
  }
  images.forEach((image, index) => {
    image.onload = () => {
      if (stopped) return
      image.onload = image.onerror = null
      if (--remaining === 0) { cancel(); ready() }
    }
    image.onerror = () => {
      if (stopped) return
      cancel()
      failed()
    }
    image.src = urls[index]
  })
  return cancel
}
