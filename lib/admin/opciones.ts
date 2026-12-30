/**
 * Listas de opciones que el equipo puede ampliar sin salir de una ficha (botón «Agregar» del formulario):
 * tipos y categorías de la agenda, y temas. Acá está qué se agrega; lo guarda agregarOpcion (app/admin/acciones.ts).
 *
 * Sin dependencias del servidor: lo usan el panel y las pruebas.
 */

import { TIPO_OTRO, tiposDeEvento } from "../cultura/tipos-evento.ts";
import type { Modulo } from "../permisos.ts";
import { slugDe } from "./limpiar.ts";

type Json = Record<string, unknown>;
export type Opcion = { id: string; titulo: string };

/** Dónde vive cada lista (configuracion/<configuracion>, en `clave`) y qué módulo la administra. */
export const LISTAS_AMPLIABLES = {
  tipos: { configuracion: "categorias-agenda", clave: "tipos", modulo: "cultura" },
  rubros: { configuracion: "categorias-agenda", clave: "categorias", modulo: "cultura" },
  temas: { configuracion: "categorias", clave: "categorias", modulo: "turismo" },
} as const satisfies Record<string, { configuracion: string; clave: string; modulo: Modulo }>;

export type ListaAmpliable = keyof typeof LISTAS_AMPLIABLES;
export const esListaAmpliable = (x: unknown): x is ListaAmpliable => typeof x === "string" && Object.hasOwn(LISTAS_AMPLIABLES, x);

/** Un tema es una tarjeta con foto: arranca con esta hasta que alguien elija otra en «Temas y etiquetas». */
export const FOTO_TEMA_NUEVO = "/img/cultura/evento-predeterminado.jpg";

const MAXIMO = 200;

/**
 * Suma una opción a la configuración. Si ya hay una con ese nombre devuelve la que está, sin `datos`: no hay
 * nada que guardar.
 */
export function sumarOpcion(lista: ListaAmpliable, datos: Json, nombre: unknown): { error: string } | { opcion: Opcion; datos?: Json } {
  const titulo = typeof nombre === "string" ? nombre.trim().replace(/\s+/g, " ") : "";
  const id = slugDe(titulo);
  if (!id) return { error: "Escribí el nombre." };
  if (titulo.length > 60) return { error: "El nombre es demasiado largo (hasta 60 letras)." };

  const { clave } = LISTAS_AMPLIABLES[lista];
  const guardadas = datos[clave];
  const actuales: Opcion[] = lista === "tipos" ? tiposDeEvento(datos) : Array.isArray(guardadas) ? (guardadas as Opcion[]) : [];
  const repetida = [...actuales, ...(lista === "tipos" ? [TIPO_OTRO] : [])].find((o) => o.id === id || slugDe(String(o.titulo ?? "")) === id);
  if (repetida) return { opcion: { id: repetida.id, titulo: repetida.titulo } };
  if (actuales.length >= MAXIMO) return { error: "La lista está completa: quitá alguna opción que no se use." };

  const extra = lista === "rubros" ? { tono: actuales.length % 4 } : lista === "temas" ? { detalle: "", imagen: FOTO_TEMA_NUEVO } : {};
  return { opcion: { id, titulo }, datos: { ...datos, [clave]: [...actuales, { id, titulo, ...extra }] } };
}
