import assert from "node:assert/strict";
import { test } from "node:test";

import { AVISO_GUARDADO_MS, VENCE_GUARDADO_MS, queHacerConLaGuardada } from "../lib/planificador-guardado.ts";

const AHORA = Date.UTC(2026, 11, 11, 15);
const HORA = 3600_000;

test("una visita de hace poco se muestra tal cual", () => {
  assert.equal(queHacerConLaGuardada("2026-12-13", AHORA - HORA, "2026-12-11", AHORA), "mostrar");
  assert.equal(queHacerConLaGuardada("2026-12-13", AHORA - AVISO_GUARDADO_MS, "2026-12-11", AHORA), "mostrar");
});

test("armada hace rato (el miércoles para el fin de semana): se pregunta si sigue con esa", () => {
  assert.equal(queHacerConLaGuardada("2026-12-13", AHORA - 2 * 24 * HORA, "2026-12-11", AHORA), "preguntar");
  // Las guardadas antes de este cambio no dicen cuándo: también se pregunta.
  assert.equal(queHacerConLaGuardada("2026-12-13", undefined, "2026-12-11", AHORA), "preguntar");
});

test("se borra si ya pasó el viaje o hace más de una semana que no se toca", () => {
  assert.equal(queHacerConLaGuardada("2026-12-10", AHORA - HORA, "2026-12-11", AHORA), "borrar");
  assert.equal(queHacerConLaGuardada("2026-12-30", AHORA - VENCE_GUARDADO_MS - 1, "2026-12-11", AHORA), "borrar");
  assert.equal(queHacerConLaGuardada("2026-12-30", AHORA - VENCE_GUARDADO_MS + HORA, "2026-12-11", AHORA), "preguntar");
});
