// Fotos HEIC (las de iPhone) del Book de fotos → JPG con miniatura, en el servidor.
//
// Por qué: el panel achica las fotos en el navegador del guía antes de subirlas, pero Chrome (Windows, Android)
// no sabe leer HEIC; esas fotos se subían tal cual, sin miniatura, y la galería pública no las podía mostrar
// (Chrome tampoco las muestra). Ahora el servidor las convierte al registrarlas, y scripts/fotos-heic.ts
// convierte las que ya estaban subidas.
//
// El HEIC original NO se borra: la carpeta de archivos la comparte el sitio viejo del Bus Turístico.

import { randomUUID } from 'node:crypto'

import { readArchive, uploadArchive } from './archivos.ts'
import { PHOTO_BOOK_BUCKET } from './photo-books.ts'

export const LADO_GRANDE = 1920
export const LADO_MINIATURA = 600

export const esHeic = (nombre: string, mime?: string | null) =>
  /\.(heic|heif)$/i.test(nombre) || /^image\/hei[cf]/i.test(mime ?? '')

/** De un HEIC, la versión grande (para ver y descargar) y la miniatura, en JPG. */
export async function versionesJpg(heic: Uint8Array): Promise<{ grande: Buffer; miniatura: Buffer }> {
  const { default: convertir } = await import('heic-convert')
  const jpg = Buffer.from(await convertir({ buffer: Buffer.from(heic), format: 'JPEG', quality: 0.92 }))
  const { default: sharp } = await import('sharp')
  const achicar = (lado: number, calidad: number) =>
    sharp(jpg).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: calidad, mozjpeg: true }).toBuffer()
  const [grande, miniatura] = await Promise.all([achicar(LADO_GRANDE, 82), achicar(LADO_MINIATURA, 70)])
  return { grande, miniatura }
}

/**
 * Convierte una foto HEIC ya guardada: escribe la JPG (misma ruta con .jpg, así conserva el orden del book) y su
 * miniatura, y devuelve lo que hay que guardar en la fila. null si el archivo no está.
 */
export async function convertirFotoGuardada(storagePath: string): Promise<{ path: string; thumbPath: string; size: number } | null> {
  const original = await readArchive(PHOTO_BOOK_BUCKET, storagePath)
  if (!original) return null
  const { grande, miniatura } = await versionesJpg(original)
  const base = storagePath.replace(/\.(heic|heif)$/i, '')
  const corte = base.lastIndexOf('/')
  const path = `${base}.jpg`
  const thumbPath = `${base.slice(0, corte)}/thumb-${base.slice(corte + 1)}-${randomUUID().slice(0, 8)}.jpg`
  await uploadArchive(PHOTO_BOOK_BUCKET, path, grande, { upsert: true })
  await uploadArchive(PHOTO_BOOK_BUCKET, thumbPath, miniatura, { upsert: true })
  return { path, thumbPath, size: grande.length }
}

/** El nombre que se muestra y se descarga, con .jpg. */
export const nombreJpg = (nombre: string) => `${nombre.replace(/\.[^/.]+$/, '') || 'foto'}.jpg`

/** Miniatura JPG de una foto que sharp sabe leer (JPG, PNG, WebP). */
export async function miniaturaJpg(foto: Uint8Array): Promise<Buffer> {
  const { default: sharp } = await import('sharp')
  return sharp(Buffer.from(foto)).rotate().resize({ width: LADO_MINIATURA, height: LADO_MINIATURA, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 70, mozjpeg: true }).toBuffer()
}
