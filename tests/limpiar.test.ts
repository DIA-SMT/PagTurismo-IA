/** Revisión de lo que manda un formulario del panel (lib/admin/limpiar.ts). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ESQUEMAS, ESQUEMA_CATEGORIAS_AGENDA, ESQUEMA_TEMAS, esquemaDe } from "../lib/admin/esquemas.ts";
import { limpiarFicha, slugDe, type Contexto } from "../lib/admin/limpiar.ts";
import { FOTO_TEMA_NUEVO, sumarOpcion } from "../lib/admin/opciones.ts";
import { TIPOS_INICIALES, tiposDeEvento } from "../lib/cultura/tipos-evento.ts";
import { leerSemilla } from "../lib/db/semilla.ts";
import { normalizarExperiencia, normalizarLugar } from "../lib/normalizar.ts";

const ctx: Contexto = {
  temas: new Set(["historia-y-patrimonio", "parques-y-aire-libre"]),
  etiquetas: new Set(["gratis", "a-pie"]),
  rubros: new Set(["musica"]),
  tiposEvento: new Set([...TIPOS_INICIALES.map((t) => t.id), "otro"]),
  fichas: { lugares: new Set(["plaza-independencia", "casa-historica"]), experiencias: new Set(["city-tour-bus-turistico"]) },
};

describe("campos obligatorios y tipos", () => {
  it("marca los obligatorios que faltan, con la ruta del campo", () => {
    const { errores } = limpiarFicha(esquemaDe("recorridos")!, { paradas: [{ nota: "x" }] }, ctx);
    assert.ok(errores.titulo);
    assert.ok(errores.resumen);
    assert.ok(errores["paradas.0.nombre"]);
  });

  it("convierte números y casillas, recorta textos y descarta campos desconocidos", () => {
    const { datos, errores } = limpiarFicha(esquemaDe("lugares")!, {
      titulo: "  Plaza  ", clase: "plaza", resumen: "R", imperdible: "on", inventado: "x",
      coordenadas: { lat: "-26.83", lng: "" }, costo: { modalidad: "gratis" },
    }, ctx);
    assert.deepEqual(errores, {});
    assert.equal(datos.titulo, "Plaza");
    assert.equal(datos.imperdible, true);
    assert.equal("inventado" in datos, false);
    assert.deepEqual(datos.coordenadas, { lat: -26.83 });
  });

  it("rechaza opciones, fechas y direcciones inválidas", () => {
    const { errores } = limpiarFicha(esquemaDe("eventos")!, {
      titulo: "E", resumen: "R", clase: "concierto",
      ocurrencias: [{ inicio: "mañana" }], urlOficial: "www.sin-protocolo.com",
    }, ctx);
    assert.ok(errores.clase);
    assert.ok(errores["ocurrencias.0.inicio"]);
    assert.ok(errores.urlOficial);
  });

  it("solo acepta temas, etiquetas y fichas que existen", () => {
    const { datos, errores } = limpiarFicha(esquemaDe("experiencias")!, {
      titulo: "X", resumen: "R", modalidad: "a-pie", accion: { tipo: "consultar", texto: "Consultar" },
      categorias: ["historia-y-patrimonio", "inventado"], etiquetas: ["gratis", "otra"],
      lugares: ["plaza-independencia", "no-existe"],
    }, ctx);
    assert.deepEqual(datos.categorias, ["historia-y-patrimonio"]);
    assert.deepEqual(datos.etiquetas, ["gratis"]);
    assert.ok(errores.lugares?.includes("no-existe"));
  });
});

describe("tipos de evento y listas que se amplían desde la ficha", () => {
  const evento = (clase: string) => limpiarFicha(esquemaDe("eventos")!, { titulo: "E", resumen: "R", clase, costo: { modalidad: "gratis" } }, ctx);

  it("acepta los tipos de la lista y «otro», y ningún otro", () => {
    for (const clase of ["taller", "taller-de-verano", "otro"]) assert.deepEqual(evento(clase).errores, {});
    assert.ok(evento("concierto").errores.clase);
  });

  it("los tipos iniciales valen hasta que el equipo guarda los suyos", () => {
    assert.equal(tiposDeEvento(undefined), TIPOS_INICIALES);
    assert.equal(tiposDeEvento({ categorias: [] }), TIPOS_INICIALES);
    assert.deepEqual(tiposDeEvento({ tipos: [{ id: "ronda", titulo: "Ronda" }, { id: "" }] }), [{ id: "ronda", titulo: "Ronda" }]);
  });

  it("sumar el primer tipo conserva los iniciales y no toca las categorías", () => {
    const categorias = [{ id: "musica", titulo: "Música", tono: 0 }];
    const r = sumarOpcion("tipos", { categorias }, "  Visita   guiada ");
    assert.ok("datos" in r && r.datos);
    assert.deepEqual(r.opcion, { id: "visita-guiada", titulo: "Visita guiada" });
    assert.deepEqual(r.datos.tipos, [...TIPOS_INICIALES, { id: "visita-guiada", titulo: "Visita guiada" }]);
    assert.equal(r.datos.categorias, categorias);
  });

  it("si ya existe devuelve la que está, sin nada que guardar", () => {
    assert.deepEqual(sumarOpcion("tipos", {}, "TALLER de verano"), { opcion: { id: "taller-de-verano", titulo: "Taller de verano" } });
    assert.deepEqual(sumarOpcion("tipos", {}, "Otro"), { opcion: { id: "otro", titulo: "Otro" } });
    // El identificador puede no salir del nombre actual (se lo cambiaron): cuenta el nombre.
    const datos = { categorias: [{ id: "charla", titulo: "Charlas" }] };
    assert.deepEqual(sumarOpcion("rubros", datos, "charlas"), { opcion: { id: "charla", titulo: "Charlas" } });
  });

  it("rechaza nombres vacíos o larguísimos", () => {
    for (const nombre of ["", "   ", "¡!", undefined, 5, "a".repeat(61)]) assert.ok("error" in sumarOpcion("rubros", {}, nombre), String(nombre));
  });

  it("lo que se suma pasa la revisión de su propia pantalla", () => {
    const tema = sumarOpcion("temas", { categorias: [], etiquetas: [] }, "Talleres");
    const rubro = sumarOpcion("rubros", {}, "Talleres de verano");
    const tipo = sumarOpcion("tipos", {}, "Ronda");
    assert.ok("datos" in tema && "datos" in rubro && "datos" in tipo);
    assert.equal((tema.datos!.categorias as { imagen: string }[])[0].imagen, FOTO_TEMA_NUEVO);
    assert.deepEqual(limpiarFicha(ESQUEMA_TEMAS, tema.datos, ctx).errores, {});
    assert.deepEqual(limpiarFicha(ESQUEMA_CATEGORIAS_AGENDA, rubro.datos, ctx).errores, {});
    assert.deepEqual(limpiarFicha(ESQUEMA_CATEGORIAS_AGENDA, tipo.datos, ctx).errores, {});
  });

  it("no se puede cargar un tipo «otro»: ya existe siempre", () => {
    assert.ok(limpiarFicha(ESQUEMA_CATEGORIAS_AGENDA, { tipos: [{ id: "otro", titulo: "Otro" }] }, ctx).errores["tipos.0.id"]);
  });
});

describe("reglas entre campos", () => {
  it("Reservar exige el enlace al sistema de reservas", () => {
    const { errores } = limpiarFicha(esquemaDe("experiencias")!, {
      titulo: "X", resumen: "R", modalidad: "bus", accion: { tipo: "reservar", texto: "Reservar" },
    }, ctx);
    assert.ok(errores["accion.url"]);
  });

  it("una fecha no puede terminar antes de empezar", () => {
    const { errores } = limpiarFicha(esquemaDe("eventos")!, {
      titulo: "E", resumen: "R", clase: "espectaculo",
      ocurrencias: [{ inicio: "2026-11-20T21:00", fin: "2026-11-20T19:00", estado: "confirmado" }],
    }, ctx);
    assert.ok(errores["ocurrencias.0.fin"]);
  });

  it("los identificadores de temas no se repiten", () => {
    const { errores } = limpiarFicha(ESQUEMA_TEMAS, {
      categorias: [{ id: "a", titulo: "A", imagen: "/x" }, { id: "a", titulo: "B", imagen: "/y" }], etiquetas: [],
    }, ctx);
    assert.ok(errores["categorias.1.id"]);
  });
});

describe("el contenido inicial pasa por los formularios sin perder nada", () => {
  // Si una ficha de la semilla se abre y se guarda sin tocar, el sitio la tiene que mostrar igual.
  const semilla = leerSemilla();
  const fichas = Object.fromEntries(
    Object.entries(Object.groupBy(semilla, (f) => f.coleccion)).map(([c, l]) => [c, new Set((l ?? []).map((f) => f.slug))]),
  );
  const taxonomia = semilla.find((f) => f.slug === "categorias")!.datos as { categorias: { id: string }[]; etiquetas: { id: string }[] };
  const ctxReal: Contexto = {
    temas: new Set(taxonomia.categorias.map((c) => c.id)),
    etiquetas: new Set(taxonomia.etiquetas.map((e) => e.id)),
    rubros: new Set(),
    tiposEvento: new Set([...TIPOS_INICIALES.map((t) => t.id), "otro"]),
    fichas,
  };

  for (const esquema of ESQUEMAS) {
    it(`${esquema.titulo}: sin errores`, () => {
      for (const f of semilla.filter((x) => x.coleccion === esquema.id)) {
        const { errores } = limpiarFicha(esquema, f.datos, ctxReal);
        assert.deepEqual(errores, {}, `${esquema.id}/${f.slug}`);
      }
    });
  }

  it("lugares y experiencias se normalizan igual antes y después", () => {
    for (const f of semilla.filter((x) => x.coleccion === "lugares" || x.coleccion === "experiencias")) {
      const normalizar = f.coleccion === "lugares" ? normalizarLugar : normalizarExperiencia;
      const { datos } = limpiarFicha(esquemaDe(f.coleccion)!, f.datos, ctxReal);
      assert.deepEqual(normalizar(datos, f.slug), normalizar(f.datos, f.slug), `${f.coleccion}/${f.slug}`);
    }
  });
});

describe("dirección (slug)", () => {
  it("se arma con el título sin tildes ni signos", () => {
    assert.equal(slugDe("Fiesta de la Empanada ¡2026!"), "fiesta-de-la-empanada-2026");
    assert.equal(slugDe("  Ñandú & Cía.  "), "nandu-cia");
  });
});
