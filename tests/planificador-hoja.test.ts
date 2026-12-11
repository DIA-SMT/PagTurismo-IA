import assert from "node:assert/strict";
import { test } from "node:test";

import { URL_TESELA, mapaDelDia, rangoDeFechas } from "../lib/planificador-hoja.ts";
import type { Parada } from "../lib/recorrido-a-pie.ts";

const parada = (numero: number, lat: number, lng: number, base = false): Parada => ({ numero, lat, lng, titulos: [base ? "Hotel" : `Parada ${numero}`], actividades: base ? [] : [numero - 1], ...(base ? { base } : {}) });
// Casa Histórica, Plaza Independencia y Parque 9 de Julio (unas 15 cuadras de punta a punta).
const PARADAS = [parada(1, -26.8311, -65.2036), parada(2, -26.8303, -65.2038), parada(3, -26.8340, -65.1950)];

test("el mapa del día entra en el recuadro, con las teselas que lo cubren", () => {
  const mapa = mapaDelDia(PARADAS, undefined)!;
  assert.equal(mapa.recto, true);
  for (const m of mapa.marcas) {
    assert.ok(m.x >= 36 - 0.1 && m.x <= mapa.ancho - 36 + 0.1, `x ${m.x}`);
    assert.ok(m.y >= 36 - 0.1 && m.y <= mapa.alto - 36 + 0.1, `y ${m.y}`);
  }
  // Las teselas tapan todo el recuadro, sin huecos.
  const t = mapa.teselas;
  assert.ok(t.length > 0);
  assert.ok(Math.min(...t.map((x) => x.izquierda)) <= 0 && Math.min(...t.map((x) => x.arriba)) <= 0);
  assert.ok(Math.max(...t.map((x) => x.izquierda + x.tamano)) >= mapa.ancho);
  assert.ok(Math.max(...t.map((x) => x.arriba + x.tamano)) >= mapa.alto);
  // Las teselas son del zoom siguiente, a medio lado: nítidas en papel.
  assert.equal(t[0].tamano, 128);
  assert.match(URL_TESELA.osm(t[0]), /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  assert.match(URL_TESELA.carto(t[0]), /^https:\/\/[abcd]\.basemaps\.cartocdn\.com\/rastertiles\/voyager\/\d+\/\d+\/\d+\.png$/);
});

test("el norte queda arriba y el este a la derecha", () => {
  const mapa = mapaDelDia(PARADAS, undefined)!;
  const de = (n: number) => mapa.marcas.find((m) => m.numero === n)!;
  assert.ok(de(2).y < de(1).y, "la 2 está más al norte");
  assert.ok(de(3).x > de(1).x, "la 3 está más al este");
});

test("con el camino a pie, la línea lo sigue; las marcas, como en el mapa de la página", () => {
  const base = parada(0, -26.8290, -65.2060, true);
  const paradas = [base, ...PARADAS, { ...base }];
  const trazado: [number, number][] = [[-26.829, -65.206], [-26.8311, -65.2036], [-26.8303, -65.2038], [-26.834, -65.195], [-26.829, -65.206]];
  const mapa = mapaDelDia(paradas, trazado)!;
  assert.equal(mapa.recto, false);
  assert.equal(mapa.camino.split(" ").length, trazado.length);
  // Una sola casa, dibujada primero (abajo), y las paradas de la última a la primera.
  assert.deepEqual(mapa.marcas.map((m) => (m.base ? "casa" : m.numero)), ["casa", 3, 2, 1]);
  assert.deepEqual(mapa.marcas.filter((m) => !m.base).map((m) => m.clase), ["fin", "", "inicio"]);
});

test("una sola parada: el mapa la centra con el zoom más cercano", () => {
  const mapa = mapaDelDia([PARADAS[0]], undefined)!;
  assert.equal(mapa.camino, "");
  assert.deepEqual([mapa.marcas[0].x, mapa.marcas[0].y], [mapa.ancho / 2, mapa.alto / 2]);
  assert.equal(mapa.teselas[0].z, 18);
  assert.equal(mapaDelDia([], undefined), null);
});

test("las fechas de la visita, en cada idioma", () => {
  assert.equal(rangoDeFechas("2026-12-10", "2026-12-12", "es-AR"), "10–12 de diciembre");
  assert.equal(rangoDeFechas("2026-12-10", "2026-12-10", "es-AR"), "10 de diciembre");
  assert.match(rangoDeFechas("2026-12-30", "2027-01-02", "es-AR"), /30 de diciembre.*2 de enero/);
  assert.match(rangoDeFechas("2026-12-10", "2026-12-12", "en-US"), /December 10\s?–\s?12/);
});
