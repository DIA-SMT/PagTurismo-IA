/**
 * Convierte a JPG (con miniatura) las fotos HEIC de los Books de fotos vigentes que se subieron tal cual,
 * porque el navegador del guía no las pudo achicar. Sin esto la galería pública no las muestra.
 *
 *   node scripts/fotos-heic.ts              cuántas hay (prueba en seco)
 *   node scripts/fotos-heic.ts --probar     además convierte una en memoria y muestra el resultado
 *   node scripts/fotos-heic.ts --escribir   las convierte y actualiza cada fila
 *
 * Usa BUSES_DATABASE_URL y ARCHIVOS_DIR. El HEIC original no se borra (la carpeta la comparte el sitio viejo
 * del Bus Turístico); la fila pasa a apuntar a la JPG, así que los dos sitios muestran la JPG.
 */
import postgres from "postgres";

import { readArchive } from "../lib/buses/archivos.ts";
import { PHOTO_BOOK_BUCKET } from "../lib/buses/photo-books.ts";
import { convertirFotoGuardada, nombreJpg, versionesJpg } from "../lib/buses/photo-heic.ts";

const url = process.env.BUSES_DATABASE_URL;
if (!url) {
  console.error("Falta BUSES_DATABASE_URL.");
  process.exit(1);
}
const escribir = process.argv.includes("--escribir");
const probar = process.argv.includes("--probar");
const sql = postgres(url, { max: 1 });

type Fila = { id: string; storage_path: string; original_name: string; titulo: string };

try {
  const fotos = await sql<Fila[]>`
    select p.id, p.storage_path, p.original_name, b.title as titulo
    from photo_book_photos p join photo_books b on b.id = p.book_id
    where b.expires_at > now()
      and (p.storage_path ilike '%.heic' or p.storage_path ilike '%.heif' or p.mime_type ilike 'image/hei%')
    order by b.id, p.sort_order`;
  const libros = new Set(fotos.map((f) => f.titulo));
  console.log(`${fotos.length} fotos HEIC en ${libros.size} book(s) vigente(s): ${[...libros].join(" · ") || "ninguno"}.`);

  if (probar && fotos[0]) {
    const original = await readArchive(PHOTO_BOOK_BUCKET, fotos[0].storage_path);
    if (!original) throw new Error(`No está el archivo ${fotos[0].storage_path}`);
    const inicio = Date.now();
    const { grande, miniatura } = await versionesJpg(original);
    const { default: sharp } = await import("sharp");
    const [g, m] = await Promise.all([sharp(grande).metadata(), sharp(miniatura).metadata()]);
    console.log(`Prueba: ${(original.length / 1024).toFixed(0)} KB HEIC → grande ${g.width}×${g.height} (${(grande.length / 1024).toFixed(0)} KB), miniatura ${m.width}×${m.height} (${(miniatura.length / 1024).toFixed(0)} KB) en ${Date.now() - inicio} ms.`);
  }

  if (escribir) {
    let hechas = 0;
    for (const f of fotos) {
      try {
        const jpg = await convertirFotoGuardada(f.storage_path);
        if (!jpg) { console.log(`  falta el archivo: ${f.storage_path}`); continue; }
        await sql`update photo_book_photos set storage_path = ${jpg.path}, thumb_path = ${jpg.thumbPath}, mime_type = 'image/jpeg',
          original_name = ${nombreJpg(f.original_name)}, size_bytes = ${jpg.size} where id = ${f.id}`;
        hechas++;
      } catch (e) {
        console.log(`  no se pudo convertir ${f.storage_path}: ${e instanceof Error ? e.message : e}`);
      }
    }
    console.log(`Listo: ${hechas} de ${fotos.length} convertidas.`);
  } else {
    console.log("Prueba en seco: no se cambió nada. Para convertir, agregá --escribir.");
  }
} finally {
  await sql.end();
}
