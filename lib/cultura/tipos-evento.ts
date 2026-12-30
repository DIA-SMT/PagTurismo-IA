/**
 * Tipos de evento (feria, espectáculo, taller…). El equipo los administra en el panel y se guardan en
 * configuracion/categorias-agenda, junto a las categorías. Mientras nadie los haya cambiado valen los de acá.
 *
 * Sin dependencias: lo usan el servidor, el navegador y las pruebas.
 */

export type TipoEvento = { id: string; titulo: string; traducciones?: { en?: { titulo: string }; pt?: { titulo: string } } };

const tipo = (id: string, titulo: string, en: string, pt: string): TipoEvento =>
  ({ id, titulo, traducciones: { en: { titulo: en }, pt: { titulo: pt } } });

export const TIPOS_INICIALES: TipoEvento[] = [
  tipo("efemeride", "Fecha del calendario", "Commemoration", "Data comemorativa"),
  tipo("festividad", "Festividad", "Festival", "Festa"),
  tipo("espectaculo", "Espectáculo", "Show", "Espetáculo"),
  tipo("feria", "Feria", "Fair", "Feira"),
  tipo("taller", "Taller", "Workshop", "Oficina"),
  tipo("taller-de-verano", "Taller de verano", "Summer workshop", "Oficina de verão"),
  tipo("deportivo", "Evento deportivo", "Sports event", "Evento esportivo"),
];

/** Siempre está disponible y no se administra: en el sitio se lee «Evento». */
export const TIPO_OTRO: TipoEvento = { id: "otro", titulo: "Otro" };

/** Los tipos guardados en configuracion/categorias-agenda, o los iniciales si todavía no hay lista. */
export function tiposDeEvento(datos: unknown): TipoEvento[] {
  const lista = (datos as { tipos?: unknown } | null | undefined)?.tipos;
  if (!Array.isArray(lista)) return TIPOS_INICIALES;
  return (lista as Partial<TipoEvento>[]).filter((t): t is TipoEvento => !!t?.id && !!t?.titulo);
}
