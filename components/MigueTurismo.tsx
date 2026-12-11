"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { EVENTO_ABRIR_MIGUE, MIGUE_URL } from "./AbrirMigue";
import { useIdioma, useTextos, Vinculo } from "./i18n/Idioma";
import { TarjetaReservaBus, type AccionReservaBus, type ResultadoReserva } from "./TarjetaReservaBus";
import { dejarRespuestasParaElPlanificador } from "@/lib/planificador-migue";

/**
 * Migue, el asistente de la Municipalidad, en el sitio de turismo: un botón en la esquina
 * inferior derecha que abre un chat.
 *
 * Habla con el backend de Migue (POST /api/turismo/chat). Migue contesta con lo que el sitio
 * publica (lo lee de /api/migue/contenido), las fichas de la Oficina de Informes y el Bus
 * Turístico, y las preguntas frecuentes de la Dirección de Turismo. Las respuestas pueden traer
 * botones que llevan a una página del sitio; Migue ya las controla contra las que existen y las
 * manda en español ("/lugares/x"): Vinculo las lleva al idioma de la página ("/en/places/x").
 * Migue contesta en el idioma en que le escriben; además se le dice en qué idioma está el sitio.
 *
 * Es público: no hay login. La charla se identifica con un id anónimo que vive en la pestaña
 * (sessionStorage) y se pierde al cerrarla.
 *
 * La dirección del backend sale de MIGUE_URL (components/AbrirMigue): en producción es la de la
 * Municipalidad salvo que NEXT_PUBLIC_MIGUE_URL diga otra cosa.
 *
 * Acciones que puede traer una respuesta (las arma y controla Migue; acá solo se muestran):
 *   navegar       botón a una página del sitio, con filtros si los tiene (/agenda?cuando=finde)
 *   calendario    descarga el .ics de un evento (/api/agenda/<slug>/ics)
 *   reservar_bus  tarjeta para reservar el Bus Turístico ahí mismo (TarjetaReservaBus): la manda el
 *                 navegador a la API de reservas del sitio. Migue la ofrece solo cuando la Municipalidad
 *                 lo habilita de su lado; este chat no necesita cambios para eso.
 * A Migue se le manda además la página que se está viendo (sin tokens) y, en el mensaje siguiente a
 * una tarjeta, cómo terminó, solo como código ("ok", "NO_CAPACITY"…): nunca los datos de la persona.
 */

type AccionNavegar = { tipo?: "navegar"; ruta: string; etiqueta: string };
type AccionCalendario = { tipo: "calendario"; ruta: string; etiqueta: string };
/** «Planificá tu visita» con lo que juntó Migue: lleva a /planifica, que la arma (ver lib/planificador-migue.ts). */
type AccionPlanificar = { tipo: "planificar"; ruta: "/planifica"; etiqueta: string; respuestas: Record<string, unknown> };
type Accion = AccionNavegar | AccionCalendario | AccionReservaBus | AccionPlanificar;
type Mensaje = {
  rol: "usuario" | "migue";
  texto: string;
  acciones?: Accion[];
  error?: boolean;
  /** La tarjeta de reserva de este mensaje ya terminó (con este resultado): no se vuelve a mostrar. */
  tarjeta?: ResultadoReserva;
};
type Evento = { tipo: "reserva_bus"; resultado: ResultadoReserva };

/** La página que se está viendo, sin consulta y sin tokens (/reserva/<token> → /reserva). */
function paginaActual(): string {
  const ruta = window.location.pathname.slice(0, 160);
  const m = /^(\/(?:(?:en|pt)\/)?(?:reserva|booking|galeria|gallery|bicitour))(\/|$)/.exec(ruta);
  return m ? m[1] : ruta;
}

/** Solo direcciones del mismo sitio: Migue ya las controla, esto es una segunda red. */
const esRutaInterna = (ruta: unknown): ruta is string => typeof ruta === "string" && ruta.startsWith("/") && !ruta.startsWith("//");

const CLAVE_SESION = "migue-turismo-sesion";
const CLAVE_CHARLA = "migue-turismo-charla";

function nuevoId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function leer<T>(clave: string, porDefecto: T): T {
  try {
    const v = sessionStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : porDefecto;
  } catch {
    return porDefecto;
  }
}

function guardar(clave: string, valor: unknown) {
  try {
    sessionStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* sin almacenamiento la charla dura lo que la página */
  }
}

/** Convierte las direcciones web del texto en enlaces, sin inyectar HTML. */
function ConEnlaces({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/(https?:\/\/[^\s]+)/g).map((parte, i) => {
        if (!/^https?:\/\//.test(parte)) return <span key={i}>{parte}</span>;
        const url = parte.replace(/[.,;:!?)\]]+$/, "");
        return (
          <span key={i}>
            <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>
            {parte.slice(url.length)}
          </span>
        );
      })}
    </>
  );
}

export function MigueTurismo() {
  const t = useTextos().migue;
  const idioma = useIdioma();
  const [abierto, setAbierto] = useState(false);
  // La charla de esta pestaña sobrevive a una recarga. Se lee al crear el estado (no en un
  // efecto, que la pisaría con la lista vacía): el panel arranca cerrado, así que no cambia
  // lo que se ve al hidratar.
  const [mensajes, setMensajes] = useState<Mensaje[]>(() =>
    typeof window === "undefined" ? [] : leer<Mensaje[]>(CLAVE_CHARLA, []));
  const [texto, setTexto] = useState("");
  const [esperando, setEsperando] = useState(false);
  const sesion = useRef("");
  // Cómo terminó la última tarjeta: viaja con el mensaje siguiente y se borra.
  const evento = useRef<Evento | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    sesion.current = leer(CLAVE_SESION, "") || nuevoId();
    guardar(CLAVE_SESION, sesion.current);
  }, []);

  useEffect(() => {
    guardar(CLAVE_CHARLA, mensajes.filter((m) => !m.error).slice(-30));
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" });
  }, [mensajes, esperando]);

  useEffect(() => {
    if (abierto) campo.current?.focus();
  }, [abierto]);

  // Otras partes del sitio (la burbuja de la portada) abren el chat con un evento.
  useEffect(() => {
    const abrir = () => setAbierto(true);
    window.addEventListener(EVENTO_ABRIR_MIGUE, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_MIGUE, abrir);
  }, []);

  const cerrar = useCallback(() => {
    setAbierto(false);
    boton.current?.focus();
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto, cerrar]);

  const enviar = useCallback(async (consulta: string) => {
    const limpio = consulta.trim();
    if (!limpio || esperando) return;
    setTexto("");
    setMensajes((m) => [...m, { rol: "usuario", texto: limpio }]);
    setEsperando(true);
    try {
      const novedad = evento.current;
      const r = await fetch(`${MIGUE_URL}/api/turismo/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensaje: limpio, sessionId: sesion.current, idioma, pagina: paginaActual(), ...(novedad ? { evento: novedad } : {}) }),
      });
      const datos = await r.json().catch(() => ({}));
      if (!r.ok || typeof datos.respuesta !== "string") {
        throw new Error(t.error);
      }
      if (evento.current === novedad) evento.current = null;
      setMensajes((m) => [...m, { rol: "migue", texto: datos.respuesta, acciones: Array.isArray(datos.acciones) ? datos.acciones : [] }]);
    } catch (e) {
      const aviso = e instanceof TypeError ? t.sinConexion : t.error;
      setMensajes((m) => [...m, { rol: "migue", texto: aviso, error: true }]);
    } finally {
      setEsperando(false);
    }
  }, [esperando, idioma, t]);

  const reiniciar = () => {
    sesion.current = nuevoId();
    guardar(CLAVE_SESION, sesion.current);
    evento.current = null;
    setMensajes([]);
    campo.current?.focus();
  };

  // La tarjeta de reserva del mensaje `i` terminó: se cierra, el resultado se muestra en la charla y
  // Migue se entera con el próximo mensaje (solo el código).
  const terminarTarjeta = useCallback((i: number, resultado: ResultadoReserva, texto: string) => {
    evento.current = { tipo: "reserva_bus", resultado };
    setMensajes((m) => [...m.map((x, j) => (j === i ? { ...x, tarjeta: resultado } : x)), { rol: "migue", texto }]);
    campo.current?.focus();
  }, []);

  const cerrarEnCelular = () => {
    if (window.matchMedia("(max-width: 560px)").matches) setAbierto(false);
  };

  if (!MIGUE_URL) return null;

  return (
    <div className="migue">
      {abierto && (
        <section id="migue-panel" className="migue__panel" role="dialog" aria-label={t.chat}>
          <header className="migue__cabecera">
            <img className="migue__avatar" src="/migue/migue-avatar.webp" alt="" width={40} height={40} />
            <div className="migue__titulo">
              <strong>Migue</strong>
              <span>{t.subtitulo}</span>
            </div>
            {mensajes.length > 0 && (
              <button type="button" className="migue__icono" onClick={reiniciar} aria-label={t.nueva} title={t.nuevaCorto}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L8 6l4 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" /></svg>
              </button>
            )}
            <button type="button" className="migue__icono" onClick={cerrar} aria-label={t.cerrar} title={t.cerrarCorto}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z" /></svg>
            </button>
          </header>

          <div className="migue__mensajes" ref={lista} aria-live="polite">
            {mensajes.length === 0 && (
              <div className="migue__bienvenida">
                <p>{t.hola}</p>
                <p className="migue__aviso">{t.aviso}</p>
                <div className="migue__sugerencias">
                  {t.sugerencias.map((s) => (
                    <button type="button" key={s} onClick={() => enviar(s)}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            {mensajes.map((m, i) => (
              <div key={i} className={`migue__msj migue__msj--${m.rol}${m.error ? " migue__msj--error" : ""}`}>
                <p><ConEnlaces texto={m.texto} /></p>
                {m.acciones && m.acciones.some((a) => a.tipo !== "reservar_bus") && (
                  <div className="migue__acciones">
                    {m.acciones.map((a) => {
                      if (a.tipo === "calendario") {
                        if (!esRutaInterna(a.ruta) || !a.ruta.startsWith("/api/agenda/")) return null;
                        return (
                          <a key={a.ruta} href={a.ruta} download>
                            {a.etiqueta}
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v11H5zm6 2v3H8v2h3v3h2v-3h3v-2h-3v-3z" /></svg>
                          </a>
                        );
                      }
                      // Se cierra el chat en cualquier pantalla: la visita se arma en la página y el foco va a ella.
                      if (a.tipo === "planificar") {
                        if (!a.respuestas || typeof a.respuestas !== "object") return null;
                        return (
                          <Vinculo key="planificar" href="/planifica" onClick={() => { dejarRespuestasParaElPlanificador(a.respuestas); setAbierto(false); }}>
                            {a.etiqueta}
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5.3 19.9 12l-6.7 6.7-1.4-1.4 4.3-4.3H4v-2h12.1l-4.3-4.3z" /></svg>
                          </Vinculo>
                        );
                      }
                      if (a.tipo === "reservar_bus" || (a.tipo ?? "navegar") !== "navegar" || !esRutaInterna(a.ruta)) return null;
                      return (
                        <Vinculo key={a.ruta} href={a.ruta} onClick={cerrarEnCelular}>
                          {a.etiqueta}
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5.3 19.9 12l-6.7 6.7-1.4-1.4 4.3-4.3H4v-2h12.1l-4.3-4.3z" /></svg>
                        </Vinculo>
                      );
                    })}
                  </div>
                )}
                {!m.tarjeta && m.acciones?.filter((a): a is AccionReservaBus => a.tipo === "reservar_bus" && Number.isInteger(a.salida)).slice(0, 1).map((a) => (
                  <TarjetaReservaBus key={a.salida} accion={a} idioma={idioma} alTerminar={(resultado, texto) => terminarTarjeta(i, resultado, texto)} />
                ))}
                {m.tarjeta === "ok" && <p className="migue__tarjeta-hecha">{t.reserva.hecha}</p>}
              </div>
            ))}
            {esperando && (
              <div className="migue__msj migue__msj--migue migue__escribiendo" aria-label={t.escribiendo}>
                <span /><span /><span />
              </div>
            )}
          </div>

          <form className="migue__form" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
            <label className="visualmente-oculto" htmlFor="migue-campo">{t.escribile}</label>
            <textarea
              id="migue-campo"
              ref={campo}
              rows={1}
              maxLength={1000}
              value={texto}
              placeholder={t.placeholder}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  enviar(texto);
                }
              }}
            />
            <button type="submit" className="migue__enviar" disabled={!texto.trim() || esperando} aria-label={t.enviar}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.53L15 12 3.39 13.87z" /></svg>
            </button>
          </form>
        </section>
      )}

      <button
        ref={boton}
        type="button"
        className={`migue__boton${abierto ? " migue__boton--abierto" : ""}`}
        onClick={() => (abierto ? cerrar() : setAbierto(true))}
        aria-expanded={abierto}
        aria-controls="migue-panel"
        aria-label={abierto ? t.cerrar : t.abrir}
      >
        <img src="/migue/migue-avatar.webp" alt="" width={56} height={56} />
        {!abierto && <span className="migue__globo">{t.globo}</span>}
      </button>
    </div>
  );
}
