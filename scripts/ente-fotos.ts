/**
 * Suma las fotos del Ente Tucumán Turismo a las fichas de lugares de datos/turismo/ente-tucuman-turismo.json que
 * no las traen (el relevamiento solo trajo fotos para las fichas nuevas). Lee cada artículo del sitio del Ente
 * (__NEXT_DATA__): la imagen principal y la galería. Si la principal es la misma en varios artículos (una foto
 * genérica de la ciudad), usa la primera de la galería. Los artículos que son listas (teatros, bares) se saltean.
 *
 *   node scripts/ente-fotos.ts              qué fotos sumaría
 *   node scripts/ente-fotos.ts --escribir   las escribe en el JSON (después: npm run cultura -- paginas --archivo … --fotos)
 *
 * El importador solo completa campos vacíos: una ficha que ya tiene foto en el portal no cambia.
 */
import { readFileSync, writeFileSync } from "node:fs";

const ARCHIVO = "datos/turismo/ente-tucuman-turismo.json";
const SITIO = "https://www.tucumanturismo.gob.ar";
const CREDITO = "Ente Tucumán Turismo";
const escribir = process.argv.includes("--escribir");

type Ficha = { pagina: string; coleccion: string; slug: string; datos: Record<string, unknown> };
const archivo = JSON.parse(readFileSync(ARCHIVO, "utf8")) as { fichas: Ficha[] } & Record<string, unknown>;

// Artículos que usa una sola ficha (los compartidos son listas: «Teatros y cines», «Bares y restaurantes»).
const usos = new Map<string, number>();
for (const f of archivo.fichas) usos.set(f.pagina, (usos.get(f.pagina) ?? 0) + 1);
const candidatas = archivo.fichas.filter((f) => f.coleccion === "lugares" && !f.datos.imagen && usos.get(f.pagina) === 1);

type Articulo = { principal?: string; galeria: string[] };
// Como el resto del relevamiento: ruta relativa al sitio del Ente (/public/img/…); el importador la completa.
const absoluta = (img: string) => encodeURI(decodeURI(img.startsWith(SITIO) ? img.slice(SITIO.length) : img.startsWith("http") ? img : `/public/img/${img}`));

async function leer(pagina: string): Promise<Articulo> {
  const r = await fetch(`${SITIO}${pagina}`, { headers: { "User-Agent": "Portal de Cultura SMT (fotos del Ente)" } });
  if (!r.ok) throw new Error(`${pagina}: ${r.status}`);
  const html = await r.text();
  const datos = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!datos) throw new Error(`${pagina}: sin __NEXT_DATA__`);
  const pp = JSON.parse(datos).props?.pageProps ?? {};
  const galeria = ((pp.galleryItems ?? []) as { img?: string }[]).map((g) => g.img).filter((x): x is string => !!x).map(absoluta);
  return { principal: pp.articulo?.imagen ? absoluta(String(pp.articulo.imagen)) : undefined, galeria };
}

const leidos = new Map<string, Articulo>();
for (const f of candidatas) {
  try {
    leidos.set(f.pagina, await leer(f.pagina));
  } catch (e) {
    console.log(`  no se pudo leer ${f.pagina}: ${e instanceof Error ? e.message : e}`);
  }
}
// Una principal repetida en varios artículos es genérica (una vista de la ciudad): no sirve para un lugar.
const veces = new Map<string, number>();
for (const a of leidos.values()) if (a.principal) veces.set(a.principal, (veces.get(a.principal) ?? 0) + 1);

let sumadas = 0;
for (const f of candidatas) {
  const a = leidos.get(f.pagina);
  if (!a) continue;
  const propia = a.principal && (veces.get(a.principal) ?? 0) === 1 ? a.principal : undefined;
  const fotos = [...new Set([propia ?? a.galeria[0], ...a.galeria].filter((x): x is string => !!x))];
  if (!fotos.length) { console.log(`  sin fotos: ${f.slug}`); continue; }
  const titulo = String(f.datos.titulo ?? (f as Ficha & { paginaTitulo?: string }).paginaTitulo ?? f.slug);
  f.datos.imagen = { src: fotos[0], alt: titulo, credito: CREDITO };
  if (fotos.length > 1) f.datos.galeria = fotos.slice(1, 9).map((src) => ({ foto: { src, alt: titulo, credito: CREDITO } }));
  sumadas++;
  console.log(`  ${f.slug}: ${fotos.length} foto(s)${propia ? "" : " (principal genérica: se usa la galería)"}`);
}
console.log(`${sumadas} de ${candidatas.length} lugares con fotos del Ente.`);
if (escribir) {
  writeFileSync(ARCHIVO, `${JSON.stringify(archivo, null, 2)}\n`);
  console.log(`Escrito ${ARCHIVO}.`);
} else {
  console.log("Prueba en seco: agregá --escribir para guardarlo en el JSON.");
}
