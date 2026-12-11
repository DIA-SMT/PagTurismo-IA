/** «Planificá tu visita» desde el chat: lo que deja Migue se limpia antes de armar la visita. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { respuestasDeMigue } from "../lib/planificador-migue.ts";

const o = { temas: ["naturaleza", "historia"], companias: ["solo", "pareja", "familia"], ritmos: ["tranquilo", "normal"], hoy: "2026-12-11" };

describe("respuestas que junta Migue para el planificador", () => {
  it("acepta lo válido y completa lo que falta como el formulario", () => {
    assert.deepEqual(respuestasDeMigue({ dias: 3, llegada: "2026-12-20", compania: "familia", intereses: ["historia", "bus", "x"] }, o), {
      primeraVez: null, dias: 3, llegada: "2026-12-20", compania: "familia", ritmo: "normal",
      intereses: ["historia", "bus"], gustos: "", movilidadReducida: false,
    });
  });

  it("corrige lo que no puede ser y descarta lo que no sirve", () => {
    const r = respuestasDeMigue({ dias: 12, llegada: "2020-01-01", compania: "otra", ritmo: "intenso", primeraVez: "sí", gustos: "  mate   y  empanadas ", movilidadReducida: "true" }, o)!;
    assert.equal(r.dias, 7);
    assert.equal(r.llegada, "2026-12-11");
    assert.equal(r.compania, "pareja");
    assert.equal(r.ritmo, "normal");
    assert.equal(r.primeraVez, null);
    assert.equal(r.gustos, "mate y empanadas");
    assert.equal(r.movilidadReducida, false);
    assert.equal(respuestasDeMigue({ dias: 0 }, o), null);
    assert.equal(respuestasDeMigue("dias=2", o), null);
    assert.equal(respuestasDeMigue([2], o), null);
    assert.equal(respuestasDeMigue({ dias: 2, gustos: "x".repeat(900) }, o)!.gustos.length, 500);
  });
});
