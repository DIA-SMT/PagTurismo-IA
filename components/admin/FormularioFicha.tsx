"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";

import { Icono } from "@/components/Iconos";
import { Aviso, MensajeAccion } from "@/components/admin/Piezas";
import { MENSAJE_SIN_CONEXION, achicarFoto, borrarPendiente, conRespaldo, guardarPendiente, leerPendiente } from "@/components/admin/proteccion";
import { agregarOpcion, guardarConfiguracion, guardarFicha, subirFoto } from "@/app/admin/acciones";
import { estadoInicial, type EstadoAccion } from "@/lib/admin/acciones";
import { ESQUEMAS, ESQUEMA_CATEGORIAS_AGENDA, ESQUEMA_SITIO, ESQUEMA_TEMAS, type Campo } from "@/lib/admin/esquemas";
import { IDIOMAS_TRADUCCION, slugDe } from "@/lib/admin/limpiar";
import type { ListaAmpliable } from "@/lib/admin/opciones";
import { DIAS_SEMANA, armarFechas, diaDeLaSemana, sumarFechas, type Repeticion } from "@/lib/cultura/repeticion";
import { esFechaValida, formatearOcurrencia } from "@/lib/fechas";
import { ponerTraduccion, textosTraducibles, traduccionDe, type TextoTraducible } from "@/lib/admin/traducibles";
import { LOCALE, localizarRuta } from "@/lib/i18n/config";

type Json = Record<string, unknown>;
type Ruta = (string | number)[];
export type Opciones = {
  fichas: Record<string, { slug: string; titulo: string; estado: string }[]>;
  temas: { id: string; titulo: string }[];
  etiquetas: { id: string; titulo: string }[];
  rubros: { id: string; titulo: string }[];
  tiposEvento: { id: string; titulo: string }[];
  /** Listas a las que esta cuenta puede sumar opciones desde la ficha. */
  ampliables: ListaAmpliable[];
};

const esquemaPorId = (id: string) =>
  id === "sitio" ? ESQUEMA_SITIO
    : id === "categorias" ? ESQUEMA_TEMAS
      : id === "categorias-agenda" ? ESQUEMA_CATEGORIAS_AGENDA
        : ESQUEMAS.find((e) => e.id === id)!;

function leerRuta(obj: unknown, ruta: Ruta): unknown {
  return ruta.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Json)[k as string] : undefined), obj);
}

function escribirRuta(obj: unknown, ruta: Ruta, valor: unknown): unknown {
  if (!ruta.length) return valor;
  const [k, ...resto] = ruta;
  if (typeof k === "number") {
    const lista = Array.isArray(obj) ? [...obj] : [];
    lista[k] = escribirRuta(lista[k], resto, valor);
    return lista;
  }
  const o = obj && typeof obj === "object" && !Array.isArray(obj) ? { ...(obj as Json) } : {};
  o[k] = escribirRuta(o[k], resto, valor);
  return o;
}

/**
 * Formulario de una ficha del panel. Todo el contenido viaja como JSON en un campo oculto y el
 * servidor lo revisa con el mismo esquema (lib/admin/limpiar.ts).
 *  - modo "ficha": colecciones con estado (borrador o publicado) y dirección (slug).
 *  - modo "configuracion": datos del sitio o temas y etiquetas.
 */
export function FormularioFicha({ esquemaId, modo, inicial, estado: estadoGuardado = "borrador", slugOriginal = "", recienCreada = false, opciones, rutaPublica, ultimoCambio, lateralExtra, permisos = { editar: true, publicar: true } }: {
  esquemaId: string;
  /** Lo que la cuenta puede hacer con esta ficha. Solo cambia lo que se muestra: el servidor y la base lo vuelven a controlar. */
  permisos?: { editar: boolean; publicar: boolean };
  modo: "ficha" | "configuracion";
  inicial: Json;
  estado?: string;
  slugOriginal?: string;
  /** Se llega acá justo después de crear la ficha: lo escrito en «nueva» ya está guardado y se olvida. */
  recienCreada?: boolean;
  opciones: Opciones;
  rutaPublica?: string;
  ultimoCambio?: string;
  lateralExtra?: ReactNode;
}) {
  const esquema = esquemaPorId(esquemaId);
  const [datos, setDatos] = useState<Json>(inicial);
  const [estado, setEstado] = useState(estadoGuardado);
  const [slug, setSlug] = useState(slugOriginal);
  const [slugTocado, setSlugTocado] = useState(!!slugOriginal);
  const [sucio, setSucio] = useState(false);
  /** Qué se edita: el original en español o las traducciones a un idioma. */
  const [vista, setVista] = useState<"es" | (typeof IDIOMAS_TRADUCCION)[number]>("es");
  // Lo escrito queda en este navegador mientras no se guarda: si algo falla o hay que recargar, se recupera.
  const formulario = `${modo}:${esquemaId}:${slugOriginal || "nueva"}`;
  const [recuperado, setRecuperado] = useState(false);
  const [resultado, enviar, enviando] = useActionState<EstadoAccion, FormData>(
    conRespaldo(modo === "ficha" ? guardarFicha : guardarConfiguracion),
    estadoInicial,
  );
  const idFormulario = useId();
  const errores = resultado.errores ?? {};
  const nueva = modo === "ficha" && !slugOriginal;

  const cambiar = (ruta: Ruta, valor: unknown) => {
    setDatos((d) => escribirRuta(d, ruta, valor) as Json);
    setSucio(true);
  };
  const sumar = (ruta: Ruta, id: string) => {
    setDatos((d) => {
      const elegidos = leerRuta(d, ruta);
      return escribirRuta(d, ruta, [...new Set([...(Array.isArray(elegidos) ? elegidos : []), id])]) as Json;
    });
    setSucio(true);
  };

  // La dirección de una ficha nueva sigue al título hasta que alguien la edite.
  useEffect(() => {
    if (nueva && !slugTocado) setSlug(slugDe(String(datos.titulo ?? "")));
  }, [datos.titulo, nueva, slugTocado]);

  // Tras guardar bien, el formulario deja de estar "sucio" y se olvida lo guardado en el navegador.
  useEffect(() => {
    if (resultado.ok) { setSucio(false); setRecuperado(false); borrarPendiente(formulario); }
  }, [resultado, formulario]);

  // Al crear una ficha el servidor lleva directo a su página, sin pasar por el efecto de arriba. Si lo escrito no se
  // olvidara acá, la próxima ficha nueva lo recuperaría entero. Se saca «creada» de la dirección del navegador para
  // que volver a esta página más tarde no borre otra ficha nueva a medio escribir.
  useEffect(() => {
    if (!recienCreada) return;
    borrarPendiente(`ficha:${esquemaId}:nueva`);
    window.history.replaceState(null, "", window.location.pathname);
  }, [recienCreada, esquemaId]);

  // Al abrir: si quedó algo sin guardar de esta misma ficha (en las últimas horas), se recupera.
  useEffect(() => {
    const p = leerPendiente<{ datos: Json; estado: typeof estadoGuardado; slug: string; slugTocado?: boolean }>(formulario);
    if (!p) return;
    setDatos(p.datos);
    setEstado(p.estado);
    // Solo si la escribió una persona: si no, sigue al título (también al recuperado).
    if (nueva && p.slug && p.slugTocado) { setSlug(p.slug); setSlugTocado(true); }
    setSucio(true);
    setRecuperado(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mientras haya cambios sin guardar, se copian al navegador (un instante después de cada cambio).
  useEffect(() => {
    if (!sucio) return;
    const espera = setTimeout(() => guardarPendiente(formulario, { datos, estado, slug, slugTocado }), 400);
    return () => clearTimeout(espera);
  }, [sucio, datos, estado, slug, slugTocado, formulario]);

  const descartarRecuperado = () => {
    borrarPendiente(formulario);
    setDatos(inicial);
    setEstado(estadoGuardado);
    setSlug(slugOriginal);
    setSlugTocado(!!slugOriginal);
    setSucio(false);
    setRecuperado(false);
  };

  // Avisa antes de salir con cambios sin guardar.
  useEffect(() => {
    if (!sucio) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sucio]);

  // Con errores, lleva el foco al primer campo marcado.
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!resultado.errores) return;
    raiz.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [resultado]);

  const contexto: Contexto = { datos, cambiar, sumar, errores, opciones, coleccion: esquema.id };

  return (
    <div className="adm-grilla adm-grilla--ficha" ref={raiz}>
      <form id={idFormulario} action={enviar} className="adm-lista" noValidate>
        {recuperado && (
          <Aviso tono="info">
            Recuperamos lo que habías escrito y todavía no se guardó. Revisalo y guardá.{" "}
            <button type="button" className="adm-enlace-boton" onClick={descartarRecuperado}>Descartar y volver a lo guardado</button>
          </Aviso>
        )}
        <input type="hidden" name="coleccion" value={esquema.id} />
        <input type="hidden" name="slugOriginal" value={modo === "configuracion" ? esquemaId : slugOriginal} />
        <input type="hidden" name="datos" value={JSON.stringify(datos)} />
        {modo === "ficha" && <input type="hidden" name="estado" value={estado} />}
        {modo === "ficha" && nueva && <input type="hidden" name="slug" value={slug} />}
        <PestanasIdioma esquemaId={esquemaId} datos={datos} vista={vista} cambiarVista={setVista} />
        {vista !== "es" ? (
          <EditorTraducciones
            esquemaId={esquemaId}
            datos={datos}
            idioma={vista}
            cambiar={(texto, valor) => {
              setDatos((d) => {
                const copia = structuredClone(d);
                ponerTraduccion(copia, texto, vista, valor, false);
                return copia;
              });
              setSucio(true);
            }}
          />
        ) : esquema.secciones.map((s) => (
          <section className="adm-tarjeta" key={s.titulo}>
            <div className="adm-tarjeta__cabecera"><h2>{s.titulo}</h2></div>
            {s.descripcion && <p className="adm-tarjeta__descripcion">{s.descripcion}</p>}
            <div className="adm-campos">
              {s.campos.map((c) => <CampoFormulario key={c.nombre} campo={c} ruta={[c.nombre]} ctx={contexto} />)}
            </div>
          </section>
        ))}
      </form>

      <aside className="adm-lateral" aria-label="Guardar">
        <section className="adm-tarjeta">
          <div className="adm-tarjeta__cabecera"><h2>{modo === "ficha" ? "Publicación" : "Guardar"}</h2></div>
          <div className="adm-lista">
            {modo === "ficha" && (
              <div className="adm-campo">
                <label className="adm-campo__etiqueta" htmlFor={`${idFormulario}-estado`}>Estado</label>
                <select id={`${idFormulario}-estado`} value={estado} disabled={!permisos.publicar} onChange={(e) => { setEstado(e.target.value); setSucio(true); }}>
                  <option value="borrador">Borrador (no se ve en el sitio)</option>
                  <option value="publicado">Publicado</option>
                </select>
                <span className="adm-campo__ayuda">
                  {permisos.publicar
                    ? (estado === "publicado" ? "Al guardar se ve en el sitio. Si todavía no está lista, elegí «Borrador»." : "En borrador no se ve en el sitio; el equipo la ve marcada para revisarla.")
                    : estadoGuardado === "publicado"
                      ? "Está publicada: tu rol no puede cambiarla. Pedile a un administrador del módulo."
                      : "Tu rol guarda borradores; un administrador del módulo la publica."}
                </span>
              </div>
            )}
            {modo === "ficha" && (
              <div className="adm-campo">
                <label className="adm-campo__etiqueta" htmlFor={`${idFormulario}-slug`}>Dirección</label>
                {nueva ? (
                  <input id={`${idFormulario}-slug`} className="adm-input" value={slug} aria-invalid={!!errores.slug}
                    onChange={(e) => { setSlug(e.target.value.toLowerCase()); setSlugTocado(true); }} />
                ) : (
                  <input id={`${idFormulario}-slug`} className="adm-input" value={slug} readOnly aria-readonly="true" />
                )}
                <span className="adm-campo__ayuda">
                  {nueva ? "Se arma sola con el título. Después no se puede cambiar." : "Fija: otras fichas la usan para enlazar."}
                </span>
                {errores.slug && <span className="adm-campo__error">{errores.slug}</span>}
              </div>
            )}
            <MensajeAccion estado={resultado} />
            <button type="submit" form={idFormulario} className="adm-boton adm-boton--primario adm-boton--ancho"
              disabled={enviando || !permisos.editar || (!permisos.publicar && estadoGuardado === "publicado")}>
              <Icono nombre="check" tamano={18} />
              {enviando ? "Guardando…" : modo === "ficha" && estado === "publicado" ? "Guardar y publicar" : "Guardar"}
            </button>
            {sucio && !enviando && <span className="adm-campo__ayuda">Hay cambios sin guardar.</span>}
            {rutaPublica && (
              <Link className="adm-boton adm-boton--secundario adm-boton--ancho" href={localizarRuta(rutaPublica, vista)} target="_blank">
                <Icono nombre="ojo" tamano={18} /> {vista === "es" ? "Ver en el sitio" : `Ver en ${LOCALE[vista].nombre}`}
              </Link>
            )}
            {ultimoCambio && <p className="adm-campo__ayuda">{ultimoCambio}</p>}
          </div>
        </section>
        {lateralExtra}
      </aside>
    </div>
  );
}

type Contexto = {
  datos: Json;
  cambiar: (ruta: Ruta, valor: unknown) => void;
  /** Suma un elemento a una selección múltiple, sobre lo que haya elegido en ese momento. */
  sumar: (ruta: Ruta, id: string) => void;
  errores: Record<string, string>;
  opciones: Opciones;
  coleccion: string;
};

const claveDe = (ruta: Ruta) => ruta.join(".");
const idDe = (ruta: Ruta) => `campo-${ruta.join("-")}`;

function Etiqueta({ campo, htmlFor }: { campo: Campo; htmlFor?: string }) {
  return (
    <label className="adm-campo__etiqueta" htmlFor={htmlFor}>
      {campo.etiqueta}
      {!campo.requerido && campo.tipo !== "booleano" && <small>(opcional)</small>}
    </label>
  );
}

function Pie({ campo, error, id }: { campo: Campo; error?: string; id: string }) {
  return (
    <>
      {campo.ayuda && campo.tipo !== "booleano" && <span className="adm-campo__ayuda" id={`${id}-ayuda`}>{campo.ayuda}</span>}
      {error && <span className="adm-campo__error" id={`${id}-error`}>{error}</span>}
    </>
  );
}

function CampoFormulario({ campo, ruta, ctx }: { campo: Campo; ruta: Ruta; ctx: Contexto }) {
  const valor = leerRuta(ctx.datos, ruta);
  const id = idDe(ruta);
  const error = ctx.errores[claveDe(ruta)];
  const clase = `adm-campo${campo.ancho === "medio" ? " adm-campo--medio" : ""}`;
  const describir = [campo.ayuda ? `${id}-ayuda` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const comunes = { id, "aria-invalid": error ? true : undefined, "aria-describedby": describir };
  const texto = typeof valor === "string" || typeof valor === "number" ? String(valor) : "";

  switch (campo.tipo) {
    case "texto":
    case "url":
    case "correo":
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <input {...comunes} className="adm-input" type={campo.tipo === "texto" ? "text" : campo.tipo === "url" ? "url" : "email"}
            value={texto} placeholder={campo.marcador} onChange={(e) => ctx.cambiar(ruta, e.target.value)} />
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    case "parrafo":
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <textarea {...comunes} rows={campo.filas ?? 3} value={texto} onChange={(e) => ctx.cambiar(ruta, e.target.value)} />
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    case "numero":
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <input {...comunes} className="adm-input" type="number" inputMode="decimal" step="any" min={campo.min} max={campo.max}
            value={texto} onChange={(e) => ctx.cambiar(ruta, e.target.value === "" ? undefined : e.target.value)} />
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    case "booleano":
      return (
        <div className={clase}>
          <label className="adm-casilla">
            <input type="checkbox" checked={valor === true} onChange={(e) => ctx.cambiar(ruta, e.target.checked)} />
            <span>{campo.etiqueta}{campo.ayuda && <small>{campo.ayuda}</small>}</span>
          </label>
        </div>
      );
    case "opciones":
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <select {...comunes} value={texto} onChange={(e) => ctx.cambiar(ruta, e.target.value || undefined)}>
            {(!campo.requerido || !texto) && <option value="">—</option>}
            {campo.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    case "tipoEvento": {
      const elegido = ctx.opciones.tiposEvento.some((o) => o.id === texto) ? texto : "";
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <select {...comunes} value={elegido} onChange={(e) => ctx.cambiar(ruta, e.target.value || undefined)}>
            {!elegido && <option value="">—</option>}
            {ctx.opciones.tiposEvento.map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
          </select>
          {ctx.opciones.ampliables.includes("tipos") && (
            <AgregarOpcion lista="tipos" texto="Agregar tipo" alAgregar={(nuevo) => ctx.cambiar(ruta, nuevo)} />
          )}
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    }
    case "temas":
    case "etiquetas":
    case "rubros": {
      const lista = campo.tipo === "temas" ? ctx.opciones.temas : campo.tipo === "rubros" ? ctx.opciones.rubros : ctx.opciones.etiquetas;
      const elegidos = Array.isArray(valor) ? (valor as string[]) : [];
      return (
        <fieldset className={`${clase} adm-grupo`} style={{ background: "transparent", border: 0, padding: 0 }}>
          <legend className="adm-campo__etiqueta" style={{ padding: 0, marginBottom: "0.4rem" }}>{campo.etiqueta}</legend>
          <div className="adm-chips-seleccion">
            {lista.map((o) => (
              <label key={o.id}>
                <input type="checkbox" checked={elegidos.includes(o.id)}
                  onChange={(e) => ctx.cambiar(ruta, e.target.checked ? [...elegidos, o.id] : elegidos.filter((x) => x !== o.id))} />
                <span>{o.titulo}</span>
              </label>
            ))}
          </div>
          {campo.tipo !== "etiquetas" && ctx.opciones.ampliables.includes(campo.tipo) && (
            <AgregarOpcion lista={campo.tipo} texto={campo.tipo === "temas" ? "Agregar tema" : "Agregar categoría"}
              ayuda={campo.tipo === "temas" ? "También aparece como tarjeta en la portada, con una foto genérica hasta que la cambies en «Temas y etiquetas»." : undefined}
              alAgregar={(nuevo) => ctx.sumar(ruta, nuevo)} />
          )}
          <Pie campo={campo} error={error} id={id} />
        </fieldset>
      );
    }
    case "relacion": {
      const fichas = ctx.opciones.fichas[campo.coleccion] ?? [];
      const nombre = (s: string) => {
        const f = fichas.find((x) => x.slug === s);
        return f ? `${f.titulo}${f.estado === "borrador" ? " (borrador)" : ""}` : s;
      };
      if (!campo.multiple) {
        return (
          <div className={clase}>
            <Etiqueta campo={campo} htmlFor={id} />
            <select {...comunes} value={texto} onChange={(e) => ctx.cambiar(ruta, e.target.value)}>
              <option value="">— Sin ficha —</option>
              {fichas.map((f) => <option key={f.slug} value={f.slug}>{nombre(f.slug)}</option>)}
            </select>
            <Pie campo={campo} error={error} id={id} />
          </div>
        );
      }
      const elegidos = Array.isArray(valor) ? (valor as string[]) : [];
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          {elegidos.length > 0 && (
            <ul className="adm-chips-seleccion" style={{ listStyle: "none", padding: 0, margin: "0 0 0.4rem" }}>
              {elegidos.map((s) => (
                <li key={s}>
                  <button type="button" className="adm-chip adm-chip--azul" style={{ border: 0, cursor: "pointer", font: "inherit", fontWeight: 700, fontSize: "0.85rem" }}
                    onClick={() => ctx.cambiar(ruta, elegidos.filter((x) => x !== s))}>
                    {nombre(s)} <Icono nombre="cerrar" tamano={12} /><span className="adm-oculto"> (quitar)</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <select {...comunes} value="" onChange={(e) => e.target.value && ctx.cambiar(ruta, [...elegidos, e.target.value])}>
            <option value="">Agregar una ficha…</option>
            {fichas.filter((f) => !elegidos.includes(f.slug)).map((f) => <option key={f.slug} value={f.slug}>{nombre(f.slug)}</option>)}
          </select>
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    }
    case "imagen":
      return <CampoImagen campo={campo} ruta={ruta} ctx={ctx} />;
    case "rutaImagen":
      return <CampoRutaImagen campo={campo} ruta={ruta} ctx={ctx} />;
    case "fecha":
    case "fechaHora":
      return (
        <div className={clase}>
          <Etiqueta campo={campo} htmlFor={id} />
          <input {...comunes} className="adm-input" type={campo.tipo === "fecha" ? "date" : "datetime-local"}
            value={campo.tipo === "fechaHora" && /^\d{4}-\d{2}-\d{2}$/.test(texto) ? `${texto}T00:00` : texto}
            onChange={(e) => ctx.cambiar(ruta, e.target.value)} />
          <Pie campo={campo} error={error} id={id} />
        </div>
      );
    case "grupo":
      return (
        <fieldset className={`${clase} adm-grupo`}>
          <legend>{campo.etiqueta}</legend>
          {campo.ayuda && <p className="adm-campo__ayuda">{campo.ayuda}</p>}
          <div className="adm-campos">
            {campo.campos.map((c) => <CampoFormulario key={c.nombre} campo={c} ruta={[...ruta, c.nombre]} ctx={ctx} />)}
          </div>
          {error && <span className="adm-campo__error">{error}</span>}
        </fieldset>
      );
    case "lista":
      return <CampoLista campo={campo} ruta={ruta} ctx={ctx} />;
  }
}

/**
 * Botón para sumar una opción a una lista sin salir de la ficha. Se guarda en el momento y queda elegida; el
 * resto de la ficha se sigue guardando con su propio botón.
 */
function AgregarOpcion({ lista, texto, ayuda, alAgregar }: { lista: ListaAmpliable; texto: string; ayuda?: string; alAgregar: (id: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [problema, setProblema] = useState("");
  const [guardando, iniciar] = useTransition();
  const id = useId();
  const cerrar = () => { setAbierto(false); setNombre(""); setProblema(""); };
  const agregar = () => iniciar(async () => {
    try {
      const r = await agregarOpcion(lista, nombre);
      if (!r.opcion) { setProblema(r.error ?? "No se pudo agregar. Probá de nuevo."); return; }
      alAgregar(r.opcion.id);
      cerrar();
    } catch {
      setProblema(MENSAJE_SIN_CONEXION);
    }
  });

  if (!abierto) {
    return (
      <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico adm-agregar" onClick={() => setAbierto(true)}>
        <Icono nombre="mas" tamano={16} /> {texto}
      </button>
    );
  }
  return (
    <div className="adm-agregar adm-agregar--abierto">
      <input className="adm-input" aria-label={`${texto}: nombre`} placeholder="Nombre" maxLength={60} autoFocus value={nombre} disabled={guardando}
        aria-invalid={problema ? true : undefined} aria-describedby={problema ? `${id}-error` : undefined}
        onChange={(e) => { setNombre(e.target.value); setProblema(""); }}
        onKeyDown={(e) => {
          // Enter agrega la opción: no tiene que enviar la ficha entera.
          if (e.key === "Enter") { e.preventDefault(); if (nombre.trim() && !guardando) agregar(); }
          if (e.key === "Escape") cerrar();
        }} />
      <button type="button" className="adm-boton adm-boton--primario adm-boton--chico" disabled={guardando || !nombre.trim()} onClick={agregar}>
        {guardando ? "Agregando…" : "Agregar"}
      </button>
      <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" disabled={guardando} onClick={cerrar}>Cancelar</button>
      {ayuda && <span className="adm-campo__ayuda">{ayuda}</span>}
      {problema && <span className="adm-campo__error" id={`${id}-error`} role="alert">{problema}</span>}
    </div>
  );
}

/** «lunes, miércoles y viernes» */
const enumerar = (dias: number[]) => new Intl.ListFormat("es-AR", { type: "conjunction" }).format(DIAS_SEMANA.filter((d) => dias.includes(d.dia)).map((d) => d.nombre));

/**
 * «Todos los lunes y miércoles de enero, de 9:30 a 11:30»: se eligen los días, el período y el horario, y se cargan
 * todas las fechas juntas. Empieza con lo que ya diga la primera fecha cargada.
 */
function RepetirCadaSemana({ filas, alAgregar, cerrar }: { filas: Json[]; alAgregar: (filas: Json[]) => void; cerrar: () => void }) {
  const [r, setR] = useState<Repeticion>(() => {
    const primera = filas.find((f) => esFechaValida(String(f?.inicio ?? "")));
    const inicio = String(primera?.inicio ?? "");
    const fin = String(primera?.fin ?? "");
    const desde = inicio.slice(0, 10);
    return {
      dias: desde ? [diaDeLaSemana(desde)] : [], desde, hasta: "", horaInicio: inicio.slice(11, 16),
      horaFin: fin.slice(0, 10) === desde ? fin.slice(11, 16) : "",
    };
  });
  const [intento, setIntento] = useState(false);
  const id = useId();
  const poner = (parcial: Partial<Repeticion>) => setR((x) => ({ ...x, ...parcial }));
  const armado = armarFechas(r);
  const fechas = "fechas" in armado ? armado.fechas : [];
  const dia = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}/${f.slice(0, 4)}`;
  const agregar = () => {
    if (!fechas.length) { setIntento(true); return; }
    alAgregar(sumarFechas(filas, fechas));
    cerrar();
  };
  const campo = (nombre: "desde" | "hasta" | "horaInicio" | "horaFin", etiqueta: string, tipo: "date" | "time", opcional = false) => (
    <div className="adm-campo adm-campo--medio">
      <label className="adm-campo__etiqueta" htmlFor={`${id}-${nombre}`}>{etiqueta}{opcional && <small>(opcional)</small>}</label>
      <input id={`${id}-${nombre}`} className="adm-input" type={tipo} value={r[nombre]} min={nombre === "hasta" ? r.desde || undefined : undefined}
        onChange={(e) => poner({ [nombre]: e.target.value })}
        // Enter arma las fechas: no tiene que enviar la ficha entera.
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } }} />
    </div>
  );
  return (
    <fieldset className="adm-grupo adm-repetir">
      <legend>Repetir cada semana</legend>
      <div className="adm-campos">
        <div className="adm-campo" role="group" aria-labelledby={`${id}-dias`}>
          <span className="adm-campo__etiqueta" id={`${id}-dias`}>Qué días</span>
          <div className="adm-chips-seleccion">
            {DIAS_SEMANA.map((d) => (
              <label key={d.dia}>
                <input type="checkbox" aria-label={d.nombre} checked={r.dias.includes(d.dia)}
                  onChange={(e) => poner({ dias: e.target.checked ? [...r.dias, d.dia] : r.dias.filter((x) => x !== d.dia) })} />
                <span>{d.corto}</span>
              </label>
            ))}
          </div>
        </div>
        {campo("desde", "Desde qué día", "date")}
        {campo("hasta", "Hasta qué día", "date")}
        {campo("horaInicio", "Desde qué hora", "time")}
        {campo("horaFin", "Hasta qué hora", "time", true)}
      </div>
      <p className="adm-repetir__resumen" aria-live="polite">
        {"falta" in armado ? (intento ? <span className="adm-campo__error">{armado.falta}</span> : <span className="adm-campo__ayuda">{armado.falta}</span>) : (
          <><strong>{fechas.length === 1 ? "1 fecha" : `${fechas.length} fechas`}</strong>: {enumerar(r.dias)}, {r.horaFin ? `de ${r.horaInicio} a ${r.horaFin} h` : `a las ${r.horaInicio} h`}, del {dia(fechas[0].inicio)} al {dia(fechas.at(-1)!.inicio)}.</>
        )}
      </p>
      <div className="adm-agregar--abierto">
        <button type="button" className="adm-boton adm-boton--primario adm-boton--chico" onClick={agregar}>
          {fechas.length > 1 ? `Agregar las ${fechas.length} fechas` : "Agregar las fechas"}
        </button>
        <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" onClick={cerrar}>Cancelar</button>
      </div>
    </fieldset>
  );
}

/** Con más fechas que estas, cada una se ve en un renglón y se abre para editarla. */
const FECHAS_ABIERTAS = 3;

function CampoLista({ campo, ruta, ctx }: { campo: Extract<Campo, { tipo: "lista" }>; ruta: Ruta; ctx: Contexto }) {
  const valor = leerRuta(ctx.datos, ruta);
  const filas = Array.isArray(valor) ? (valor as Json[]) : [];
  const error = ctx.errores[claveDe(ruta)];
  const [repitiendo, setRepitiendo] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(null);
  /** Muchas fechas: plegadas, salvo la que se está editando, las que no tienen inicio y las que tienen un error. */
  const plegada = (f: Json, i: number) => !!campo.fechas && filas.length > FECHAS_ABIERTAS && i !== abierta && esFechaValida(String(f?.inicio ?? ""))
    && !Object.keys(ctx.errores).some((k) => k.startsWith(`${claveDe([...ruta, i])}.`));
  const titular = (f: Json) => {
    const inicio = campo.resumen ? String(f?.[campo.resumen] ?? "") : "";
    if (!campo.fechas || !esFechaValida(inicio)) return inicio;
    const estado = f.estado && f.estado !== "confirmado" ? ` · ${String(f.estado)}` : "";
    return `${formatearOcurrencia({ inicio, fin: String(f.fin ?? "") || undefined })}${estado}`;
  };
  const mover = (desde: number, hasta: number) => {
    setAbierta(null);
    const nuevas = [...filas];
    const [f] = nuevas.splice(desde, 1);
    nuevas.splice(hasta, 0, f);
    ctx.cambiar(ruta, nuevas);
  };
  /** Al salir de un campo: los que se arman con otro y siguen vacíos (el identificador, con el nombre). */
  const completar = (i: number) => {
    for (const c of campo.campos) {
      if (c.tipo !== "texto" || !c.completaCon || String(filas[i]?.[c.nombre] ?? "").trim()) continue;
      const armado = slugDe(String(filas[i]?.[c.completaCon] ?? ""));
      if (armado) ctx.cambiar([...ruta, i, c.nombre], armado);
    }
  };
  return (
    <fieldset className="adm-campo adm-grupo" style={{ background: "transparent" }}>
      <legend>{campo.etiqueta} <small style={{ color: "var(--a-gris)", fontWeight: 500 }}>({filas.length})</small></legend>
      {campo.ayuda && <p className="adm-campo__ayuda">{campo.ayuda}</p>}
      <div className="adm-lista">
        {filas.length === 0 && <p className="adm-lista__vacia">Todavía no hay elementos.</p>}
        {filas.map((f, i) => {
          const resumen = titular(f);
          const cerrada = plegada(f, i);
          return (
            <div className="adm-lista__item" key={i}>
              <div className="adm-lista__cabecera">
                <span className="adm-lista__numero">{i + 1}</span>
                <span className="adm-lista__resumen">{resumen || "Sin completar"}</span>
                {cerrada && (
                  <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" onClick={() => setAbierta(i)}
                    aria-label={`Editar el elemento ${i + 1}`}>Editar</button>
                )}
                <button type="button" className="adm-boton adm-boton--secundario adm-boton--icono" disabled={i === 0}
                  onClick={() => mover(i, i - 1)} aria-label={`Subir el elemento ${i + 1}`}><Icono nombre="arriba" tamano={16} /></button>
                <button type="button" className="adm-boton adm-boton--secundario adm-boton--icono" disabled={i === filas.length - 1}
                  onClick={() => mover(i, i + 1)} aria-label={`Bajar el elemento ${i + 1}`}><Icono nombre="abajo" tamano={16} /></button>
                <button type="button" className="adm-boton adm-boton--peligro adm-boton--icono"
                  onClick={() => { setAbierta(null); ctx.cambiar(ruta, filas.filter((_, j) => j !== i)); }} aria-label={`Quitar el elemento ${i + 1}`}><Icono nombre="basura" tamano={16} /></button>
              </div>
              {!cerrada && (
                <div className="adm-lista__cuerpo adm-campos" onFocus={() => setAbierta(i)} onBlur={() => completar(i)}>
                  {campo.campos.map((c) => <CampoFormulario key={c.nombre} campo={c} ruta={[...ruta, i, c.nombre]} ctx={ctx} />)}
                </div>
              )}
            </div>
          );
        })}
        {repitiendo ? (
          <RepetirCadaSemana filas={filas} cerrar={() => setRepitiendo(false)} alAgregar={(f) => { setAbierta(null); ctx.cambiar(ruta, f); }} />
        ) : (
          <div className="adm-lista__acciones">
            <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" onClick={() => { setAbierta(filas.length); ctx.cambiar(ruta, [...filas, {}]); }}>
              <Icono nombre="mas" tamano={16} /> {campo.textoAgregar}
            </button>
            {campo.fechas && (
              <button type="button" className="adm-boton adm-boton--secundario adm-boton--chico" onClick={() => setRepitiendo(true)}>
                <Icono nombre="calendario" tamano={16} /> Repetir cada semana
              </button>
            )}
          </div>
        )}
      </div>
      {error && <span className="adm-campo__error">{error}</span>}
    </fieldset>
  );
}

function CampoImagen({ campo, ruta, ctx }: { campo: Campo; ruta: Ruta; ctx: Contexto }) {
  const imagen = (leerRuta(ctx.datos, ruta) ?? {}) as Json;
  const src = typeof imagen.src === "string" ? imagen.src : "";
  const [subiendo, iniciar] = useTransition();
  const [problema, setProblema] = useState("");
  const archivo = useRef<HTMLInputElement>(null);
  const id = idDe(ruta);
  const error = ctx.errores[claveDe(ruta)] ?? ctx.errores[`${claveDe(ruta)}.src`];
  const cambiar = (k: string, v: string) => ctx.cambiar([...ruta, k], v);

  const elegir = (f: File | undefined) => {
    if (!f) return;
    setProblema("");
    iniciar(async () => {
      try {
        // Las fotos grandes (las del celular) se achican antes de subir.
        const foto = await achicarFoto(f);
        const datos = new FormData();
        datos.set("archivo", foto, foto.name);
        datos.set("coleccion", ctx.coleccion);
        const r = await subirFoto(datos);
        if (r.error) setProblema(r.error);
        else if (r.src) ctx.cambiar(ruta, { ...imagen, src: r.src, credito: imagen.credito ?? "", permiso: imagen.permiso ?? "" });
      } catch {
        setProblema(MENSAJE_SIN_CONEXION);
      } finally {
        if (archivo.current) archivo.current.value = "";
      }
    });
  };

  const textoDe = (k: string) => (typeof imagen[k] === "string" ? (imagen[k] as string) : "");

  return (
    <fieldset className="adm-campo adm-grupo">
      <legend>{campo.etiqueta}{!campo.requerido && <small style={{ color: "var(--a-gris)", fontWeight: 500 }}> (opcional)</small>}</legend>
      <div className="adm-imagen">
        <div className="adm-imagen__vista">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt="" /> : <span className="adm-imagen__vacia"><Icono nombre="subir" tamano={28} /></span>}
        </div>
        <div className="adm-campos">
          <div className="adm-imagen__acciones">
            <label className="adm-boton adm-boton--secundario adm-boton--chico" style={{ cursor: subiendo ? "wait" : "pointer" }}>
              <Icono nombre="subir" tamano={16} /> {subiendo ? "Subiendo…" : src ? "Cambiar foto" : "Subir foto"}
              <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" className="adm-oculto" disabled={subiendo}
                onChange={(e) => elegir(e.target.files?.[0])} />
            </label>
            {src && (
              <button type="button" className="adm-boton adm-boton--peligro adm-boton--chico" onClick={() => ctx.cambiar(ruta, undefined)}>
                Quitar
              </button>
            )}
            <span className="adm-campo__ayuda">JPG, PNG o WebP. Las fotos grandes se achican solas y se les quitan los datos de ubicación.</span>
          </div>
          {problema && <span className="adm-campo__error" role="alert">{problema}</span>}
          {error && <span className="adm-campo__error">{error}</span>}
          <div className="adm-campo">
            <label className="adm-campo__etiqueta" htmlFor={`${id}-alt`}>Texto alternativo</label>
            <input id={`${id}-alt`} className="adm-input" value={textoDe("alt")} onChange={(e) => cambiar("alt", e.target.value)}
              placeholder="Qué se ve en la foto" />
            <span className="adm-campo__ayuda">Para quien no ve la imagen. Vacío solo si es decorativa.</span>
          </div>
          <div className="adm-campo adm-campo--medio">
            <label className="adm-campo__etiqueta" htmlFor={`${id}-credito`}>Autor o crédito</label>
            <input id={`${id}-credito`} className="adm-input" value={textoDe("credito")} onChange={(e) => cambiar("credito", e.target.value)} />
          </div>
          <div className="adm-campo adm-campo--medio">
            <label className="adm-campo__etiqueta" htmlFor={`${id}-permiso`}>Procedencia y permiso</label>
            <input id={`${id}-permiso`} className="adm-input" value={textoDe("permiso")} onChange={(e) => cambiar("permiso", e.target.value)} />
          </div>
        </div>
      </div>
    </fieldset>
  );
}

/** Formulario chico para borrar una ficha, con confirmación. */
export function FormularioBorrar({ coleccion, slug, accion }: {
  coleccion: string;
  slug: string;
  accion: (previo: EstadoAccion, form: FormData) => Promise<EstadoAccion>;
}) {
  const [resultado, enviar, enviando] = useActionState(conRespaldo(accion), estadoInicial);
  const id = useId();
  return (
    <section className="adm-tarjeta">
      <div className="adm-tarjeta__cabecera"><h2>Borrar</h2></div>
      <form action={enviar} className="adm-lista">
        <input type="hidden" name="coleccion" value={coleccion} />
        <input type="hidden" name="slug" value={slug} />
        <p className="adm-campo__ayuda">Si solo querés sacarla del sitio, pasala a borrador. Borrar no se puede deshacer (queda en la auditoría).</p>
        <label className="adm-casilla" htmlFor={id}>
          <input id={id} type="checkbox" name="confirmar" value="si" />
          <span>Sí, quiero borrar esta ficha</span>
        </label>
        <MensajeAccion estado={resultado} />
        <button type="submit" className="adm-boton adm-boton--peligro adm-boton--ancho" disabled={enviando}>
          <Icono nombre="basura" tamano={18} /> {enviando ? "Borrando…" : "Borrar ficha"}
        </button>
      </form>
    </section>
  );
}


/* ---- Traducciones ---- */

const NOMBRE_VISTA = { es: "Español", en: "English", pt: "Português" } as const;

/**
 * Pestañas sobre el formulario: el original en español y una por idioma, con cuántos textos
 * ya están traducidos. Cambiar de pestaña no guarda ni pierde nada: todo va en el mismo envío.
 */
function PestanasIdioma({ esquemaId, datos, vista, cambiarVista }: {
  esquemaId: string;
  datos: Json;
  vista: "es" | (typeof IDIOMAS_TRADUCCION)[number];
  cambiarVista: (v: "es" | (typeof IDIOMAS_TRADUCCION)[number]) => void;
}) {
  const textos = textosTraducibles(esquemaPorId(esquemaId), datos);
  if (!textos.length) return null;
  return (
    <div className="adm-idiomas" role="tablist" aria-label="Idioma que estás editando">
      {(["es", ...IDIOMAS_TRADUCCION] as const).map((v) => {
        const hechos = v === "es" ? 0 : textos.filter((t) => traduccionDe(datos, t, v).trim()).length;
        return (
          <button key={v} type="button" role="tab" aria-selected={vista === v} className="adm-idiomas__pestana" onClick={() => cambiarVista(v)}>
            {NOMBRE_VISTA[v]}
            {v === "es" ? <small>original</small> : (
              <small className={hechos === textos.length ? "adm-idiomas__listo" : undefined}>{hechos}/{textos.length}</small>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Cada texto traducible con su original al lado. Lo que quede vacío se ve en español. */
function EditorTraducciones({ esquemaId, datos, idioma, cambiar }: {
  esquemaId: string;
  datos: Json;
  idioma: (typeof IDIOMAS_TRADUCCION)[number];
  cambiar: (texto: TextoTraducible, valor: string) => void;
}) {
  const textos = textosTraducibles(esquemaPorId(esquemaId), datos);
  const lang = LOCALE[idioma].lang;
  return (
    <section className="adm-tarjeta" role="tabpanel" aria-label={`Traducción al ${idioma === "en" ? "inglés" : "portugués"}`}>
      <div className="adm-tarjeta__cabecera"><h2>Traducción: {NOMBRE_VISTA[idioma]}</h2></div>
      <p className="adm-tarjeta__descripcion">
        Lo que dejes vacío se muestra en español. Los datos que no se traducen (fechas, direcciones, enlaces, fotos)
        se cargan en la pestaña Español y valen para los tres idiomas.
      </p>
      <div className="adm-lista">
        {textos.map((t) => {
          const id = `traduccion-${idioma}-${[...t.objeto, t.campo].join("-")}`;
          const valor = traduccionDe(datos, t, idioma);
          return (
            <div className="adm-campo adm-traduccion" key={id}>
              <label className="adm-campo__etiqueta" htmlFor={id}>{t.etiqueta}</label>
              <p className="adm-traduccion__original" lang="es"><span className="adm-oculto">Original en español: </span>{t.original}</p>
              {t.tipo === "parrafo" ? (
                <textarea id={id} lang={lang} rows={Math.min(10, Math.max(2, Math.ceil(t.original.length / 90)))} value={valor}
                  placeholder="Sin traducir: se muestra en español" onChange={(e) => cambiar(t, e.target.value)} />
              ) : (
                <input id={id} lang={lang} className="adm-input" value={valor}
                  placeholder="Sin traducir: se muestra en español" onChange={(e) => cambiar(t, e.target.value)} />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Imagen guardada solo como dirección (los temas): se sube con el botón o se escribe la ruta de
 * un archivo que ya está en el sitio (/stickers/…, /fotos/…). Se ve entera, sin recortar, porque
 * puede ser una ilustración.
 */
function CampoRutaImagen({ campo, ruta, ctx }: { campo: Campo; ruta: Ruta; ctx: Contexto }) {
  const valor = leerRuta(ctx.datos, ruta);
  const src = typeof valor === "string" ? valor : "";
  const [subiendo, iniciar] = useTransition();
  const [problema, setProblema] = useState("");
  const [nota, setNota] = useState("");
  // El color de fondo (tono) es para ilustraciones recortadas: una foto ocupa toda la tarjeta.
  const rutaTono = [...ruta.slice(0, -1), "tono"];
  const archivo = useRef<HTMLInputElement>(null);
  const id = idDe(ruta);
  const error = ctx.errores[claveDe(ruta)];

  const elegir = (f: File | undefined) => {
    if (!f) return;
    setProblema("");
    setNota("");
    iniciar(async () => {
      let r: Awaited<ReturnType<typeof subirFoto>>;
      try {
        const foto = await achicarFoto(f);
        const datos = new FormData();
        datos.set("archivo", foto, foto.name);
        datos.set("coleccion", ctx.coleccion);
        r = await subirFoto(datos);
      } catch {
        r = { error: MENSAJE_SIN_CONEXION };
      }
      if (r.error) setProblema(r.error);
      else if (r.src) {
        ctx.cambiar(ruta, r.src);
        // Sin transparencia se guarda en JPG: es una foto, no una ilustración.
        if (r.src.endsWith(".jpg") && leerRuta(ctx.datos, rutaTono) !== undefined) {
          ctx.cambiar(rutaTono, undefined);
          setNota("Es una foto: se quitó el color de fondo para que ocupe toda la tarjeta.");
        }
      }
      if (archivo.current) archivo.current.value = "";
    });
  };

  return (
    <div className="adm-campo">
      <Etiqueta campo={campo} htmlFor={id} />
      <div className="adm-imagen">
        <div className="adm-imagen__vista adm-imagen__vista--entera">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt="" /> : <span className="adm-imagen__vacia"><Icono nombre="subir" tamano={28} /></span>}
        </div>
        <div className="adm-lista">
          <div className="adm-imagen__acciones">
            <label className="adm-boton adm-boton--secundario adm-boton--chico" style={{ cursor: subiendo ? "wait" : "pointer" }}>
              <Icono nombre="subir" tamano={16} /> {subiendo ? "Subiendo…" : src ? "Cambiar imagen" : "Subir imagen"}
              <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" className="adm-oculto" disabled={subiendo}
                onChange={(e) => elegir(e.target.files?.[0])} />
            </label>
            <span className="adm-campo__ayuda">JPG, PNG o WebP; las fotos grandes se achican solas. Un PNG con fondo transparente lo conserva.</span>
          </div>
          <input id={id} className="adm-input" value={src} placeholder="/stickers/… o /fotos/…"
            aria-invalid={!!error} aria-describedby={`${id}-ayuda`}
            onChange={(e) => ctx.cambiar(ruta, e.target.value)} />
          {problema && <span className="adm-campo__error" role="alert">{problema}</span>}
          {nota && <span className="adm-aviso adm-aviso--info" role="status">{nota}</span>}
          <span className="adm-campo__ayuda" id={`${id}-ayuda`}>
            {campo.ayuda} También podés escribir la ruta de una imagen que ya está en el sitio.
          </span>
          {error && <span className="adm-campo__error">{error}</span>}
        </div>
      </div>
    </div>
  );
}
