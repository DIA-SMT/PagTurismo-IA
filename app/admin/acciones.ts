"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { mensajeDeErrorDb, type EstadoAccion } from "@/lib/admin/acciones";
import { contextoDeLimpieza, referenciasA, todasLasFichas } from "@/lib/admin/datos";
import { ESQUEMA_CATEGORIAS_AGENDA, ESQUEMA_SITIO, ESQUEMA_TEMAS, esquemaDe } from "@/lib/admin/esquemas";
import { SLUG_VALIDO, limpiarFicha, slugDe } from "@/lib/admin/limpiar";
import { LISTAS_AMPLIABLES, esListaAmpliable, sumarOpcion, type Opcion } from "@/lib/admin/opciones";
import { comoAdmin, requerirAdmin, type Admin } from "@/lib/admin/sesion";
import { MODULOS, puede, puedeContenido, type Modulo } from "@/lib/permisos";
import { guardarFoto } from "@/lib/almacenamiento";
import { cerrarSesion } from "@/lib/auth";
import { TIPO_OTRO } from "@/lib/cultura/tipos-evento";
import { conBase } from "@/lib/db";

export async function salirDelPanel() {
  await cerrarSesion();
  redirect("/admin/ingresar");
}

function leerDatos(form: FormData): unknown {
  try {
    return JSON.parse(String(form.get("datos") ?? "{}"));
  } catch {
    return null;
  }
}

/** Alta o cambio de una ficha. La base registra el cambio en la auditoría. */
export async function guardarFicha(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  const esquema = esquemaDe(String(form.get("coleccion") ?? ""));
  if (!esquema) return { error: "Colección desconocida." };

  const original = String(form.get("slugOriginal") ?? "");
  const estado = form.get("estado") === "publicado" ? "publicado" : "borrador";
  const crudo = leerDatos(form);
  if (!crudo) return { error: "No se pudieron leer los datos del formulario. Recargá la página." };

  const filas = await todasLasFichas(admin);
  const sinPermiso = permisoDeGuardado(admin, esquema.id, original, estado, filas);
  if (sinPermiso) return { error: sinPermiso };
  const { datos, errores } = limpiarFicha(esquema, crudo, contextoDeLimpieza(filas));

  let slug = original;
  if (!original) {
    slug = String(form.get("slug") ?? "").trim() || slugDe(String(datos.titulo ?? ""));
    // Sin título ni dirección alcanza con el aviso del título.
    if (!slug) { if (!errores.titulo) errores.slug = "Escribí la dirección de la ficha."; }
    else if (!SLUG_VALIDO.test(slug)) errores.slug = "La dirección solo puede tener minúsculas, números y guiones.";
    else if (filas.some((f) => f.coleccion === esquema.id && f.slug === slug)) errores.slug = "Ya hay una ficha con esa dirección.";
  }
  if (Object.keys(errores).length) {
    return { error: "Revisá los campos marcados.", errores };
  }

  try {
    await conBase(comoAdmin(admin), async (q) => {
      if (original) {
        const r = await q(
          "update public.contenidos set estado = $3, datos = $4::text::jsonb where coleccion = $1 and slug = $2 returning slug",
          [esquema.id, original, estado, JSON.stringify(datos)],
        );
        if (!r.length) throw Object.assign(new Error("sin permiso"), { code: "42501" });
      } else {
        await q("insert into public.contenidos (coleccion, slug, estado, datos) values ($1, $2, $3, $4::text::jsonb)", [
          esquema.id, slug, estado, JSON.stringify(datos),
        ]);
      }
    });
  } catch (e) {
    return { error: mensajeDeErrorDb(e) };
  }

  revalidatePath("/", "layout");
  if (!original) redirect(`/admin/${esquema.id}/${slug}?creada=1`);
  return { ok: true, mensaje: estado === "publicado" ? "Guardado y publicado." : "Guardado como borrador." };
}

/**
 * ¿Puede guardar esta ficha? Devuelve el motivo si no. La base lo vuelve a controlar (RLS y el
 * disparador de publicación): esto es para dar un mensaje claro antes de intentar.
 */
function permisoDeGuardado(admin: Admin, coleccion: string, original: string, estado: string, filas: { coleccion: string; slug: string; estado: string }[]) {
  if (!puedeContenido(admin, coleccion, original, "editar")) return "Tu usuario no puede editar en esta sección.";
  const antes = original ? filas.find((f) => f.coleccion === coleccion && f.slug === original)?.estado : undefined;
  if ((estado === "publicado" || antes === "publicado") && !puedeContenido(admin, coleccion, original, "publicar")) {
    return antes === "publicado"
      ? "Esta ficha está publicada y tu rol no puede cambiarla. Pedile a un administrador del módulo."
      : "Tu rol no puede publicar. Guardala como borrador y un administrador del módulo la publica.";
  }
  return null;
}

/** Módulo dueño de cada configuración. */
const MODULO_CONFIGURACION: Record<string, Modulo> = { sitio: "turismo", categorias: "turismo", "categorias-agenda": "cultura" };

/** Configuración del sitio o temas y etiquetas (una sola ficha cada una, siempre vigente). */
export async function guardarConfiguracion(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  const cual = String(form.get("slugOriginal") ?? "");
  const modulo = MODULO_CONFIGURACION[cual];
  if (modulo && !puede(admin, modulo, "configurar")) return { error: "Tu usuario no puede cambiar esta configuración." };
  const esquema = cual === "sitio" ? ESQUEMA_SITIO : cual === "categorias" ? ESQUEMA_TEMAS : cual === "categorias-agenda" ? ESQUEMA_CATEGORIAS_AGENDA : null;
  if (!esquema) return { error: "Configuración desconocida." };
  const crudo = leerDatos(form);
  if (!crudo) return { error: "No se pudieron leer los datos del formulario. Recargá la página." };

  const filas = await todasLasFichas(admin);
  const { datos, errores } = limpiarFicha(esquema, crudo, contextoDeLimpieza(filas));

  if (cual === "categorias") {
    // Un tema o una etiqueta que todavía usa alguna ficha no se puede quitar.
    const quedan = {
      categorias: new Set(((datos.categorias ?? []) as { id: string }[]).map((c) => c.id)),
      etiquetas: new Set(((datos.etiquetas ?? []) as { id: string }[]).map((e) => e.id)),
    };
    // Solo cuentan las fichas: la propia configuración también tiene listas con esos nombres.
    const fichas = filas.filter((f) => f.coleccion !== "configuracion");
    for (const tipo of ["categorias", "etiquetas"] as const) {
      const faltan = new Map<string, string[]>();
      for (const f of fichas) {
        const ids = Array.isArray(f.datos[tipo]) ? (f.datos[tipo] as unknown[]).filter((x): x is string => typeof x === "string") : [];
        for (const id of ids) {
          if (!quedan[tipo].has(id)) faltan.set(id, [...(faltan.get(id) ?? []), String(f.datos.titulo ?? f.slug)]);
        }
      }
      if (faltan.size) {
        const detalle = [...faltan].map(([id, usan]) => `«${id}» (${usan.slice(0, 3).join(", ")}${usan.length > 3 ? ` y ${usan.length - 3} más` : ""})`).join("; ");
        errores[tipo] = `No se puede quitar porque todavía lo usan: ${detalle}. Sacalo de esas fichas primero.`;
      }
    }
  }
  if (cual === "categorias-agenda") {
    // Un tipo o una categoría que todavía usa algún evento no se puede quitar.
    for (const [lista, campo] of [["tipos", "clase"], ["categorias", "rubros"]] as const) {
      const quedan = new Set(((datos[lista] ?? []) as { id: string }[]).map((c) => c.id));
      if (lista === "tipos") quedan.add(TIPO_OTRO.id);
      const usadas = new Map<string, string[]>();
      for (const f of filas.filter((x) => x.coleccion === "eventos")) {
        for (const id of [f.datos[campo] ?? []].flat() as string[]) {
          if (id && !quedan.has(id)) usadas.set(id, [...(usadas.get(id) ?? []), String(f.datos.titulo ?? f.slug)]);
        }
      }
      if (usadas.size) errores[lista] = `No se puede quitar porque la usan eventos: ${[...usadas].map(([id, ev]) => `«${id}» (${ev.slice(0, 3).join(", ")}${ev.length > 3 ? ` y ${ev.length - 3} más` : ""})`).join("; ")}.`;
    }
  }
  if (Object.keys(errores).length) return { error: "Revisá los campos marcados.", errores };

  try {
    await conBase(comoAdmin(admin), (q) =>
      q(
        `insert into public.contenidos (coleccion, slug, estado, datos) values ('configuracion', $1, 'publicado', $2::text::jsonb)
         on conflict (coleccion, slug) do update set datos = excluded.datos`,
        [cual, JSON.stringify(datos)],
      ));
  } catch (e) {
    return { error: mensajeDeErrorDb(e) };
  }
  revalidatePath("/", "layout");
  return { ok: true, mensaje: "Guardado. Ya se ve en el sitio." };
}

/**
 * Suma un tipo de evento, una categoría de la agenda o un tema sin salir de la ficha que se está cargando.
 * Lee y guarda en la misma transacción: si dos personas agregan a la vez, quedan las dos.
 */
export async function agregarOpcion(lista: unknown, nombre: unknown): Promise<{ opcion?: Opcion; error?: string }> {
  const admin = await requerirAdmin();
  if (!esListaAmpliable(lista)) return { error: "Lista desconocida." };
  const { configuracion, modulo } = LISTAS_AMPLIABLES[lista];
  if (!puede(admin, modulo, "configurar")) return { error: "Tu usuario no puede agregar opciones a esta lista." };
  try {
    const r = await conBase(comoAdmin(admin), async (q) => {
      const [fila] = await q<{ datos: Record<string, unknown> }>(
        "select datos from public.contenidos where coleccion = 'configuracion' and slug = $1 for update", [configuracion]);
      const suma = sumarOpcion(lista, fila?.datos ?? {}, nombre);
      if ("datos" in suma && suma.datos) {
        await q(
          `insert into public.contenidos (coleccion, slug, estado, datos) values ('configuracion', $1, 'publicado', $2::text::jsonb)
           on conflict (coleccion, slug) do update set datos = excluded.datos`,
          [configuracion, JSON.stringify(suma.datos)],
        );
      }
      return suma;
    });
    if ("error" in r) return { error: r.error };
    revalidatePath("/", "layout");
    return { opcion: r.opcion };
  } catch (e) {
    return { error: mensajeDeErrorDb(e) };
  }
}

/** Borra una ficha si ninguna otra la usa. */
export async function borrarFicha(_previo: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const admin = await requerirAdmin();
  const esquema = esquemaDe(String(form.get("coleccion") ?? ""));
  const slug = String(form.get("slug") ?? "");
  if (!esquema || !slug) return { error: "Ficha desconocida." };
  if (!puedeContenido(admin, esquema.id, slug, "borrar")) return { error: "Tu usuario no puede borrar fichas de esta sección." };
  if (form.get("confirmar") !== "si") return { error: "Marcá la casilla para confirmar que querés borrarla." };

  const filas = await todasLasFichas(admin);
  const refs = referenciasA(filas, esquema.id, slug);
  if (refs.length) {
    const lista = refs.map((r) => `${String(r.datos.titulo ?? r.slug)} (${r.coleccion})`).join(", ");
    return { error: `No se puede borrar: la usan ${lista}. Sacala de esas fichas primero, o dejala en borrador.` };
  }
  try {
    await conBase(comoAdmin(admin), (q) => q("delete from public.contenidos where coleccion = $1 and slug = $2", [esquema.id, slug]));
  } catch (e) {
    return { error: mensajeDeErrorDb(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/admin/${esquema.id}?borrada=1`);
}

/** Sube una foto y devuelve su dirección pública para guardarla en la ficha. */
export async function subirFoto(form: FormData): Promise<{ src?: string; error?: string }> {
  const admin = await requerirAdmin();
  if (!MODULOS.some((m) => puede(admin, m, "editar"))) return { error: "Tu usuario no puede subir fotos." };
  const archivo = form.get("archivo");
  const coleccion = String(form.get("coleccion") ?? "general");
  if (!(archivo instanceof File) || !archivo.size) return { error: "Elegí una foto." };
  try {
    const { src } = await guardarFoto(archivo, /^[a-z0-9-]+$/.test(coleccion) ? coleccion : "general");
    return { src };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo subir la foto." };
  }
}
