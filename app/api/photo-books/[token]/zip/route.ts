import { NextRequest, NextResponse } from 'next/server'

import { readArchive } from '@/lib/buses/archivos'
import { getSql } from '@/lib/buses/db'
import { MAX_PHOTOS_PER_BOOK, PHOTO_BOOK_BUCKET } from '@/lib/buses/photo-books'
import { nombresUnicos, zipSinComprimir } from '@/lib/zip'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type FotoDelBook = { id: string; storage_path: string; original_name: string }

/**
 * GET /api/photo-books/[token]/zip?ids=a,b,c — varias fotos del book en un .zip (sin ids: todas). Mismas reglas
 * que cada foto: hace falta el token del QR y que el book no haya vencido.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params
  const pedidas = new Set((request.nextUrl.searchParams.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean))

  let book: { tour_date: string; fotos: FotoDelBook[] } | undefined
  try {
    const sql = getSql()
    const filas = await sql<{ tour_date: string; fotos: FotoDelBook[] }[]>`
      select b.tour_date::text as tour_date,
        coalesce((select json_agg(json_build_object('id', p.id, 'storage_path', p.storage_path, 'original_name', p.original_name)
                  order by p.sort_order, p.created_at) from photo_book_photos p where p.book_id = b.id), '[]'::json) as fotos
      from photo_books b
      where b.access_token = ${token} and b.expires_at > ${new Date().toISOString()}`
    book = filas[0]
  } catch (error) {
    console.error('No se pudo leer el book para el zip:', (error as Error).message)
    return NextResponse.json({ error: 'No pudimos preparar tus fotos en este momento. Probá de nuevo en un rato.' }, { status: 503 })
  }
  if (!book) return NextResponse.json({ error: 'Este book no existe o ya venció.' }, { status: 404 })

  const elegidas = book.fotos.filter((f) => !pedidas.size || pedidas.has(f.id)).slice(0, MAX_PHOTOS_PER_BOOK)
  if (!elegidas.length) return NextResponse.json({ error: 'Elegí al menos una foto.' }, { status: 400 })

  const leidas = await Promise.all(elegidas.map(async (f) => ({ f, datos: await readArchive(PHOTO_BOOK_BUCKET, f.storage_path).catch(() => null) })))
  const archivos: { f: FotoDelBook; datos: Uint8Array }[] = []
  for (const x of leidas) if (x.datos) archivos.push({ f: x.f, datos: x.datos })
  if (!archivos.length) return NextResponse.json({ error: 'No se pudieron abrir las fotos.' }, { status: 502 })

  const nombres = nombresUnicos(archivos.map((x, i) => x.f.original_name || `foto-${i + 1}.jpg`))
  const zip = zipSinComprimir(archivos.map((x, i) => ({ nombre: nombres[i], datos: x.datos })))
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="fotos-bus-turistico-${book.tour_date.slice(0, 10)}.zip"`,
      'Content-Length': String(zip.length),
      'Cache-Control': 'private, no-store',
    },
  })
}
