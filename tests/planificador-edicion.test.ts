/** Planificador: los horarios (para avisar si está cerrado), el calendario (.ics) y las visitas compartidas. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { abiertoEn, alternativa, armarCatalogo, horasDelHorario, leerPedido, validarRespuesta, type FuentesCatalogo, type Plan } from "../lib/planificador.ts";
import { calendarioDeLaVisita, escaparIcs, plegarIcs } from "../lib/planificador-calendario.ts";
import { leerVisitaCompartida, textoCanonico, type AlojamientoConocido } from "../lib/planificador-compartir.ts";

// Horarios reales de fichas publicadas.
const CASA_HISTORICA = "Martes a viernes: 9 a 13 h y de 16 a 20 h · Sábado y domingo: 9 a 20 h";
const EL_PORTAL = "Lunes a sábados de 12 a 16 y de 20 a 0; domingos de 12 a 16";
const CASA_DE_GOBIERNO = "Lunes a viernes (excepto feriados) 9.00; 10.30; 12.00; 14.00; 15.00; y 16.00";
const CASA_MUSEO = "Horarios de verano, durante enero y febrero: · Lunes a Viernes de 9 a 12:30 h · Sábado y domingo de 10 a 13 h y de 16 a 20 h";
const ROSE = "Lunes a Sábado 8:00 a 13:00hs | 16:30 a 21:30. Domingo 16:30 a 21:30hs";
const LUCES = "jueves, viernes y sábados a las 20:30 horas. Los horarios varían según la temporada.";
// 2026-12-09 es miércoles.
const MIERCOLES = "2026-12-09";
const VIERNES = "2026-12-11";
const DOMINGO = "2026-12-13";
const LUNES = "2026-12-14";

describe("Los horarios escritos a mano", () => {
  it("lee los rangos de cada día, con los días heredados del tramo anterior", () => {
    assert.deepEqual(horasDelHorario(CASA_HISTORICA, MIERCOLES), { rangos: [[9, 13], [16, 20]], puntos: [] });
    assert.deepEqual(horasDelHorario(CASA_HISTORICA, DOMINGO), { rangos: [[9, 20]], puntos: [] });
    assert.deepEqual(horasDelHorario(CASA_HISTORICA, LUNES), { rangos: [], puntos: [] });
    assert.deepEqual(horasDelHorario(ROSE, MIERCOLES)?.rangos, [[8, 13], [16.5, 21.5]]);
    assert.deepEqual(horasDelHorario(ROSE, DOMINGO)?.rangos, [[16.5, 21.5]]);
  });

  it("lo que pasa la medianoche cuenta hasta tarde, y las horas sueltas son salidas", () => {
    assert.deepEqual(horasDelHorario(EL_PORTAL, MIERCOLES)?.rangos, [[12, 16], [20, 24]]);
    assert.deepEqual(horasDelHorario(EL_PORTAL, DOMINGO)?.rangos, [[12, 16]]);
    assert.deepEqual(horasDelHorario(CASA_DE_GOBIERNO, MIERCOLES)?.puntos, [9, 10.5, 12, 14, 15, 16]);
    assert.deepEqual(horasDelHorario(LUCES, VIERNES)?.puntos, [20.5]);
  });

  it("sin horas, o un horario de verano fuera de enero y febrero, no se sabe", () => {
    assert.equal(horasDelHorario("Consultar en la boletería", MIERCOLES), undefined);
    assert.equal(horasDelHorario(undefined, MIERCOLES), undefined);
    assert.equal(horasDelHorario(CASA_MUSEO, MIERCOLES), undefined);
    assert.deepEqual(horasDelHorario(CASA_MUSEO, "2027-01-13")?.rangos, [[9, 12.5]]);
  });

  it("abierto en un momento: al menos una hora dentro, o una salida a esa hora; sin datos, sí", () => {
    assert.equal(abiertoEn(CASA_HISTORICA, MIERCOLES, "manana"), true);
    // De 12 a 13 y de 19 a 20 también abre: una hora alcanza.
    assert.equal(abiertoEn(CASA_HISTORICA, MIERCOLES, "mediodia"), true);
    assert.equal(abiertoEn(EL_PORTAL, MIERCOLES, "manana"), false);
    assert.equal(abiertoEn(ROSE, DOMINGO, "manana"), false);
    assert.equal(abiertoEn(CASA_HISTORICA, LUNES, "manana"), false);
    assert.equal(abiertoEn(EL_PORTAL, DOMINGO, "noche"), false);
    assert.equal(abiertoEn(EL_PORTAL, MIERCOLES, "noche"), true);
    assert.equal(abiertoEn(CASA_DE_GOBIERNO, DOMINGO, "manana"), false);
    assert.equal(abiertoEn(CASA_DE_GOBIERNO, MIERCOLES, "tarde"), true);
    assert.equal(abiertoEn(LUCES, VIERNES, "noche"), true);
    assert.equal(abiertoEn(LUCES, MIERCOLES, "noche"), false);
    assert.equal(abiertoEn("Todos los días", MIERCOLES, "noche"), true);
  });
});

describe("La visita con los horarios", () => {
  const comun = { estado: "publicado" as const, etiquetas: [], fuentes: [], validacion: {} as never, categorias: ["historia-y-patrimonio"], costo: { modalidad: "gratis" as const } };
  const fuentes: FuentesCatalogo = {
    lugares: [
      { ...comun, slug: "casa-historica", titulo: "Casa Histórica", resumen: "Museo.", clase: "museo", horario: { texto: CASA_HISTORICA }, coordenadas: { lat: -26.8331, lng: -65.2038 } },
      { ...comun, slug: "museo-folklorico", titulo: "Museo Folklórico", resumen: "Museo.", clase: "museo", coordenadas: { lat: -26.8307, lng: -65.2057 } },
      { ...comun, slug: "museo-temprano", titulo: "Museo Temprano", resumen: "Museo.", clase: "museo", horario: { texto: "Martes a domingo: 9 a 13 h" }, imperdible: true },
    ] as never,
    experiencias: [], recorridos: [], platos: [], escapadas: [], agenda: [], salidas: [], circuitos: new Map(),
  };
  const r = leerPedido({ primeraVez: true, dias: 1, llegada: MIERCOLES, compania: "pareja", ritmo: "normal", intereses: ["historia-y-patrimonio"], idioma: "es" }, ["historia-y-patrimonio"], MIERCOLES);
  assert.ok("pedido" in r);
  const catalogo = armarCatalogo(fuentes, r.pedido);

  it("si la IA lo pone cuando está cerrado, la actividad queda pero con el aviso", () => {
    const ref = (t: string) => catalogo.find((x) => x.titulo === t)!.id;
    const texto = JSON.stringify({ titulo: "Visita", resumen: "", consejos: [], dias: [{ titulo: "", actividades: [
      { ref: ref("Casa Histórica"), momento: "manana", detalle: "De mañana." }, { ref: ref("Museo Temprano"), momento: "noche", detalle: "De noche." },
    ] }] });
    const plan = validarRespuesta(texto, r.pedido, catalogo);
    const [casa, temprano] = plan?.dias[0].actividades ?? [];
    assert.equal(casa?.titulo, "Casa Histórica", JSON.stringify(plan));
    assert.equal(casa.fueraDeHorario, undefined);
    assert.equal(temprano?.titulo, "Museo Temprano");
    assert.equal(temprano.momento, "noche");
    assert.equal(temprano.fueraDeHorario, "Martes a domingo: 9 a 13 h");
  });

  it("«Otra opción» y «Sumar» no proponen lo que está cerrado en ese momento", () => {
    const excluir: string[] = [];
    for (let i = 0; i < 4; i++) {
      const a = alternativa(r.pedido, catalogo, { fecha: MIERCOLES, momento: "noche", excluir });
      if (!a) break;
      assert.notEqual(a.titulo, "Museo Temprano");
      excluir.push(a.url!);
    }
    assert.equal(alternativa(r.pedido, catalogo, { fecha: MIERCOLES, momento: "manana", excluir: ["/lugares/casa-historica", "/lugares/museo-folklorico"] })?.titulo, "Museo Temprano");
  });
});

const plan: Plan = {
  titulo: "Tucumán en un día, con historia",
  resumen: "Casco histórico.",
  conIA: true,
  consejos: ["Llevá agua."],
  dias: [{
    fecha: MIERCOLES, titulo: "Historia", actividades: [
      { momento: "manana", titulo: "Casa Histórica", detalle: "Donde se declaró la Independencia, el 9 de julio de 1816; imperdible.", url: "/lugares/casa-historica", tipo: "lugar", coordenadas: { lat: -26.8331, lng: -65.2038 } },
      { momento: "manana", titulo: "Museo Folklórico", detalle: "Tejidos.", url: "/lugares/museo-folklorico", tipo: "lugar" },
      { momento: "noche", titulo: "Luces y sonidos", detalle: "Espectáculo.", hora: "20:30", url: "/experiencias/luces", tipo: "experiencia" },
    ],
  }],
};

describe("La visita al calendario (.ics)", () => {
  const ics = calendarioDeLaVisita(plan, { enSitio: (u) => `https://turismo.example${u}`, horaAprox: "Horario aproximado.", ahora: new Date("2026-12-09T15:00:00Z") });
  const eventos = ics.split("BEGIN:VEVENT").slice(1);

  it("un evento por actividad, en hora de Tucumán (UTC−3) y una después de la otra en el mismo momento", () => {
    assert.equal(eventos.length, 3);
    assert.match(eventos[0], /DTSTART:20261209T130000Z\r\nDTEND:20261209T143000Z/);
    assert.match(eventos[1], /DTSTART:20261209T143000Z/);
    assert.match(eventos[2], /DTSTART:20261209T233000Z\r\nDTEND:20261210T010000Z/);
    assert.match(eventos[0], /GEO:-26\.833100;-65\.203800/);
    assert.match(eventos[0], /URL:https:\/\/turismo\.example\/lugares\/casa-historica/);
  });

  it("dice cuándo la hora es aproximada, escapa los separadores y usa CRLF con líneas de hasta 75 bytes", () => {
    assert.match(eventos[0].replace(/\r\n /g, ""), /Horario aproximado\./);
    assert.doesNotMatch(eventos[2].replace(/\r\n /g, ""), /Horario aproximado/);
    assert.match(eventos[0].replace(/\r\n /g, ""), /1816\\; imperdible/);
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
    for (const linea of ics.split("\r\n")) assert.ok(new TextEncoder().encode(linea).length <= 75, linea);
    assert.equal(escaparIcs("a,b;c\nd\\"), "a\\,b\\;c\\nd\\\\");
    // No corta una letra con tilde a la mitad.
    const largo = plegarIcs(`SUMMARY:${"á".repeat(60)}`);
    assert.equal(largo.replace(/\r\n /g, ""), `SUMMARY:${"á".repeat(60)}`);
  });

  it("los UID son estables: volver a importarla actualiza en vez de duplicar", () => {
    const otra = calendarioDeLaVisita(plan, { enSitio: (u) => u, horaAprox: "", ahora: new Date("2027-01-01T00:00:00Z") });
    const uids = (x: string) => x.match(/^UID:.*$/gm);
    assert.deepEqual(uids(otra), uids(ics));
  });
});

describe("La visita compartida", () => {
  const alojamientos = new Map<string, AlojamientoConocido>([["355", { id: "355", nombre: "Sheraton Tucumán", tipo: "hotel", estrellas: 5, direccion: "Av. Soldati 380", lat: -26.8271, lng: -65.1934 }]]);

  it("deja pasar una visita como la arma el planificador y da siempre el mismo texto", () => {
    const leida = leerVisitaCompartida({ ...plan, base: { id: "355", nombre: "otro nombre", lat: 0, lng: 0 } }, alojamientos);
    assert.ok(leida);
    assert.equal(leida.dias[0].actividades.length, 3);
    // El alojamiento sale de la lista del Ente, no de lo que llegó.
    assert.deepEqual(leida.base, { id: "355", nombre: "Sheraton Tucumán", lat: -26.8271, lng: -65.1934 });
    assert.equal(textoCanonico(leida), textoCanonico(leerVisitaCompartida(JSON.parse(textoCanonico(leida)), alojamientos)!));
  });

  it("saca los enlaces de afuera, lo que no se entiende y los caracteres raros, y acota los textos", () => {
    const leida = leerVisitaCompartida({
      ...plan,
      titulo: `Mi visita‮${"x".repeat(300)}`,
      dias: [{ ...plan.dias[0], actividades: [
        { momento: "manana", titulo: "Phishing", detalle: "", url: "https://malo.example/login" },
        { momento: "manana", titulo: "Protocolo", detalle: "", url: "//malo.example" },
        { momento: "manana", titulo: "Script", detalle: "", url: "javascript:alert(1)" },
        { momento: "a la siesta", titulo: "Sin momento", detalle: "" },
        { momento: "tarde", titulo: "", detalle: "Sin título" },
        { momento: "tarde", titulo: "Bien", detalle: "x", url: "/bus-turistico?salida=3", hora: "25:00", coordenadas: { lat: -34.6, lng: -58.4 }, extra: "no" },
      ] }],
    }, alojamientos);
    assert.ok(leida);
    assert.equal(leida.titulo.length, 140);
    assert.doesNotMatch(leida.titulo, /‮/);
    const a = leida.dias[0].actividades;
    assert.deepEqual(a.map((x) => x.titulo), ["Phishing", "Protocolo", "Script", "Bien"]);
    assert.deepEqual(a.map((x) => x.url), [undefined, undefined, undefined, "/bus-turistico?salida=3"]);
    assert.deepEqual(a[3], { momento: "tarde", titulo: "Bien", detalle: "x", url: "/bus-turistico?salida=3" });
  });

  it("no es una visita: sin días, más de una semana, fechas desordenadas o sin título", () => {
    assert.equal(leerVisitaCompartida(null, alojamientos), null);
    assert.equal(leerVisitaCompartida({ ...plan, dias: [] }, alojamientos), null);
    assert.equal(leerVisitaCompartida({ ...plan, dias: Array.from({ length: 8 }, (_, i) => ({ ...plan.dias[0], fecha: `2026-12-${10 + i}` })) }, alojamientos), null);
    assert.equal(leerVisitaCompartida({ ...plan, dias: [{ ...plan.dias[0], fecha: "2026-12-10" }, { ...plan.dias[0], fecha: "2026-12-09" }] }, alojamientos), null);
    assert.equal(leerVisitaCompartida({ ...plan, dias: [{ ...plan.dias[0], fecha: "2026-13-45" }] }, alojamientos), null);
    assert.equal(leerVisitaCompartida({ ...plan, titulo: "  " }, alojamientos), null);
  });
});
