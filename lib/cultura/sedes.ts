/**
 * Eventos cargados solo con el nombre de la sede («Cementerio del Oeste», «Plaza Los Platanos») y sin elegir la
 * ficha del lugar: si el nombre coincide con el de una ficha publicada, se toman como el mismo lugar. Así el
 * evento enlaza a la ficha, aparece en «eventos acá», en el mapa y en el planificador, sin tocar lo que cargó el
 * equipo (se resuelve al leer el contenido; en la base el evento queda igual).
 *
 * - Mismo nombre, sin importar tildes, mayúsculas ni comillas: «Plaza Los Platanos» = «Plaza Los Plátanos».
 * - O el nombre completo de la ficha dentro del de la sede, si la ficha tiene al menos tres palabras:
 *   «Lago San Miguel - Parque 9 de Julio» → Parque 9 de Julio. Con nombres cortos («Leno», «Plaza Urquiza») solo
 *   vale el nombre exacto, para no confundir lugares. Si dos fichas entran, gana la de nombre más largo.
 */

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** «Campus Ambiental “Doctora Yolanda Ortiz”» → «campus ambiental doctora yolanda ortiz». */
export const nombreDeSede = (texto: string) =>
  ` ${sinTildes(texto).toLowerCase().replace(/[^a-z0-9ñ]+/g, " ").trim()} `.replace(/\s+/g, " ");

const MIN_PALABRAS_CONTENIDO = 3;

export function buscadorDeSedes(lugares: { slug: string; titulos: string[] }[]): (sede?: string) => string | undefined {
  const exactos = new Map<string, string>();
  const largos: { nombre: string; slug: string }[] = [];
  for (const l of lugares) {
    for (const t of l.titulos) {
      const nombre = nombreDeSede(t);
      if (nombre.trim().length < 3) continue;
      if (!exactos.has(nombre)) exactos.set(nombre, l.slug);
      if (nombre.trim().split(" ").length >= MIN_PALABRAS_CONTENIDO) largos.push({ nombre, slug: l.slug });
    }
  }
  largos.sort((a, b) => b.nombre.length - a.nombre.length);
  return (sede) => {
    if (!sede) return undefined;
    const nombre = nombreDeSede(sede);
    return exactos.get(nombre) ?? largos.find((x) => nombre.includes(x.nombre))?.slug;
  };
}

/** Los eventos sin ficha de lugar que se pueden vincular por el nombre de la sede. El resto queda igual. */
export function vincularSedes<E extends { lugar?: string; sede?: string }>(eventos: E[], buscar: (sede?: string) => string | undefined): E[] {
  return eventos.map((e) => {
    if (e.lugar || !e.sede) return e;
    const lugar = buscar(e.sede);
    return lugar ? { ...e, lugar } : e;
  });
}
