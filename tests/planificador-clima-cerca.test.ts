/** Planificador: el pronóstico (lluvia y calor), «algo más cerca» y el alojamiento como punto de partida. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { alertaDelDia, leerPronostico, type PronosticoDia } from "../lib/clima.ts";
import {
  alternativa, armarCatalogo, armarPrompt, leerPedido, planSinIA, vaConElClima, type FuentesCatalogo, type ItemCatalogo,
} from "../lib/planificador.ts";
import { paradasDelDia } from "../lib/recorrido-a-pie.ts";

const HOY = "2026-12-09";
const costo = { modalidad: "gratis" as const };
const comun = { estado: "publicado" as const, etiquetas: [], fuentes: [], validacion: {} as never };
const lugar = (slug: string, titulo: string, clase: string, lat: number, lng: number, extra: object = {}) =>
  ({ ...comun, slug, titulo, resumen: `${titulo}.`, categorias: ["historia-y-patrimonio"], clase, costo, coordenadas: { lat, lng }, ...extra });

const fuentes: FuentesCatalogo = {
  lugares: [
    lugar("plaza-independencia", "Plaza Independencia", "plaza", -26.8297, -65.2043, { imperdible: true }),
    lugar("casa-historica", "Casa Histórica", "museo", -26.8331, -65.2038, { imperdible: true }),
    lugar("parque-9", "Parque 9 de Julio", "parque", -26.8262, -65.1903),
    lugar("teatro-san-martin", "Teatro San Martín", "teatro", -26.8178, -65.2034),
    lugar("museo-folklorico", "Museo Folklórico", "museo", -26.8307, -65.2057),
    lugar("escultorico", "Museo Escultórico", "museo al aire libre", -26.8250, -65.1880),
  ] as never,
  experiencias: [
    { ...comun, slug: "circuito", titulo: "Circuito a pie", resumen: "Casco histórico.", categorias: ["historia-y-patrimonio"], modalidad: "a-pie", guiada: true, lugares: ["casa-historica"], costo, accion: {} as never, salidas: [] },
  ] as never,
  recorridos: [],
  platos: [],
  escapadas: [{ slug: "san-javier", estado: "publicado", titulo: "Cerro San Javier", detalle: "Miradores.", imagen: {} as never, tono: 0, orden: 1 }],
  agenda: [],
  salidas: [],
  circuitos: new Map(),
};

const pedido = (cambios: Record<string, unknown> = {}) => {
  const r = leerPedido({ primeraVez: true, dias: 3, llegada: HOY, compania: "pareja", ritmo: "normal", intereses: ["historia-y-patrimonio"], idioma: "es", ...cambios }, ["historia-y-patrimonio"], HOY);
  assert.ok("pedido" in r);
  return r.pedido;
};
const dia = (p: Partial<PronosticoDia>): PronosticoDia => ({ estado: "despejado", icono: "sol", min: 18, max: 28, lluvia: 0, ...p });

describe("El pronóstico", () => {
  it("lee el pronóstico diario de Open-Meteo y se saltea lo incompleto", () => {
    const p = leerPronostico({ daily: {
      time: ["2026-12-09", "2026-12-10", "2026-12-11"],
      weather_code: [61, 0, null], temperature_2m_max: [24.6, 34.2, 30], temperature_2m_min: [19.4, 22, 20], precipitation_probability_max: [80, 5, 0],
    } });
    assert.deepEqual(p.get("2026-12-09"), { estado: "lluvia", icono: "lluvia", min: 19, max: 25, lluvia: 80 });
    assert.equal(p.get("2026-12-10")?.max, 34);
    assert.equal(p.has("2026-12-11"), false);
    assert.equal(leerPronostico(null).size, 0);
  });

  it("avisa lluvia si es probable y calor fuerte desde 33 °C", () => {
    assert.equal(alertaDelDia(dia({ lluvia: 70 })), "lluvia");
    assert.equal(alertaDelDia(dia({ estado: "tormenta", lluvia: 45 })), "lluvia");
    assert.equal(alertaDelDia(dia({ estado: "nublado", lluvia: 45 })), null);
    assert.equal(alertaDelDia(dia({ max: 35 })), "calor");
    assert.equal(alertaDelDia(dia({})), null);
    assert.equal(alertaDelDia(undefined), null);
  });
});

describe("La visita con lluvia o calor", () => {
  const p = pedido();
  const catalogo = armarCatalogo(fuentes, p);
  const porTitulo = (t: string) => catalogo.find((x) => x.titulo === t)!;

  it("sabe qué es al aire libre: plazas, parques, museos al aire libre, caminatas y escapadas", () => {
    for (const t of ["Plaza Independencia", "Parque 9 de Julio", "Museo Escultórico", "Circuito a pie", "Cerro San Javier"]) assert.equal(porTitulo(t).aireLibre, true, t);
    for (const t of ["Casa Histórica", "Teatro San Martín", "Museo Folklórico"]) assert.equal(porTitulo(t).aireLibre, undefined, t);
  });

  it("con lluvia, nada al aire libre; con calor, al aire libre solo de mañana o de noche", () => {
    const plaza = porTitulo("Plaza Independencia");
    assert.equal(vaConElClima(plaza, "lluvia", "manana"), false);
    assert.equal(vaConElClima(plaza, "calor", "manana"), true);
    assert.equal(vaConElClima(plaza, "calor", "tarde"), false);
    assert.equal(vaConElClima(plaza, null, "tarde"), true);
    assert.equal(vaConElClima(porTitulo("Casa Histórica"), "lluvia", "tarde"), true);
  });

  it("sin IA, un día de lluvia se arma bajo techo y la escapada no va ese día", () => {
    const pronostico = new Map([["2026-12-09", dia({ lluvia: 90 })], ["2026-12-11", dia({ lluvia: 90 })]]);
    const plan = planSinIA(p, catalogo, pronostico);
    assert.ok(plan.dias[0].actividades.length > 0);
    assert.ok(plan.dias[0].actividades.every((a) => !a.aireLibre), plan.dias[0].actividades.map((a) => a.titulo).join(", "));
    assert.ok(plan.dias[2].actividades.every((a) => a.tipo !== "escapada"));
    // Sin pronóstico, el día lindo puede tener plaza o parque.
    assert.ok(planSinIA(p, catalogo).dias.flatMap((d) => d.actividades).some((a) => a.aireLibre));
  });

  it("a la IA le pasa el pronóstico y marca lo que es al aire libre", () => {
    const prompt = armarPrompt(p, catalogo, new Map(), new Map([["2026-12-10", dia({ lluvia: 85 })], ["2026-12-11", dia({ max: 36 })]]));
    assert.match(prompt, /Plaza Independencia \| IMPERDIBLE \| AL AIRE LIBRE/);
    assert.match(prompt, /jueves 2026-12-10: se anuncia lluvia \(85 %\)/);
    assert.match(prompt, /viernes 2026-12-11: calor fuerte \(máxima de 36 °C\)/);
    assert.doesNotMatch(armarPrompt(p, catalogo, new Map()), /CLIMA/);
  });

  it("otra opción con lluvia no ofrece nada al aire libre", () => {
    const excluir: string[] = [];
    for (let i = 0; i < 6; i++) {
      const a = alternativa(p, catalogo, { fecha: HOY, momento: "tarde", excluir, alerta: "lluvia" });
      if (!a) break;
      assert.ok(!a.aireLibre, a.titulo);
      excluir.push(a.url!);
    }
  });
});

describe("Algo más cerca (lo elige la persona)", () => {
  const p = pedido();
  const catalogo = armarCatalogo(fuentes, p);

  it("propone lo más cercano a la actividad de antes o de después, no lo que más coincide", () => {
    const enElParque = { lat: -26.8262, lng: -65.1903 };
    const comun = alternativa(p, catalogo, { fecha: HOY, momento: "tarde", excluir: ["/lugares/parque-9"] })!;
    const cerca = alternativa(p, catalogo, { fecha: HOY, momento: "tarde", excluir: ["/lugares/parque-9"], cerca: [enElParque] })!;
    assert.equal(cerca.titulo, "Museo Escultórico");
    assert.notEqual(comun.titulo, cerca.titulo);
  });

  it("respeta la lluvia y lo ya descartado; sin nada con ubicación, null", () => {
    const enElParque = { lat: -26.8262, lng: -65.1903 };
    const conLluvia = alternativa(p, catalogo, { fecha: HOY, momento: "tarde", excluir: [], cerca: [enElParque], alerta: "lluvia" })!;
    assert.ok(!conLluvia.aireLibre, conLluvia.titulo);
    const todo = (catalogo as ItemCatalogo[]).filter((x) => x.coordenadas).map((x) => x.url);
    assert.equal(alternativa(p, catalogo, { fecha: HOY, momento: "tarde", excluir: todo, cerca: [enElParque] }), null);
  });
});

describe("El alojamiento como punto de partida", () => {
  const base = { id: "355", nombre: "Sheraton", lat: -26.8271, lng: -65.1934 };
  const actividades = [
    { titulo: "Plaza", coordenadas: { lat: -26.8297, lng: -65.2043 } },
    { titulo: "Almuerzo sin lugar" },
    { titulo: "Parque", coordenadas: { lat: -26.8262, lng: -65.1903 } },
  ];

  it("el día arranca y termina en el alojamiento (número 0), y las actividades siguen numeradas desde 1", () => {
    const paradas = paradasDelDia(actividades, base);
    assert.deepEqual(paradas.map((x) => [x.numero, x.base ?? false, x.titulos[0]]), [[0, true, "Sheraton"], [1, false, "Plaza"], [2, false, "Parque"], [0, true, "Sheraton"]]);
  });

  it("sin actividades en el mapa no hay recorrido, y un alojamiento fuera de la ciudad no cuenta", () => {
    assert.deepEqual(paradasDelDia([{ titulo: "Almuerzo" }], base), []);
    assert.equal(paradasDelDia(actividades, { ...base, lat: -34.6, lng: -58.4 }).length, 2);
  });
});
