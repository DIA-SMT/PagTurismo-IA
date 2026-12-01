/**
 * Lo que evita que el panel «se caiga» con el trabajo a medio hacer:
 *
 * - achicarFoto: las fotos del celular pesan 4 a 10 MB; antes de subirlas se achican en el navegador (máximo
 *   2400 px de lado). Una foto de 6 MB queda en alrededor de 1 MB.
 * - conRespaldo: si una acción del servidor falla (el panel se actualizó mientras la página estaba abierta, se
 *   cortó la conexión…), en vez de tirar la página devuelve un error que el formulario muestra.
 * - pendiente: lo escrito en una ficha se guarda en este navegador para recuperarlo después de recargar.
 */
import type { EstadoAccion } from "@/lib/admin/acciones";

const LADO_MAXIMO = 2400;
/** Por debajo de esto no vale la pena recomprimir. */
const LIVIANA = 1.5 * 1024 * 1024;

export async function achicarFoto(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/") || archivo.size <= LIVIANA) return archivo;
  try {
    const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    lienzo.getContext("2d")?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    imagen.close();
    // Un PNG puede tener transparencia (una ilustración): WebP la conserva. El resto, JPG.
    const tipo = archivo.type === "image/png" ? "image/webp" : "image/jpeg";
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, tipo, 0.86));
    if (!blob || blob.size >= archivo.size) return archivo;
    return new File([blob], archivo.name.replace(/\.[^.]+$/, tipo === "image/webp" ? ".webp" : ".jpg"), { type: tipo });
  } catch {
    return archivo;
  }
}

export const MENSAJE_SIN_CONEXION =
  "No se pudo completar. Puede que el panel se haya actualizado o que se haya cortado la conexión. Lo que escribiste quedó guardado en este navegador: recargá la página y volvé a intentarlo.";

export type EstadoConRespaldo = EstadoAccion & { desactualizado?: boolean };

/** Envuelve una acción de formulario: si falla la llamada al servidor, avisa en el formulario en vez de romper la página. */
export function conRespaldo<P extends EstadoAccion>(
  accion: (previo: P, form: FormData) => Promise<P>,
  alFallar?: () => void,
) {
  return async (previo: P, form: FormData): Promise<P & { desactualizado?: boolean }> => {
    try {
      return await accion(previo, form);
    } catch {
      alFallar?.();
      return { ...previo, ok: false, mensaje: undefined, error: MENSAJE_SIN_CONEXION, desactualizado: true };
    }
  };
}

/* ---- Lo escrito en una ficha, guardado en este navegador mientras no se guarda en el sistema ---- */

const clave = (formulario: string) => `panel-pendiente:${formulario}`;

export function guardarPendiente(formulario: string, valor: unknown) {
  try { sessionStorage.setItem(clave(formulario), JSON.stringify({ guardado: Date.now(), valor })); } catch { /* sin almacenamiento */ }
}

/** Lo guardado en las últimas 12 horas, o nada. */
export function leerPendiente<T>(formulario: string): T | undefined {
  try {
    const crudo = sessionStorage.getItem(clave(formulario));
    if (!crudo) return undefined;
    const { guardado, valor } = JSON.parse(crudo) as { guardado: number; valor: T };
    return Date.now() - guardado < 12 * 60 * 60 * 1000 ? valor : undefined;
  } catch {
    return undefined;
  }
}

export function borrarPendiente(formulario: string) {
  try { sessionStorage.removeItem(clave(formulario)); } catch { /* sin almacenamiento */ }
}
