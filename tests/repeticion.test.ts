/** Actividades semanales: cargarlas de una vez en el panel y contarlas bien en el sitio. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { unaPorSerie, type OcurrenciaAgenda } from "../lib/cultura/agenda.ts";
import { armarFechas, describirSerie, sumarFechas, type Repeticion } from "../lib/cultura/repeticion.ts";
import { horaDeTarjeta } from "../lib/fechas.ts";
import type { Idioma } from "../lib/i18n/config.ts";

// Lo que pidió Cultura: «todos los lunes y miércoles de enero», de 9:30 a 11:30.
const ENERO: Repeticion = { dias: [1, 3], desde: "2027-01-01", hasta: "2027-01-31", horaInicio: "09:30", horaFin: "11:30" };
const fechasDe = (r: Partial<Repeticion> = {}) => {
  const a = armarFechas({ ...ENERO, ...r });
  assert.ok("fechas" in a, "falta" in a ? a.falta : "");
  return a.fechas;
};
const faltaDe = (r: Partial<Repeticion>) => {
  const a = armarFechas({ ...ENERO, ...r });
  return "falta" in a ? a.falta : "";
};
const confirmadas = (r: Partial<Repeticion> = {}) => fechasDe(r).map((f) => ({ ...f, estado: "confirmado" as const }));

describe("Repetir cada semana (panel)", () => {
  it("todos los lunes y miércoles de enero, con su horario", () => {
    const f = fechasDe();
    assert.deepEqual(f.map((x) => x.inicio.slice(8, 10)), ["04", "06", "11", "13", "18", "20", "25", "27"]);
    assert.deepEqual(f[0], { inicio: "2027-01-04T09:30", fin: "2027-01-04T11:30" });
  });

  it("incluye el primer y el último día, cruza de mes y la hora de fin es opcional", () => {
    const f = fechasDe({ dias: [0], desde: "2027-01-31", hasta: "2027-02-28", horaFin: "" });
    assert.deepEqual(f.map((x) => x.inicio.slice(0, 10)), ["2027-01-31", "2027-02-07", "2027-02-14", "2027-02-21", "2027-02-28"]);
    assert.equal(f[0].fin, undefined);
  });

  it("dice qué falta en vez de armar algo mal", () => {
    assert.match(faltaDe({ dias: [] }), /al menos un día/);
    assert.match(faltaDe({ hasta: "" }), /desde y hasta/);
    assert.match(faltaDe({ hasta: "2026-12-01" }), /anterior/);
    assert.match(faltaDe({ horaInicio: "" }), /hora de inicio/);
    assert.match(faltaDe({ horaFin: "09:00" }), /posterior/);
    assert.match(faltaDe({ hasta: "2027-01-02" }), /no cae ninguno/);
    assert.match(faltaDe({ dias: [0, 1, 2, 3, 4, 5, 6], hasta: "2028-01-01" }), /más de 200/);
  });

  it("no repite la fecha que ya estaba: le pone el horario de fin y conserva su nota", () => {
    const filas = sumarFechas([{ inicio: "2027-01-04T09:30", fin: "", estado: "confirmado", sede: "Casa de la cultura" }, {}, { inicio: "", estado: "confirmado" }], fechasDe());
    assert.equal(filas.length, 8);
    assert.deepEqual(filas[0], { inicio: "2027-01-04T09:30", fin: "2027-01-04T11:30", estado: "confirmado", sede: "Casa de la cultura" });
    assert.deepEqual(filas[7], { inicio: "2027-01-27T09:30", fin: "2027-01-27T11:30", estado: "confirmado", sede: "Casa de la cultura" });
  });

  it("queda en orden y respeta una fecha cancelada", () => {
    const filas = sumarFechas([{ inicio: "2027-02-01T09:30" }, { inicio: "2027-01-06T09:30", fin: "2027-01-06T11:30", estado: "cancelado" }], fechasDe());
    assert.equal(filas.length, 9);
    assert.equal(filas[1].estado, "cancelado");
    assert.equal(filas[8].inicio, "2027-02-01T09:30");
  });
});

describe("Actividades semanales (sitio)", () => {
  const cuenta = (r: Partial<Repeticion>, idioma: Idioma = "es") => describirSerie(confirmadas(r), idioma);

  it("cuenta los días, el horario y hasta cuándo, en los tres idiomas", () => {
    assert.deepEqual(cuenta({}), { dias: "Lunes y miércoles", horario: "09:30 a 11:30 h", hasta: "hasta el 27 de enero" });
    assert.deepEqual(cuenta({}, "en"), { dias: "Mondays and Wednesdays", horario: "9:30 AM – 11:30 AM", hasta: "until January 27" });
    assert.deepEqual(cuenta({}, "pt"), { dias: "Segundas e quartas", horario: "09:30 – 11:30", hasta: "até 27 de janeiro" });
  });

  it("nombra bien los días seguidos, el fin de semana y todos los días", () => {
    assert.equal(cuenta({ dias: [5, 1, 2, 4, 3] })!.dias, "De lunes a viernes");
    assert.equal(cuenta({ dias: [0, 6] })!.dias, "Sábados y domingos");
    assert.equal(cuenta({ dias: [0, 1, 2, 3, 4, 5, 6] })!.dias, "Todos los días");
    assert.equal(cuenta({ dias: [6], horaFin: "" })!.horario, "09:30 h");
  });

  it("sigue siendo semanal si una fecha se cancela", () => {
    const fechas = describirSerie(confirmadas().map((o, i) => (i === 2 ? { ...o, estado: "cancelado" as const } : o)), "es");
    assert.equal(fechas!.dias, "Lunes y miércoles");
  });

  it("no llama semanal a lo que no lo es", () => {
    const dias = (d: string[], hora = "21:00") => d.map((x) => ({ inicio: `${x}T${hora}`, estado: "confirmado" as const }));
    assert.equal(describirSerie(dias(["2027-03-12", "2027-03-13"]), "es"), undefined, "dos funciones");
    assert.equal(describirSerie(dias(["2027-03-12", "2027-03-13", "2027-03-14"]), "es"), undefined, "un festival de tres días");
    assert.equal(describirSerie(dias(["2027-01-02", "2027-02-06", "2027-03-06", "2027-04-03"]), "es"), undefined, "una vez por mes");
    assert.equal(describirSerie([...confirmadas({ dias: [1] }), ...dias(["2027-01-06"])], "es"), undefined, "horarios distintos");
  });

  it("en el listado aparece una vez, en su próxima fecha; una cancelada se sigue viendo", () => {
    const base = { titulo: "Óleo", url: "/x", rubros: [], gratis: true, destacado: false, fueraDeLaCiudad: false, enCurso: false };
    const lista: OcurrenciaAgenda[] = [
      ...confirmadas().map((o) => ({ ...base, ...o, evento: "oleo", serie: "Lunes y miércoles" })),
      { ...base, evento: "oleo", inicio: "2027-01-29T09:30", estado: "cancelado" },
      { ...base, evento: "obra", inicio: "2027-03-12T21:00", estado: "confirmado" },
      { ...base, evento: "obra", inicio: "2027-03-13T21:00", estado: "confirmado" },
    ];
    assert.deepEqual(unaPorSerie(lista).map((o) => o.inicio.slice(5, 10)), ["01-04", "01-29", "03-12", "03-13"]);
  });

  it("la tarjeta muestra el horario completo solo si termina el mismo día", () => {
    assert.equal(horaDeTarjeta("2027-01-04T09:30", "es", "2027-01-04T11:30"), "09:30 a 11:30 h");
    assert.equal(horaDeTarjeta("2027-01-04T23:00", "es", "2027-01-05T02:00"), "23:00 h");
    assert.equal(horaDeTarjeta("2027-01-04T09:30", "es", ""), "09:30 h");
  });
});
