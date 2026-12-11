/** Cuánto dura la visita guardada en el navegador sin que se toque: después se borra sola. */
export const VENCE_GUARDADO_MS = 7 * 24 * 3600_000;
/** Desde cuánto tiempo sin tocarla, al volver se pregunta si sigue con esa o arma otra. */
export const AVISO_GUARDADO_MS = 12 * 3600_000;

/**
 * Qué hacer con la visita guardada en este navegador al volver a la página.
 * `guardada`: cuándo se armó o cambió por última vez (las guardadas antes de que existiera, no lo tienen).
 * - "borrar": ya pasó el viaje, o hace más de una semana que no se toca.
 * - "preguntar": se armó hace rato (o no se sabe cuándo): se muestra con un aviso para seguir o empezar de nuevo.
 * - "mostrar": es de hace poco.
 */
export function queHacerConLaGuardada(ultimoDia: string, guardada: number | undefined, hoy: string, ahora: number): "borrar" | "preguntar" | "mostrar" {
  if (ultimoDia < hoy) return "borrar";
  if (guardada === undefined || !Number.isFinite(guardada)) return "preguntar";
  const hace = ahora - guardada;
  if (hace > VENCE_GUARDADO_MS) return "borrar";
  return hace > AVISO_GUARDADO_MS ? "preguntar" : "mostrar";
}
