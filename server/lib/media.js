// Poster images uploaded by Contact Points. Every upload is decoded and
// re-encoded server-side: EXIF and other metadata (including GPS) are dropped,
// orientation is applied, and the image is bounded to 1600 px on its long edge.
// Only the re-encoded JPEG is stored, in Postgres, and served publicly.
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { getPool } from './db.js'
import { POSTER_MAX_BYTES } from '../../shared/cpSessions.js'

export const POSTER_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])
const MAX_EDGE = 1600
const MAX_INPUT_PIXELS = 50_000_000

function mediaError(status, code, message) {
  return Object.assign(new Error(message), { status, code })
}

function signatureMatches(bytes, type) {
  if (type === 'image/jpeg')
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (type === 'image/png')
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  if (type === 'image/webp')
    return (
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  return false
}

/** Validate and re-encode an uploaded poster. Returns { bytes, width, height }. */
export async function preparePoster(bytes, contentType) {
  const type = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (!POSTER_INPUT_TYPES.has(type))
    throw mediaError(415, 'validation', 'Use a JPG, PNG or WebP image.')
  if (!Buffer.isBuffer(bytes) || bytes.length === 0)
    throw mediaError(400, 'validation', 'Choose an image to upload.')
  if (bytes.length > POSTER_MAX_BYTES)
    throw mediaError(413, 'payload_too_large', 'Posters must be 5 MB or less.')
  if (!signatureMatches(bytes, type))
    throw mediaError(
      400,
      'validation',
      'The file does not match its image type.',
    )
  let output
  try {
    output = await sharp(bytes, {
      failOn: 'error',
      limitInputPixels: MAX_INPUT_PIXELS,
      animated: false,
    })
      .rotate()
      .resize({
        width: MAX_EDGE,
        height: MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer({ resolveWithObject: true })
  } catch {
    throw mediaError(
      400,
      'validation',
      'This image could not be read. Save it as JPG or PNG and try again.',
    )
  }
  if (output.data.length > POSTER_MAX_BYTES)
    throw mediaError(413, 'payload_too_large', 'Posters must be 5 MB or less.')
  return {
    bytes: output.data,
    width: output.info.width,
    height: output.info.height,
  }
}

export function posterPath(id) {
  return `/media/posters/${id}.jpg`
}

export async function savePoster({ bytes, contentType, wgSlug, actorId }) {
  const pool = getPool()
  if (!pool)
    throw mediaError(503, 'storage_unavailable', 'Uploads need the database.')
  const poster = await preparePoster(bytes, contentType)
  const sha256 = createHash('sha256').update(poster.bytes).digest('hex')
  const { rows } = await pool.query(
    `INSERT INTO hub_media(kind,wg_slug,content_type,bytes,byte_size,width,height,sha256,created_by)
     VALUES('poster',$1,'image/jpeg',$2,$3,$4,$5,$6,$7)
     RETURNING id,byte_size,width,height`,
    [
      wgSlug || null,
      poster.bytes,
      poster.bytes.length,
      poster.width,
      poster.height,
      sha256,
      actorId,
    ],
  )
  const row = rows[0]
  return {
    id: row.id,
    url: posterPath(row.id),
    byteSize: row.byte_size,
    width: row.width,
    height: row.height,
  }
}

export async function readPoster(id) {
  const pool = getPool()
  if (!pool || !/^[0-9a-f-]{36}$/.test(String(id || ''))) return null
  const { rows } = await pool.query(
    `SELECT bytes,byte_size,content_type FROM hub_media
      WHERE id=$1 AND kind='poster' AND removed_at IS NULL`,
    [id],
  )
  return rows[0] || null
}

/** Hide a poster immediately (staff take-down). */
export async function removePosterByUrl(url, actorId) {
  const match = /^\/media\/posters\/([0-9a-f-]{36})\.jpg$/.exec(
    String(url || ''),
  )
  const pool = getPool()
  if (!match || !pool) return false
  const result = await pool.query(
    `UPDATE hub_media SET removed_at=now(), removed_by=$2
      WHERE id=$1 AND removed_at IS NULL`,
    [match[1], actorId],
  )
  return result.rowCount > 0
}

/** Public, immutable poster route: GET /media/posters/<id>.jpg */
export function posterHandler() {
  return async (req, res, next) => {
    try {
      const match = /^([0-9a-f-]{36})\.jpg$/.exec(String(req.params.file || ''))
      if (!match) return res.status(404).type('text/plain').send('Not found')
      const poster = await readPoster(match[1])
      if (!poster) {
        res.set('Cache-Control', 'no-store')
        return res.status(404).type('text/plain').send('Not found')
      }
      res.set('Content-Type', 'image/jpeg')
      res.set('Content-Length', String(poster.byte_size))
      res.set('Cache-Control', 'public, max-age=300')
      res.set('Content-Disposition', 'inline')
      res.set('Cross-Origin-Resource-Policy', 'cross-origin')
      res.send(poster.bytes)
    } catch (error) {
      next(error)
    }
  }
}
