// Prepares a chosen profile photo for upload. Phone photos are usually
// several MB, so instead of rejecting them we scale them down in the browser
// and re-encode as JPEG until they fit the server's limit.

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_PHOTO_BYTES = 768 * 1024
const EDGES = [1024, 768, 512]
const QUALITIES = [0.88, 0.78, 0.68, 0.58]

export class PhotoPrepError extends Error {}

/** True when the file can go to the server unchanged. */
export function canUploadAsIs(file, maxBytes = MAX_PHOTO_BYTES) {
  return (
    Boolean(file) && PHOTO_TYPES.includes(file.type) && file.size <= maxBytes
  )
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // Fall through to <img>, which some browsers decode more formats with.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function encode(image, edge, quality) {
  const width = image.width || image.naturalWidth
  const height = image.height || image.naturalHeight
  const scale = Math.min(1, edge / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

/**
 * Returns a file the server will accept: the original when it already fits,
 * otherwise a scaled JPEG. Throws PhotoPrepError with a member-facing message.
 */
export async function preparePhoto(file, maxBytes = MAX_PHOTO_BYTES) {
  if (!file) throw new PhotoPrepError('Choose an image to upload.')
  if (canUploadAsIs(file, maxBytes)) return file
  if (file.type && !file.type.startsWith('image/')) {
    throw new PhotoPrepError(
      'That file is not an image. Choose a JPEG, PNG or WebP photo.',
    )
  }
  let image
  try {
    image = await decode(file)
  } catch {
    throw new PhotoPrepError(
      'This browser cannot read that photo format. Save it as JPEG or PNG and try again.',
    )
  }
  try {
    for (const edge of EDGES) {
      for (const quality of QUALITIES) {
        const blob = await encode(image, edge, quality)
        if (blob && blob.size <= maxBytes) {
          const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg'
          return new File([blob], name, { type: 'image/jpeg' })
        }
      }
    }
  } finally {
    image.close?.()
  }
  throw new PhotoPrepError(
    'That photo is still too large after resizing. Try a smaller image.',
  )
}
