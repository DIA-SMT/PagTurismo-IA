"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { HojaDeViaje } from "./HojaDeViaje";
import { Icono } from "./Iconos";
import { MapaDelDia, enlaceComoLlegar } from "./MapaDelDia";
import { Vinculo as Link, useIdioma } from "@/components/i18n/Idioma";
import { formatear } from "@/lib/i18n/definir";
import { LOCALE, localizarRuta, type Idioma } from "@/lib/i18n/config";
import type { comun } from "@/lib/i18n/textos/comun";
import type { planificador } from "@/lib/i18n/textos/planificador";
import { alertaDelDia } from "@/lib/clima";
import type { ActividadPlan, Compania, DiaPlan, Momento, Plan, Ritmo } from "@/lib/planificador";
import { calendarioDeLaVisita } from "@/lib/planificador-calendario";
import { queHacerConLaGuardada } from "@/lib/planificador-guardado";
import { EVENTO_DE_MIGUE, tomarRespuestasDeMigue } from "@/lib/planificador-migue";
import type { Teselas } from "@/lib/planificador-hoja";
import {
  LEJOS_METROS, distanciaTexto, duracionTexto, paradasDelDia, textoDePuntos, type Base, type Parada, type Punto, type RecorridoAPie,
} from "@/lib/recorrido-a-pie";
import type { TipoAlojamiento } from "@/lib/turismo/alojamientos";

type Textos = (typeof planificador)["es"];
type Cielo = (typeof comun)["es"]["clima"];
/** Un alojamiento habilitado para elegir como punto de partida (la página pasa la lista del Ente). */
export type AlojamientoParaElegir = Punto & { id: string; nombre: string; tipo: TipoAlojamiento; estrellas: number };

const RITMOS: Ritmo[] = ["tranquilo", "normal", "intenso"];
const COMPANIAS: Compania[] = ["solo", "pareja", "familia", "amigos", "mayores"];
const ICONO_TIPO: Record<string, string> = {
  lugar: "ubicacion", experiencia: "estrella", recorrido: "caminata", sabor: "plato", escapada: "brujula", evento: "calendario", bus: "bus-linea",
};
const GUARDADO = "turismo-plan-visita";
const ORDEN_MOMENTOS: Momento[] = ["manana", "mediodia", "tarde", "noche"];
/** Un día con muchas actividades ya no ofrece sumar más. */
const MAX_POR_DIA = 6;
type Opinion = "si" | "no";
/** Espacios especiales de Intl (cambian según el motor): se pasan a espacios comunes. */
const ESPACIOS = new RegExp(`[${String.fromCharCode(0xa0, 0x2009, 0x202f)}]`, "g");

/** Una pregunta por paso; las de una sola respuesta avanzan solas al elegir. */
const PASOS = ["primera", "dias", "llegada", "compania", "ritmo", "intereses", "gustos"] as const;
type Paso = (typeof PASOS)[number];

type Respuestas = {
  primeraVez: boolean | null; dias: number; llegada: string; compania: Compania; ritmo: Ritmo;
  intereses: string[]; gustos: string; movilidadReducida: boolean;
};

/**
 * Espera a que carguen las imágenes de la hoja impresa (stickers y calles del mapa), hasta un límite: la
 * impresión toma lo que ya está en pantalla. Devuelve cuántas teselas del mapa cargaron y cuántas fallaron.
 */
async function precargarHoja(limite = 6000): Promise<{ teselas: number; fallidas: number }> {
  const hoja = document.querySelector(".hoja");
  if (!hoja) return { teselas: 0, fallidas: 0 };
  const fuentes = [
    ...[...hoja.querySelectorAll("img")].map((i) => ({ src: i.src, tesela: false })),
    ...[...hoja.querySelectorAll("image")].map((i) => ({ src: i.getAttribute("href") ?? "", tesela: true })),
  ].filter((x) => x.src);
  const cuenta = { teselas: 0, fallidas: 0 };
  const cargar = ({ src, tesela }: { src: string; tesela: boolean }) => new Promise<void>((listo) => {
    const img = new Image();
    img.onload = () => { if (tesela) cuenta.teselas++; listo(); };
    img.onerror = () => { if (tesela) cuenta.fallidas++; listo(); };
    img.src = src;
  });
  await Promise.race([Promise.all(fuentes.map(cargar)), new Promise((listo) => setTimeout(listo, limite))]);
  return cuenta;
}

const sumarDia = (dia: string, n: number) => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10);
};

const enSitio = (url: string, idioma: Idioma, origen: string) => (url.startsWith("http") ? url : `${origen}${localizarRuta(url, idioma)}`);

/** La visita como texto, para mandarla por WhatsApp o compartirla: día, momento, actividad y su enlace. */
function textoParaCompartir(plan: Plan, t: Textos, idioma: Idioma, origen: string, fechaLarga: (dia: string) => string): string {
  const lineas = [plan.titulo, ""];
  plan.dias.forEach((d, i) => {
    lineas.push(`*${formatear(t.dia, { n: i + 1 })} · ${fechaLarga(d.fecha)}*`);
    for (const a of d.actividades) {
      lineas.push(`• ${t.momentos[a.momento]}${a.hora ? ` ${a.hora} h` : ""}: ${a.titulo}${a.url ? ` ${enSitio(a.url, idioma, origen)}` : ""}`);
    }
    lineas.push("");
  });
  lineas.push(formatear(t.armadaEn, { url: enSitio("/planifica", idioma, origen) }));
  return lineas.join("\n");
}

/** El recorrido de un día: sus paradas y, cuando llega del servidor, el camino a pie (null: no se pudo calcular). */
type RecorridoDia = { paradas: Parada[]; clave: string; aPie?: RecorridoAPie | null };

/** Un día en el mapa: las paradas numeradas, el camino por las calles y el enlace para ir caminando. */
function DiaEnMapa({ dia, n, t, recorrido }: { dia: DiaPlan; n: number; t: Textos; recorrido: RecorridoDia }) {
  const { paradas, aPie } = recorrido;
  if (!paradas.length) return <p className="planificador__libre">{t.sinUbicaciones}</p>;
  const sinUbicacion = dia.actividades.filter((_, j) => !paradas.some((p) => p.actividades.includes(j))).map((a) => a.titulo);
  const comoLlegar = enlaceComoLlegar(paradas);
  return (
    <div className="planificador__mapa">
      <MapaDelDia paradas={paradas} trazado={aPie?.trazado} etiqueta={formatear(t.mapaDe, { n })} />
      {aPie === null && paradas.length > 1 && <p className="planificador__nota-mapa">{t.recorridoAprox}</p>}
      {sinUbicacion.length > 0 && <p className="planificador__nota-mapa">{formatear(t.sinUbicacionAlgunas, { titulos: sinUbicacion.join(" · ") })}</p>}
      {comoLlegar && (
        <a className="enlace-flecha" href={comoLlegar} target="_blank" rel="noopener noreferrer">
          <Icono nombre="caminata" tamano={16} /> {t.comoLlegar}
        </a>
      )}
    </div>
  );
}

/**
 * Planificador de la visita (Planificá tu visita): una pregunta por vez en una tarjeta compacta y el
 * itinerario que devuelve /api/planifica/itinerario. El último plan queda en este navegador.
 */
export function PlanificadorVisita({ t, cielo, alojamientos = [], temas, hoy, compartida = null, pidioCompartida = false }: {
  t: Textos; cielo: Cielo; alojamientos?: AlojamientoParaElegir[]; temas: { id: string; titulo: string }[]; hoy: string;
  /** Una visita que le compartieron por enlace (/planifica?visita=…), si existe y no venció. */
  compartida?: Plan | null;
  /** Vino con un enlace de visita compartida (aunque ya no exista). */
  pidioCompartida?: boolean;
}) {
  const idioma = useIdioma();
  const id = useId();
  const manana = sumarDia(hoy, 1);
  const [r, setR] = useState<Respuestas>({
    primeraVez: null, dias: 2, llegada: hoy, compania: "pareja", ritmo: "normal", intereses: [], gustos: "", movilidadReducida: false,
  });
  const [paso, setPaso] = useState(0);
  const [otraFecha, setOtraFecha] = useState(false);
  const [estado, setEstado] = useState<"formulario" | "cargando" | "plan">("formulario");
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const pregunta = useRef<HTMLHeadingElement>(null);
  const movio = useRef(false);
  // Mientras arma: un mensaje que va cambiando (la IA tarda entre 15 y 30 segundos).
  const [pasoCarga, setPasoCarga] = useState(0);
  // «Otra opción»: lo que ya se descartó no vuelve; una actividad por vez.
  const [descartadas, setDescartadas] = useState<string[]>([]);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [mapas, setMapas] = useState<Set<string>>(new Set());
  // El camino a pie de cada día, por sus paradas (si cambia una actividad, cambia la clave y se vuelve a pedir).
  const [caminos, setCaminos] = useState<Record<string, RecorridoAPie | null>>({});
  const pedidos = useRef(new Set<string>());
  // Para «Deshacer»: la visita como estaba antes del último cambio (quitar, sumar u otra opción).
  const [anterior, setAnterior] = useState<Plan | null>(null);
  const [ultimoCambio, setUltimoCambio] = useState("");
  const [opinion, setOpinion] = useState<Opinion | null>(null);
  const [enlace, setEnlace] = useState("");
  const [creandoEnlace, setCreandoEnlace] = useState(false);
  const [esCompartida, setEsCompartida] = useState(false);
  const [vencida, setVencida] = useState(false);
  const [puedeCompartir, setPuedeCompartir] = useState(false);
  const [origen, setOrigen] = useState("");
  // Para la hoja impresa: el QR que abre esta misma visita en el celular.
  const [qr, setQr] = useState<{ url: string; svg: string } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [teselas, setTeselas] = useState<Teselas>("osm");
  // Al volver a una visita armada hace rato: cuándo se armó (null si no se sabe) para preguntar si sigue con esa.
  const [retomada, setRetomada] = useState<number | null | undefined>(undefined);
  // «Empezar de nuevo»: la visita borrada, por si fue sin querer (se recupera mientras siga en la página).
  const [borrada, setBorrada] = useState<{ plan: Plan; respuestas: Respuestas; opinion: Opinion | null } | null>(null);
  useEffect(() => {
    setPuedeCompartir(typeof navigator.share === "function");
    setOrigen(window.location.origin);
  }, []);
  useEffect(() => {
    if (estado !== "cargando") return;
    setPasoCarga(0);
    const reloj = setInterval(() => setPasoCarga((n) => Math.min(n + 1, t.armandoPasos.length - 1)), 4500);
    return () => clearInterval(reloj);
  }, [estado, t.armandoPasos.length]);

  // Si ya había armado una visita en este navegador, se la mostramos.
  // Si le compartieron una visita, se ve esa (lo que cambie queda en este navegador, como la propia).
  useEffect(() => {
    if (compartida) {
      const llegada = compartida.dias[0].fecha < hoy ? hoy : compartida.dias[0].fecha;
      const dias = compartida.dias.filter((d) => d.fecha >= llegada).length || 1;
      setPlan(compartida);
      setR((x) => ({ ...x, primeraVez: x.primeraVez ?? true, llegada, dias }));
      setEsCompartida(true);
      setEstado("plan");
      return;
    }
    if (pidioCompartida) setVencida(true);
    try {
      const guardado = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as { plan: Plan; respuestas: Respuestas; opinion?: Opinion; guardada?: number } | null;
      if (guardado?.plan?.dias?.length) {
        // Ya pasó el viaje o hace más de una semana que no se toca: se borra. Si es de hace rato, se pregunta.
        const que = queHacerConLaGuardada(guardado.plan.dias.at(-1)!.fecha, guardado.guardada, hoy, Date.now());
        if (que === "borrar") {
          localStorage.removeItem(GUARDADO);
        } else {
          setPlan(guardado.plan);
          setR({ ...guardado.respuestas, llegada: guardado.respuestas.llegada < hoy ? hoy : guardado.respuestas.llegada });
          setOpinion(guardado.opinion ?? null);
          if (que === "preguntar") setRetomada(guardado.guardada ?? null);
          setEstado("plan");
        }
      }
    } catch { /* sin almacenamiento: no pasa nada */ }
  }, [hoy, compartida, pidioCompartida]);

  // Migue juntó las respuestas en el chat: se arma la visita con ellas (reemplaza la que hubiera; si falla, quedan
  // cargadas en el formulario). Al llegar a la página o, si ya estaba abierta, cuando el chat avisa.
  const pedirConMigue = useRef<(x: Respuestas) => void>(() => {});
  pedirConMigue.current = (x) => {
    setR(x);
    setPaso(0);
    setEsCompartida(false);
    void pedirVisita(x);
  };
  const idsTemas = temas.map((k) => k.id).join(",");
  useEffect(() => {
    const opciones = { temas: idsTemas.split(","), companias: COMPANIAS, ritmos: RITMOS, hoy };
    const tomar = () => {
      const x = tomarRespuestasDeMigue(opciones);
      if (x) pedirConMigue.current(x as Respuestas);
    };
    tomar();
    window.addEventListener(EVENTO_DE_MIGUE, tomar);
    return () => window.removeEventListener(EVENTO_DE_MIGUE, tomar);
  }, [idsTemas, hoy]);

  useEffect(() => {
    if (estado === "plan") titulo.current?.focus();
  }, [estado]);

  const recorridos = useMemo<RecorridoDia[]>(() => (plan?.dias ?? []).map((d) => {
    const paradas = paradasDelDia(d.actividades, plan?.base);
    const clave = paradas.length > 1 ? textoDePuntos(paradas) : "";
    return { paradas, clave, aPie: clave ? caminos[clave] : undefined };
  }), [plan, caminos]);

  // Los caminos a pie se piden apenas se ve la visita: con ellos la lista dice cuánto se camina entre actividades.
  useEffect(() => {
    if (estado !== "plan") return;
    for (const { clave } of recorridos) {
      if (!clave || pedidos.current.has(clave)) continue;
      pedidos.current.add(clave);
      fetch(`/api/planifica/recorrido?p=${encodeURIComponent(clave)}`)
        .then((x) => (x.ok ? (x.json() as Promise<RecorridoAPie>) : null))
        .catch(() => null)
        .then((aPie) => setCaminos((y) => ({ ...y, [clave]: aPie?.trazado ? aPie : null })));
    }
  }, [estado, recorridos]);

  // Al cambiar de paso, el foco va a la pregunta nueva (salvo al cargar la página).
  useEffect(() => {
    if (movio.current) pregunta.current?.focus();
  }, [paso]);

  const cambiar = (parcial: Partial<Respuestas>) => setR((x) => ({ ...x, ...parcial }));
  const irA = (n: number) => { movio.current = true; setPaso(Math.max(0, Math.min(PASOS.length - 1, n))); };
  const elegir = (parcial: Partial<Respuestas>) => { cambiar(parcial); irA(paso + 1); };
  const alternarInteres = (tema: string) =>
    cambiar({ intereses: r.intereses.includes(tema) ? r.intereses.filter((x) => x !== tema) : [...r.intereses, tema] });

  const guardar = (nuevo: Plan, respuestas = r, opino = opinion) => {
    setPlan(nuevo);
    setEnlace("");
    setQr(null);
    try { localStorage.setItem(GUARDADO, JSON.stringify({ plan: nuevo, respuestas, opinion: opino ?? undefined, guardada: Date.now() })); } catch { /* sin almacenamiento */ }
  };

  /** Un cambio que la persona puede deshacer: quitar, sumar u otra opción. */
  const editar = (nuevo: Plan, aviso: string) => {
    if (plan) setAnterior(plan);
    guardar(nuevo);
    setAnuncio(aviso);
    setUltimoCambio(aviso);
  };
  function deshacer() {
    if (!anterior) return;
    guardar(anterior);
    setAnterior(null);
    setAnuncio(t.deshecho);
  }

  function quitar(i: number, j: number) {
    if (!plan) return;
    const quitada = plan.dias[i].actividades[j];
    const dias = plan.dias.map((d, k) => (k !== i ? d : { ...d, actividades: d.actividades.filter((_, m) => m !== j) }));
    editar({ ...plan, dias }, formatear(t.quitada, { titulo: quitada.titulo }));
  }

  /** «Sumar algo» en un momento libre del día: lo mismo que «Otra opción», pero agrega en vez de reemplazar. */
  async function sumar(i: number, momento: Momento) {
    if (!plan || cambiando) return;
    const dia = plan.dias[i];
    setCambiando(`${i}-sumar-${momento}`);
    setAnuncio("");
    const enPlan = plan.dias.flatMap((d) => d.actividades.flatMap((a) => (a.url ? [a.url] : [])));
    try {
      const respuesta = await fetch("/api/planifica/alternativa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...r, idioma, fecha: dia.fecha, momento, excluir: [...new Set([...enPlan, ...descartadas])], cerca: vecinosDe(dia, ORDEN_MOMENTOS.indexOf(momento)) }),
      });
      const datos = (await respuesta.json()) as { actividad?: ActividadPlan | null };
      if (!respuesta.ok || !datos.actividad) { setAnuncio(t.sinSumar); return; }
      const nueva = datos.actividad;
      // Va después de lo que ya hay en ese momento o antes.
      const orden = (a: ActividadPlan) => ORDEN_MOMENTOS.indexOf(a.momento);
      const k = dia.actividades.filter((a) => orden(a) <= orden(nueva)).length;
      const actividades = [...dia.actividades.slice(0, k), nueva, ...dia.actividades.slice(k)];
      editar({ ...plan, dias: plan.dias.map((d, m) => (m !== i ? d : { ...d, actividades })) }, formatear(t.sumada, { titulo: nueva.titulo }));
    } catch {
      setAnuncio(t.errores.red);
    } finally {
      setCambiando(null);
    }
  }

  /** Dónde se está cerca de un momento del día (para que lo que se suma no quede lejos), si hay algo con ubicación. */
  const vecinosDe = (d: DiaPlan, orden: number): Punto[] => {
    const antes = d.actividades.filter((a) => ORDEN_MOMENTOS.indexOf(a.momento) <= orden).reverse().find((a) => a.coordenadas)?.coordenadas;
    const despues = d.actividades.find((a) => ORDEN_MOMENTOS.indexOf(a.momento) > orden && a.coordenadas)?.coordenadas;
    return [antes, despues].filter((p): p is Punto => !!p).map((p) => ({ lat: p.lat, lng: p.lng }));
  };

  /** La visita al calendario: un .ics que arma el navegador (no pasa por el servidor). */
  function descargarCalendario() {
    if (!plan) return;
    const ics = calendarioDeLaVisita(plan, { enSitio: (url) => enSitio(url, idioma, window.location.origin), horaAprox: t.horaAprox });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${t.calendarioArchivo}.ics`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function opinar(util: boolean) {
    if (!plan || opinion) return;
    const valor: Opinion = util ? "si" : "no";
    setOpinion(valor);
    guardar(plan, r, valor);
    fetch("/api/planifica/opinion", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ util, conIA: plan.conIA, idioma }),
    }).catch(() => { /* si no llega, no molesta */ });
  }

  /** Guarda la visita en el servidor y devuelve su enlace (la misma visita, el mismo enlace), o null si no se pudo. */
  async function crearEnlace(visita: Plan): Promise<string | null> {
    try {
      const respuesta = await fetch("/api/planifica/compartir", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: visita }),
      });
      const datos = (await respuesta.json()) as { id?: string };
      return respuesta.ok && datos.id ? `${window.location.origin}${localizarRuta(`/planifica?visita=${datos.id}`, idioma)}` : null;
    } catch {
      return null;
    }
  }

  /** El enlace a la visita completa, para copiarlo. */
  async function copiarEnlace() {
    if (!plan || creandoEnlace) return;
    setCreandoEnlace(true);
    setAnuncio("");
    try {
      const url = await crearEnlace(plan);
      if (!url) { setAnuncio(t.enlace.error); return; }
      setEnlace(url);
      try { await navigator.clipboard.writeText(url); setAnuncio(t.enlace.copiado); } catch { setAnuncio(t.enlace.etiqueta); }
    } catch {
      setAnuncio(t.enlace.error);
    } finally {
      setCreandoEnlace(false);
    }
  }

  /**
   * «Guardar en PDF o imprimir»: antes de abrir el diálogo, el QR con el enlace de la visita para la hoja impresa.
   * Si el enlace no se puede crear, la hoja sale igual (con la dirección del planificador en lugar del código).
   */
  async function imprimir() {
    if (!plan || preparando) return;
    let codigo = qr;
    if (!codigo) {
      setPreparando(true);
      const url = enlace || (await crearEnlace(plan));
      if (url) {
        try {
          const { toString } = await import("qrcode");
          codigo = { url, svg: await toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0A2E6Eff", light: "#ffffff00" } }) };
        } catch { /* sin código: la hoja lleva la dirección */ }
      }
      flushSync(() => setQr(codigo));
    }
    // Las calles del mapa: si OpenStreetMap no carga en esta red, las de CARTO (como en los mapas del sitio).
    setPreparando(true);
    const cargadas = await precargarHoja();
    if (teselas === "osm" && cargadas.teselas === 0 && cargadas.fallidas > 0) {
      flushSync(() => setTeselas("carto"));
      await precargarHoja();
    }
    setPreparando(false);
    window.print();
  }

  /** «Empezar de nuevo»: borra la visita de este navegador y vuelve a la primera pregunta (se puede recuperar). */
  function empezarDeNuevo() {
    if (plan && !esCompartida) setBorrada({ plan, respuestas: r, opinion });
    try { localStorage.removeItem(GUARDADO); } catch { /* sin almacenamiento */ }
    dejarLaCompartida();
    setPlan(null);
    setAnterior(null);
    setOpinion(null);
    setEnlace("");
    setQr(null);
    setDescartadas([]);
    setMapas(new Set());
    setRetomada(undefined);
    setOtraFecha(false);
    setR({ primeraVez: null, dias: 2, llegada: hoy, compania: "pareja", ritmo: "normal", intereses: [], gustos: "", movilidadReducida: false });
    setPaso(0);
    setEstado("formulario");
    requestAnimationFrame(() => pregunta.current?.focus());
  }

  function recuperar() {
    if (!borrada) return;
    setR(borrada.respuestas);
    setOpinion(borrada.opinion);
    guardar(borrada.plan, borrada.respuestas, borrada.opinion);
    setBorrada(null);
    setEstado("plan");
  }

  /** «Seguir con esta»: la visita vuelve a contar como reciente (y no se borra por una semana más). */
  function seguirConEsta() {
    if (plan) guardar(plan);
    setRetomada(undefined);
  }

  /** Arma una visita propia: si venía de un enlace compartido, el enlace se saca de la dirección. */
  const dejarLaCompartida = () => {
    if (!esCompartida && !vencida) return;
    setEsCompartida(false);
    setVencida(false);
    window.history.replaceState(null, "", window.location.pathname);
  };

  /** «Otra opción» para una actividad: se pide al servidor (sin IA, al instante) y se reemplaza en el plan. */
  async function cambiarActividad(i: number, j: number, cerca?: Punto[]) {
    if (!plan || cambiando) return;
    const dia = plan.dias[i];
    const actual = dia.actividades[j];
    const clave = `${i}-${j}${cerca ? "-cerca" : ""}`;
    setCambiando(clave);
    setAnuncio("");
    const enPlan = plan.dias.flatMap((d) => d.actividades.flatMap((a) => (a.url ? [a.url] : [])));
    try {
      const respuesta = await fetch("/api/planifica/alternativa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...r, idioma, fecha: dia.fecha, momento: actual.momento, excluir: [...new Set([...enPlan, ...descartadas])], cerca }),
      });
      const datos = (await respuesta.json()) as { actividad?: ActividadPlan | null };
      if (!respuesta.ok || !datos.actividad) { setAnuncio(cerca ? t.sinCerca : t.sinOtra); return; }
      const nueva = datos.actividad;
      if (actual.url) setDescartadas((x) => [...x, actual.url!]);
      const dias = plan.dias.map((d, k) => (k !== i ? d : { ...d, actividades: d.actividades.map((a, m) => (m === j ? nueva : a)) }));
      editar({ ...plan, dias }, formatear(t.cambiada, { antes: actual.titulo, ahora: nueva.titulo }));
    } catch {
      setAnuncio(t.errores.red);
    } finally {
      setCambiando(null);
    }
  }

  /** El alojamiento como punto de partida de cada día (queda guardado con la visita). */
  function elegirBase(idAlojamiento: string) {
    if (!plan) return;
    const a = alojamientos.find((x) => x.id === idAlojamiento);
    const base: Base | undefined = a ? { id: a.id, nombre: a.nombre, lat: a.lat, lng: a.lng } : undefined;
    guardar({ ...plan, base });
    setAnuncio(base ? formatear(t.base.elegido, { nombre: base.nombre }) : t.base.quitado);
  }

  async function compartir(texto: string) {
    try { await navigator.share({ title: t.compartidoTitulo, text: texto }); } catch { /* la persona lo canceló */ }
  }

  async function armar(e: React.FormEvent) {
    e.preventDefault();
    await pedirVisita(r);
  }

  /** Arma la visita con estas respuestas (las del formulario o las que juntó Migue en el chat). */
  async function pedirVisita(respuestas: Respuestas) {
    setError("");
    setEstado("cargando");
    try {
      const respuesta = await fetch("/api/planifica/itinerario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...respuestas, idioma }),
      });
      const datos = (await respuesta.json()) as { plan?: Plan; error?: keyof Textos["errores"] };
      if (!respuesta.ok || !datos.plan) {
        setError(t.errores[datos.error ?? "red"] ?? t.errores.red);
        setEstado("formulario");
        return;
      }
      setDescartadas([]);
      setMapas(new Set());
      setAnterior(null);
      setOpinion(null);
      setRetomada(undefined);
      setBorrada(null);
      dejarLaCompartida();
      guardar(datos.plan, respuestas, null);
      setEstado("plan");
    } catch {
      setError(t.errores.red);
      setEstado("formulario");
    }
  }

  /** Cuándo armó la visita: «miércoles 9 de diciembre» (en la hora de Tucumán). */
  const fechaArmada = (ms: number) =>
    new Intl.DateTimeFormat(LOCALE[idioma].intl, { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Tucuman" })
      .format(new Date(ms)).replace(ESPACIOS, " ");

  const fechaLarga = (dia: string) =>
    new Intl.DateTimeFormat(LOCALE[idioma].intl, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
      .format(new Date(`${dia}T12:00:00Z`)).replace(ESPACIOS, " ");

  if (estado === "plan" && plan) {
    const texto = origen ? textoParaCompartir(plan, t, idioma, origen, fechaLarga) : "";
    const intl = LOCALE[idioma].intl;
    const resumenDelDia = (rd: RecorridoDia) => {
      if (!rd.aPie) return null;
      const paradas = rd.paradas.filter((p) => !p.base).length;
      const metros = rd.aPie.tramos.reduce((x, y) => x + y.metros, 0);
      const minutos = rd.aPie.tramos.reduce((x, y) => x + y.minutos, 0);
      return <span className="planificador__resumen-recorrido">{formatear(paradas === 1 ? t.resumenDiaUna : t.resumenDia, { paradas, dist: distanciaTexto(metros, intl), tiempo: duracionTexto(minutos) })}</span>;
    };
    const tramoHasta = (rd: RecorridoDia, parada: Parada) => {
      const k = rd.paradas.indexOf(parada);
      const tramo = k > 0 ? rd.aPie?.tramos[k - 1] : undefined;
      if (!tramo) return null;
      const anterior = rd.paradas[k - 1];
      const desde = anterior.base ? t.base.tuAlojamiento : anterior.titulos.at(-1)!;
      const lejos = tramo.metros > LEJOS_METROS;
      return (
        <p className={`planificador__tramo${lejos ? " planificador__tramo--lejos" : ""}`}>
          <Icono nombre={lejos ? "bus-linea" : "caminata"} tamano={14} />
          {formatear(lejos ? t.tramoLejos : t.tramoAPie, { tiempo: duracionTexto(tramo.minutos), dist: distanciaTexto(tramo.metros, intl), titulo: desde })}
        </p>
      );
    };
    /** Al final del día, la vuelta al alojamiento (si lo eligió y el camino llegó). */
    const vuelta = (rd: RecorridoDia) => {
      const tramo = rd.paradas.at(-1)?.base ? rd.aPie?.tramos.at(-1) : undefined;
      if (!tramo) return null;
      const lejos = tramo.metros > LEJOS_METROS;
      return (
        <p className={`planificador__tramo planificador__tramo--vuelta${lejos ? " planificador__tramo--lejos" : ""}`}>
          <Icono nombre={lejos ? "bus-linea" : "cama"} tamano={14} />
          {formatear(lejos ? t.base.vueltaLejos : t.base.vuelta, { tiempo: duracionTexto(tramo.minutos), dist: distanciaTexto(tramo.metros, intl) })}
        </p>
      );
    };
    /** Para «Algo más cerca»: dónde se está antes y después de esa actividad (otra actividad o el alojamiento). */
    const vecinos = (d: DiaPlan, j: number): Punto[] => {
      const antes = d.actividades.slice(0, j).reverse().find((a) => a.coordenadas)?.coordenadas ?? plan.base;
      const despues = d.actividades.slice(j + 1).find((a) => a.coordenadas)?.coordenadas ?? plan.base;
      return [antes, despues].filter((p): p is Punto => !!p).map((p) => ({ lat: p.lat, lng: p.lng }));
    };
    // Como en el mapa: la primera parada en verde y la última en azul oscuro (el alojamiento no cuenta).
    const marcaDe = (p: Parada, total: number) => (total < 2 ? "" : p.numero === 1 ? " planificador__numero--inicio" : p.numero === total ? " planificador__numero--fin" : "");
    /** Los momentos del día que no tienen nada (para «Sumar algo»). */
    const libres = (d: DiaPlan) => ORDEN_MOMENTOS.filter((m) => !d.actividades.some((a) => a.momento === m));
    const alternarMapa = (fecha: string) => setMapas((x) => { const y = new Set(x); if (y.has(fecha)) y.delete(fecha); else y.add(fecha); return y; });
    return (
      <section className="planificador planificador--plan" aria-labelledby={`${id}-plan`}>
        <div className="planificador__cabecera">
          <div>
            <p className="kicker">{t.tuVisita}</p>
            <h2 id={`${id}-plan`} ref={titulo} tabIndex={-1}>{plan.titulo}</h2>
            {plan.resumen && <p>{plan.resumen}</p>}
          </div>
          <div className="planificador__acciones">
            <button type="button" className="boton boton--claro" onClick={() => { setEstado("formulario"); setPaso(PASOS.length - 1); }}>
              <Icono nombre="lapiz" tamano={18} /> {t.otraVez}
            </button>
            <button type="button" className="boton boton--claro" onClick={empezarDeNuevo}>
              <Icono nombre="basura" tamano={18} /> {t.guardado.nueva}
            </button>
            {texto && (
              <a className="boton boton--claro" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer">
                <Icono nombre="chat" tamano={18} /> {t.whatsapp}
              </a>
            )}
            {texto && puedeCompartir && (
              <button type="button" className="boton boton--claro" onClick={() => compartir(texto)}>
                <Icono nombre="compartir" tamano={18} /> {t.compartir}
              </button>
            )}
            <button type="button" className="boton boton--claro" onClick={copiarEnlace} disabled={creandoEnlace} aria-describedby={enlace ? `${id}-enlace` : undefined}>
              <Icono nombre="copiar" tamano={18} /> {creandoEnlace ? t.enlace.creando : t.enlace.boton}
            </button>
            <button type="button" className="boton boton--claro" onClick={descargarCalendario} aria-describedby={`${id}-calendario`}>
              <Icono nombre="calendario" tamano={18} /> {t.calendario}
            </button>
            <span id={`${id}-calendario`} hidden>{t.calendarioAyuda}</span>
            <button type="button" className="boton boton--claro" onClick={imprimir} disabled={preparando}>
              <Icono nombre="descarga" tamano={18} /> {preparando ? t.hoja.preparando : t.imprimir}
            </button>
          </div>
        </div>
        {enlace && (
          <p className="planificador__enlace">
            <label htmlFor={`${id}-enlace`}>{t.enlace.etiqueta}</label>
            <input id={`${id}-enlace`} type="url" readOnly value={enlace} onFocus={(e) => e.currentTarget.select()} />
          </p>
        )}
        {vencida && <p className="planificador__aviso planificador__aviso--sin-ia" role="status"><Icono nombre="info" tamano={18} /> {t.enlace.vencida}</p>}
        {esCompartida && (
          <p className="planificador__aviso planificador__aviso--compartida">
            <Icono nombre="compartir" tamano={18} /> {t.enlace.compartida}
            <button type="button" className="planificador__cambiar" onClick={() => { dejarLaCompartida(); setEstado("formulario"); setPaso(0); }}>
              <Icono nombre="chispas" tamano={14} /> {t.enlace.armarMia}
            </button>
          </p>
        )}
        {retomada !== undefined && (
          <div className="planificador__aviso planificador__aviso--retomada" role="status">
            <Icono nombre="calendario" tamano={18} />
            <span>{retomada ? formatear(t.guardado.armadaEl, { fecha: fechaArmada(retomada) }) : t.guardado.armadaAntes} {t.guardado.pregunta}</span>
            <span className="planificador__aviso-botones">
              <button type="button" className="planificador__cambiar" onClick={seguirConEsta}><Icono nombre="check" tamano={14} /> {t.guardado.seguir}</button>
              <button type="button" className="planificador__cambiar" onClick={empezarDeNuevo}><Icono nombre="basura" tamano={14} /> {t.guardado.nueva}</button>
            </span>
          </div>
        )}
        <p className={`planificador__aviso${plan.conIA ? "" : " planificador__aviso--sin-ia"}`}>
          <Icono nombre={plan.conIA ? "chispas" : "info"} tamano={18} /> {plan.conIA ? t.conIA : t.sinIA}
        </p>

        {alojamientos.length > 0 && (
          <div className="planificador__base">
            <label htmlFor={`${id}-base`}><Icono nombre="cama" tamano={18} /> {t.base.etiqueta}</label>
            <select id={`${id}-base`} value={plan.base?.id ?? ""} onChange={(e) => elegirBase(e.target.value)} aria-describedby={`${id}-base-ayuda`}>
              <option value="">{t.base.ninguno}</option>
              {plan.alojamientos?.length ? (
                <optgroup label={t.base.cerca}>
                  {plan.alojamientos.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                </optgroup>
              ) : null}
              <optgroup label={t.base.todos}>
                {alojamientos.filter((a) => !plan.alojamientos?.some((x) => x.id === a.id)).map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre} · {t.alojarse.tipos[a.tipo]}{a.estrellas > 0 ? ` ${"★".repeat(a.estrellas)}` : ""}</option>
                ))}
              </optgroup>
            </select>
            <p id={`${id}-base-ayuda`}>{t.base.ayuda}</p>
          </div>
        )}

        <ol className="planificador__dias">
          {plan.dias.map((d, i) => (
            <li key={d.fecha} className="planificador__dia">
              <h3>
                <span>{formatear(t.dia, { n: i + 1 })}</span> {fechaLarga(d.fecha)}
                {d.titulo && <small>{d.titulo}</small>}
              </h3>
              {d.clima && (
                <p className="planificador__clima" title={t.pronosticoDe}>
                  <Icono nombre={d.clima.icono} tamano={18} />
                  {formatear(t.climaDia, { cielo: cielo[d.clima.estado], min: d.clima.min, max: d.clima.max, lluvia: d.clima.lluvia })}
                </p>
              )}
              {alertaDelDia(d.clima) && (
                <p className={`planificador__alerta-clima planificador__alerta-clima--${alertaDelDia(d.clima)}`}>
                  {alertaDelDia(d.clima) === "lluvia" ? t.avisoLluvia : formatear(t.avisoCalor, { max: d.clima!.max })}
                </p>
              )}
              <div className="planificador__recorrido">
                <button type="button" className="planificador__ver-mapa" aria-expanded={mapas.has(d.fecha)} onClick={() => alternarMapa(d.fecha)}>
                  <Icono nombre="mapa" tamano={16} /> {mapas.has(d.fecha) ? t.ocultarMapa : t.verMapa}
                </button>
                {resumenDelDia(recorridos[i])}
              </div>
              {mapas.has(d.fecha) && <DiaEnMapa dia={d} n={i + 1} t={t} recorrido={recorridos[i]} />}
              {d.actividades.length ? (
                <ol className="planificador__actividades">
                  {d.actividades.map((a, j) => {
                    const parada = recorridos[i].paradas.find((p) => p.actividades.includes(j));
                    return (
                    <li key={j} className="planificador__actividad">
                      {parada && parada.actividades[0] === j && tramoHasta(recorridos[i], parada)}
                      <span className="planificador__momento">
                        {t.momentos[a.momento]}{a.hora && <strong>{a.hora} h</strong>}
                      </span>
                      <div className="planificador__tarjeta">
                        {a.tipo && (
                          <span className="planificador__tipo"><Icono nombre={ICONO_TIPO[a.tipo] ?? "estrella"} tamano={14} /> {t.tipos[a.tipo]}</span>
                        )}
                        {a.aireLibre && alertaDelDia(d.clima) && <span className="planificador__aire-libre">{t.aireLibre}</span>}
                        <strong className="planificador__titulo">
                          {parada && <span className={`planificador__numero${marcaDe(parada, recorridos[i].paradas.filter((p) => !p.base).length)}`} title={formatear(t.parada, { n: parada.numero })}>
                            <span aria-hidden="true">{parada.numero}</span><span className="visualmente-oculto">{formatear(t.parada, { n: parada.numero })}: </span>
                          </span>}
                          {a.url ? <Link href={a.url}>{a.titulo}</Link> : a.titulo}
                        </strong>
                        {a.detalle && <p>{a.detalle}</p>}
                        {a.fueraDeHorario && (
                          <p className="planificador__fuera-horario"><Icono nombre="reloj" tamano={14} /> {formatear(t.fueraDeHorario, { horario: a.fueraDeHorario })}</p>
                        )}
                        <div className="planificador__acciones-actividad">
                          {a.tipo === "bus" && a.url && (
                            <Link className="planificador__reservar" href={a.url}><Icono nombre="ticket" tamano={16} /> {t.reservarBus}</Link>
                          )}
                          {a.tipo !== "bus" && a.tipo !== "escapada" && (
                            <button type="button" className="planificador__cambiar" onClick={() => cambiarActividad(i, j)}
                              disabled={cambiando !== null} aria-label={formatear(t.cambiarDe, { titulo: a.titulo })}>
                              <Icono nombre="refrescar" tamano={14} /> {cambiando === `${i}-${j}` ? t.cambiando : t.cambiar}
                            </button>
                          )}
                          {a.tipo !== "bus" && a.tipo !== "escapada" && vecinos(d, j).length > 0 && (
                            <button type="button" className="planificador__cambiar" onClick={() => cambiarActividad(i, j, vecinos(d, j))}
                              disabled={cambiando !== null} aria-label={formatear(t.masCercaDe, { titulo: a.titulo })}>
                              <Icono nombre="ubicacion" tamano={14} /> {cambiando === `${i}-${j}-cerca` ? t.cambiando : t.masCerca}
                            </button>
                          )}
                          <button type="button" className="planificador__cambiar planificador__quitar" onClick={() => quitar(i, j)}
                            disabled={cambiando !== null} aria-label={formatear(t.quitarDe, { titulo: a.titulo })}>
                            <Icono nombre="cerrar" tamano={14} /> {t.quitar}
                          </button>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="planificador__libre">{t.sinActividades}</p>
              )}
              {d.actividades.length < MAX_POR_DIA && d.fecha >= hoy && libres(d).length > 0 && (
                <div className="planificador__sumar">
                  <span>{t.sumarTitulo}</span>
                  {libres(d).map((m) => (
                    <button key={m} type="button" className="planificador__cambiar" onClick={() => sumar(i, m)} disabled={cambiando !== null}
                      aria-label={formatear(t.sumarDe, { momento: t.momentos[m], n: i + 1 })}>
                      <Icono nombre="mas" tamano={14} /> {cambiando === `${i}-sumar-${m}` ? t.cambiando : t.momentos[m]}
                    </button>
                  ))}
                </div>
              )}
              {vuelta(recorridos[i])}
            </li>
          ))}
        </ol>

        <p className="visualmente-oculto" aria-live="polite">{anuncio}</p>
        {anuncio && [t.sinOtra, t.sinCerca, t.sinSumar, t.enlace.error].includes(anuncio) && <p className="planificador__libre" aria-hidden="true">{anuncio}</p>}
        {anterior && (
          <div className="planificador__deshacer">
            <span aria-hidden="true">{ultimoCambio}</span>
            <button type="button" onClick={deshacer}><Icono nombre="flecha-izq" tamano={16} /> {t.deshacer}</button>
          </div>
        )}

        <div className="planificador__opinion" role="group" aria-labelledby={`${id}-opinion`}>
          {opinion ? (
            <p role="status"><Icono nombre="check" tamano={18} /> {t.opinion.gracias}</p>
          ) : (
            <>
              <p id={`${id}-opinion`}>{t.opinion.pregunta}</p>
              <button type="button" className="planificador__opcion" onClick={() => opinar(true)}>{t.opinion.si}</button>
              <button type="button" className="planificador__opcion" onClick={() => opinar(false)}>{t.opinion.no}</button>
            </>
          )}
        </div>

        {plan.consejos.length > 0 && (
          <div className="planificador__consejos">
            <h3>{t.consejos}</h3>
            <ul>{plan.consejos.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}

        {plan.alojamientos && plan.alojamientos.length > 0 && (
          <div className="planificador__alojarse">
            <h3><Icono nombre="cama" tamano={20} /> {t.alojarse.titulo}</h3>
            <p>{t.alojarse.bajada}</p>
            <ul>
              {plan.alojamientos.map((a) => (
                <li key={a.id}>
                  <strong>{a.nombre}</strong>
                  <span>
                    {t.alojarse.tipos[a.tipo]}{a.estrellas > 0 && ` · ${formatear(t.alojarse.estrellas, { n: a.estrellas })}`}
                    {" · "}
                    {a.metros < 1000 ? formatear(t.alojarse.metros, { m: a.metros }) : formatear(t.alojarse.km, { km: (a.metros / 1000).toLocaleString(LOCALE[idioma].intl, { maximumFractionDigits: 1 }) })}
                  </span>
                  {a.direccion && <span>{a.direccion}</span>}
                  {alojamientos.some((x) => x.id === a.id) && (
                    plan.base?.id === a.id
                      ? <span className="planificador__base-elegida"><Icono nombre="cama" tamano={14} /> {formatear(t.base.elegido, { nombre: a.nombre })}</span>
                      : <button type="button" className="planificador__cambiar" onClick={() => elegirBase(a.id)}><Icono nombre="cama" tamano={14} /> {t.base.desdeAca}</button>
                  )}
                </li>
              ))}
            </ul>
            <Link className="enlace-flecha" href="/alojamientos">{t.alojarse.verTodos}</Link>
          </div>
        )}
        {origen && createPortal(
          <HojaDeViaje plan={plan} t={t} cielo={cielo} idioma={idioma} recorridos={recorridos} qr={qr} teselas={teselas}
            enSitio={(url) => enSitio(url, idioma, origen)} fechaLarga={fechaLarga} />,
          document.body,
        )}
      </section>
    );
  }

  const actual: Paso = PASOS[paso];
  const opcion = (clave: string, texto: string, elegida: boolean, alElegir: () => void) => (
    <button key={clave} type="button" className="planificador__opcion" aria-pressed={elegida} onClick={alElegir}>{texto}</button>
  );
  const preguntas: Record<Paso, string> = {
    primera: t.primeraVez, dias: t.dias, llegada: t.llegada, compania: t.compania, ritmo: t.ritmo, intereses: t.intereses, gustos: t.gustos,
  };

  return (
    <section className="planificador planificador--pasos" aria-labelledby={`${id}-titulo`}>
      <div className="planificador__intro">
        <p className="kicker">{t.kicker}</p>
        <h2 id={`${id}-titulo`}>{t.titulo}</h2>
        <p>{t.bajada}</p>
        {vencida && <p className="planificador__aviso planificador__aviso--sin-ia" role="status"><Icono nombre="info" tamano={18} /> {t.enlace.vencida}</p>}
        {borrada && (
          <p className="planificador__aviso planificador__aviso--retomada">
            <Icono nombre="check" tamano={18} /> <span>{t.guardado.borrada}</span>
            <button type="button" className="planificador__cambiar" onClick={recuperar}><Icono nombre="flecha-izq" tamano={14} /> {t.guardado.recuperar}</button>
          </p>
        )}
      </div>

      <form className="planificador__paso" onSubmit={armar} aria-busy={estado === "cargando"}>
        <div className="planificador__progreso">
          {paso > 0 ? (
            <button type="button" className="planificador__atras" onClick={() => irA(paso - 1)}>
              <Icono nombre="flecha-izq" tamano={16} /> {t.atras}
            </button>
          ) : <span><Icono nombre="chispas" tamano={16} /> {t.kicker}</span>}
          <span aria-live="polite">{formatear(t.pasoDe, { n: paso + 1, total: PASOS.length })}</span>
        </div>
        <div className="planificador__barra" aria-hidden="true"><span style={{ width: `${((paso + 1) / PASOS.length) * 100}%` }} /></div>

        <h3 className="planificador__pregunta" ref={pregunta} tabIndex={-1} id={`${id}-pregunta`}>{preguntas[actual]}</h3>

        <div className="planificador__opciones" role="group" aria-labelledby={`${id}-pregunta`}>
          {actual === "primera" && [
            opcion("si", t.si, r.primeraVez === true, () => elegir({ primeraVez: true })),
            opcion("no", t.no, r.primeraVez === false, () => elegir({ primeraVez: false })),
          ]}
          {actual === "dias" && t.opcionesDias.map((texto, i) => opcion(String(i), texto, r.dias === i + 1, () => elegir({ dias: i + 1 })))}
          {actual === "llegada" && (
            <>
              {opcion("hoy", t.hoy, !otraFecha && r.llegada === hoy, () => { setOtraFecha(false); elegir({ llegada: hoy }); })}
              {opcion("manana", t.manana, !otraFecha && r.llegada === manana, () => { setOtraFecha(false); elegir({ llegada: manana }); })}
              {opcion("otra", t.otraFecha, otraFecha || (r.llegada !== hoy && r.llegada !== manana), () => setOtraFecha(true))}
              {(otraFecha || (r.llegada !== hoy && r.llegada !== manana)) && (
                <div className="planificador__fecha">
                  <label htmlFor={`${id}-fecha`} className="visualmente-oculto">{t.llegada}</label>
                  <input id={`${id}-fecha`} type="date" min={hoy} value={r.llegada} onChange={(e) => cambiar({ llegada: e.target.value || hoy })} />
                  <button type="button" className="boton boton--primario" onClick={() => irA(paso + 1)}>{t.seguir}</button>
                </div>
              )}
            </>
          )}
          {actual === "compania" && COMPANIAS.map((c) => opcion(c, t.companias[c], r.compania === c, () => elegir({ compania: c })))}
          {actual === "ritmo" && RITMOS.map((v) => opcion(v, t.ritmos[v], r.ritmo === v, () => elegir({ ritmo: v })))}
          {actual === "intereses" && (
            <>
              {[...temas, { id: "agenda", titulo: t.interesesExtra.agenda }, { id: "bus", titulo: t.interesesExtra.bus }]
                .map((k) => opcion(k.id, k.titulo, r.intereses.includes(k.id), () => alternarInteres(k.id)))}
              <p className="planificador__ayuda">{t.variosIntereses}</p>
              <div className="planificador__siguiente">
                <button type="button" className="boton boton--primario" onClick={() => irA(paso + 1)}>
                  {r.intereses.length ? t.seguir : t.saltar} <Icono nombre="flecha" tamano={16} />
                </button>
              </div>
            </>
          )}
        </div>

        {actual === "gustos" && (
          <div className="planificador__final">
            <label htmlFor={`${id}-gustos`} className="visualmente-oculto">{t.gustos}</label>
            <textarea id={`${id}-gustos`} rows={3} maxLength={500} value={r.gustos} placeholder={t.gustosEjemplo}
              aria-describedby={`${id}-gustos-ayuda`} onChange={(e) => cambiar({ gustos: e.target.value })} />
            <small id={`${id}-gustos-ayuda`} className="planificador__ayuda">{t.gustosAyuda} <span aria-hidden="true">({r.gustos.length}/500)</span></small>
            <label className="filtros__check">
              <input type="checkbox" checked={r.movilidadReducida} onChange={(e) => cambiar({ movilidadReducida: e.target.checked })} />
              {t.movilidad}
            </label>
            {error && <p className="planificador__error" role="alert">{error}</p>}
            <button type="submit" className="boton boton--primario" disabled={estado === "cargando"}>
              <Icono nombre="chispas" tamano={18} /> {estado === "cargando" ? t.armando : t.armar}
            </button>
            <p aria-live="polite" className="visualmente-oculto">{estado === "cargando" ? t.armandoDetalle : ""}</p>
            {estado === "cargando" && (
              <div className="planificador__cargando" aria-hidden="true">
                <span className="planificador__cargando-barra"><span /></span>
                <span key={pasoCarga} className="planificador__cargando-texto">{t.armandoPasos[pasoCarga]}</span>
              </div>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
