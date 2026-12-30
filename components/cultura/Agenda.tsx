"use client";

/*
 * Piezas de la agenda cultural con protagonismo (vienen de Agenda Cultural: event-card, week-strip y
 * las categorías de su portada), con el sistema de diseño del portal. Las usan la portada y /agenda.
 */

import { useEffect, useId, useRef, useState } from "react";

import { Icono } from "@/components/Iconos";
import { Vinculo as Link, useIdioma, useTextos } from "@/components/i18n/Idioma";
import { actividadesDelDia, type DiaSemana, type OcurrenciaAgenda } from "@/lib/cultura/agenda";
import { emojiDeCategoria } from "@/lib/cultura/emojis";
import { fechaDeTarjeta, horaDeTarjeta } from "@/lib/fechas";
import { LOCALE } from "@/lib/i18n/config";
import { formatear } from "@/lib/i18n/definir";
import type { CategoriaAgenda } from "@/lib/tipos";

const ESTADO_TONO: Record<OcurrenciaAgenda["estado"], "ok" | "medio" | "aviso" | "mal" | null> = {
  confirmado: null, reprogramado: "medio", suspendido: "aviso", cancelado: "mal",
};

/** Si el evento no tiene foto ni la tiene su lugar (la misma de Agenda Cultural). */
export const IMAGEN_PREDETERMINADA = "/img/cultura/evento-predeterminado.jpg";

/**
 * Tarjeta de un evento, igual a la de Agenda Cultural (event-card): foto con la etiqueta de acceso y la de
 * destacado, fecha y hora, categorías, título, lugar con su dirección y «Ver evento».
 */
export function TarjetaEvento({ o, categorias, titulo: Titulo = "h3" }: {
  o: OcurrenciaAgenda;
  categorias: Map<string, CategoriaAgenda>;
  titulo?: "h2" | "h3";
}) {
  const idioma = useIdioma();
  const { cultura: t, agenda: ta, comun } = useTextos();
  const rubros = o.rubros.map((r) => categorias.get(r)).filter((k): k is CategoriaAgenda => !!k);
  const estado = ESTADO_TONO[o.estado];
  const hora = horaDeTarjeta(o.inicio, idioma, o.fin);
  const modalidad = o.costo?.modalidad ?? (o.gratis ? "gratis" : "consultar");
  const acceso = modalidad === "gratis" ? t.gratis : modalidad === "pago" ? o.costo?.detalle || t.tarjeta.pago : t.tarjeta.consultar;
  const [vertical, setVertical] = useState(false);
  const foto = useRef<HTMLImageElement>(null);
  const medir = (img: HTMLImageElement | null) => { if (img?.naturalWidth) setVertical(img.naturalHeight > img.naturalWidth * 1.05); };
  // Si la imagen ya cargó antes de que React escuche «load» (llega con la página), se mide al montar.
  useEffect(() => { if (foto.current?.complete) medir(foto.current); }, []);
  return (
    <Link className={`tarjeta-evento${o.estado === "cancelado" ? " tarjeta-evento--apagada" : ""}`} href={o.url}>
      <span className={`tarjeta-evento__foto${vertical ? " tarjeta-evento__foto--vertical" : ""}`}
        style={vertical ? { backgroundImage: `url("${o.imagen?.src}")` } : undefined}>
        {/* Un flyer vertical se ve entero, sobre la misma imagen desenfocada; una foto apaisada llena la tarjeta. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={foto} src={o.imagen?.src ?? IMAGEN_PREDETERMINADA} alt="" loading="lazy" onLoad={(e) => medir(e.currentTarget)} />
        <span className="tarjeta-evento__acceso">{acceso}</span>
        {o.destacado && <span className="tarjeta-evento__destacado">{t.destacado}</span>}
      </span>
      <span className="tarjeta-evento__cuerpo">
        <span className="tarjeta-evento__meta">
          <strong>{fechaDeTarjeta(o.inicio, idioma)}</strong>
          {hora && <span><Icono nombre="reloj" tamano={15} /> {hora}</span>}
        </span>
        {o.serie && <span className="tarjeta-evento__serie"><Icono nombre="calendario" tamano={15} /> {o.serie}</span>}
        {(estado || o.enCurso || o.fueraDeLaCiudad || o.reserva) && (
          <span className="tarjeta-evento__marcas">
            {estado && <span className={`estado estado--${estado}`}>{ta.estado[o.estado]}</span>}
            {o.enCurso && o.estado !== "cancelado" && <span className="estado estado--ok">{ta.estado.enCurso}</span>}
            {o.fueraDeLaCiudad && <span className="marca marca--alerta">{comun.ui.fueraDeLaCiudad}</span>}
            {o.reserva && (
              <span className={`estado estado--${o.reserva.libres ? "ok" : "aviso"}`}>
                {o.reserva.libres === 0 ? t.tarjeta.completa : o.reserva.libres === 1 ? t.tarjeta.ultimoLugar : formatear(t.tarjeta.lugares, { n: o.reserva.libres })}
              </span>
            )}
          </span>
        )}
        {rubros.length > 0 && (
          <span className="tarjeta-evento__rubros">
            {rubros.map((k) => <span key={k.id}>{k.titulo}</span>)}
          </span>
        )}
        <Titulo className="tarjeta-evento__titulo">{o.titulo}</Titulo>
        {(o.sede || o.lugar) && (
          <span className="tarjeta-evento__lugar">
            <Icono nombre="ubicacion" tamano={17} />
            <span>{o.sede || o.lugar}{o.direccion && <small>{o.direccion}</small>}</span>
          </span>
        )}
        <span className="tarjeta-evento__ver">{!o.reserva ? t.tarjeta.verEvento : o.reserva.libres ? t.tarjeta.reservar : t.tarjeta.verSalidas} <Icono nombre="flecha-diagonal" tamano={18} /></span>
      </span>
    </Link>
  );
}

export function GrillaEventos({ ocurrencias, categorias, titulo }: {
  ocurrencias: OcurrenciaAgenda[];
  categorias: CategoriaAgenda[];
  titulo?: "h2" | "h3";
}) {
  const mapa = new Map(categorias.map((k) => [k.id, k]));
  return (
    <ul className="tarjetas-evento">
      {ocurrencias.map((o) => <li key={`${o.evento}-${o.inicio}`}><TarjetaEvento o={o} categorias={mapa} titulo={titulo} /></li>)}
    </ul>
  );
}

const MAX_VISTA_PREVIA = 4;

/**
 * Los próximos siete días con cuántas actividades tiene cada uno. Con `elegir` (en /agenda) cada día es un
 * botón que filtra la agenda ahí mismo; sin él (en la portada), un enlace a la agenda en esa fecha. Con
 * `ocurrencias`, al pasar el mouse (o llegar con el teclado) muestra una vista previa de lo que pasa ese día.
 */
export function SemanaAgenda({ dias, categorias, ocurrencias, elegido, elegir }: {
  dias: DiaSemana[];
  categorias: CategoriaAgenda[];
  ocurrencias?: OcurrenciaAgenda[];
  /** El día que está filtrando la agenda (se marca). */
  elegido?: string;
  elegir?: (dia: string) => void;
}) {
  const idioma = useIdioma();
  const { cultura: t } = useTextos();
  const mapa = new Map(categorias.map((k) => [k.id, k]));
  const fmtDia = new Intl.DateTimeFormat(LOCALE[idioma].intl, { weekday: "short", timeZone: "UTC" });
  const fmtLargo = new Intl.DateTimeFormat(LOCALE[idioma].intl, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const cantidad = (n: number) => (n === 0 ? t.semana.sinActividades : n === 1 ? t.semana.unaActividad : formatear(t.semana.actividades, { n }));
  const id = useId();
  // El día con la vista previa abierta. Con el mouse, un instante de espera para no abrirla al pasar de largo.
  const [vistaDe, setVistaDe] = useState<string>();
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(espera.current), []);
  const abrir = (dia: string, demora = 0) => { clearTimeout(espera.current); espera.current = setTimeout(() => setVistaDe(dia), demora); };
  const cerrar = () => { clearTimeout(espera.current); setVistaDe(undefined); };
  return (
    <section className="semana-agenda" aria-labelledby={`${id}-titulo`}>
      <div className="semana-agenda__cabecera">
        <h3 id={`${id}-titulo`}>{t.semana.titulo}</h3>
        <Link className="enlace-flecha" href="/agenda?vista=calendario">{t.semana.verCalendario} <Icono nombre="flecha" tamano={16} /></Link>
      </div>
      <ol>
        {dias.map((d, i) => {
          const fecha = new Date(`${d.dia}T12:00:00Z`);
          const nombre = i === 0 ? t.semana.hoy : i === 1 ? t.semana.manana : fmtDia.format(fecha).replace(".", "");
          const clase = `semana-agenda__dia${i === 0 ? " semana-agenda__dia--hoy" : ""}${d.eventos ? "" : " semana-agenda__dia--vacio"}${elegido === d.dia ? " semana-agenda__dia--elegido" : ""}`;
          const etiqueta = `${fmtLargo.format(fecha)}: ${cantidad(d.eventos)}`;
          const delDia = ocurrencias && d.eventos ? actividadesDelDia(ocurrencias, d.dia) : [];
          const idVista = `${id}-vista-${d.dia}`;
          const contenido = (
            <>
              <small>{nombre}</small>
              <strong>{Number(d.dia.slice(8))}</strong>
              <span className="semana-agenda__puntos" aria-hidden="true">
                {d.rubros.slice(0, 3).map((r) => <span key={r} className={`tono tono--${mapa.get(r)?.tono ?? 0}`} />)}
              </span>
              <span className="semana-agenda__cantidad">{cantidad(d.eventos)}</span>
            </>
          );
          return (
            <li key={d.dia} className="semana-agenda__item"
              onPointerEnter={(e) => e.pointerType === "mouse" && delDia.length > 0 && abrir(d.dia, 120)}
              onPointerLeave={(e) => e.pointerType === "mouse" && cerrar()}
              onFocus={(e) => (e.target as HTMLElement).matches(":focus-visible") && delDia.length > 0 && abrir(d.dia)}
              onBlur={cerrar}>
              {elegir ? (
                <button type="button" className={clase} aria-pressed={elegido === d.dia} aria-label={etiqueta}
                  aria-describedby={vistaDe === d.dia ? idVista : undefined} onClick={() => { cerrar(); elegir(d.dia); }}>
                  {contenido}
                </button>
              ) : (
                <Link className={clase} href={`/agenda?cuando=fecha&fecha=${d.dia}`} aria-label={etiqueta}
                  aria-describedby={vistaDe === d.dia ? idVista : undefined}>
                  {contenido}
                </Link>
              )}
              {vistaDe === d.dia && delDia.length > 0 && (
                <div className="semana-agenda__vista" id={idVista} role="tooltip">
                  <p className="semana-agenda__vista-fecha">{fmtLargo.format(fecha)}</p>
                  <ul>
                    {delDia.slice(0, MAX_VISTA_PREVIA).map((o) => (
                      <li key={o.evento}>
                        <span className="semana-agenda__vista-hora">
                          {o.inicio.slice(0, 10) === d.dia ? horaDeTarjeta(o.inicio, idioma) || t.semana.todoElDia : t.semana.enCurso}
                        </span>
                        <span>
                          <strong>{o.titulo}</strong>
                          {o.lugar && <small>{o.lugar}</small>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="semana-agenda__vista-pie">
                    {delDia.length > MAX_VISTA_PREVIA && `${formatear(t.semana.mas, { n: delDia.length - MAX_VISTA_PREVIA })} · `}
                    {t.semana.verTodas}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Las categorías con más actividades por venir, como en la portada de Agenda Cultural: un «sticker» con el
 * emoji de la categoría sobre un cuadrado de color, un poco torcido. Va sobre la franja azul oscura.
 */
export function CategoriasAgenda({ populares, categorias }: { populares: { id: string; eventos: number }[]; categorias: CategoriaAgenda[] }) {
  const { cultura: t } = useTextos();
  const mapa = new Map(categorias.map((k) => [k.id, k]));
  const items = populares.map((p) => ({ ...p, k: mapa.get(p.id) })).filter((p) => p.k);
  if (!items.length) return null;
  return (
    <ul className="categorias-agenda">
      {items.map(({ id, eventos, k }) => (
        <li key={id}>
          <Link className="categoria-agenda" href={`/agenda?categoria=${id}`}>
            <span className="categoria-agenda__sticker" aria-hidden="true">{emojiDeCategoria(id)}</span>
            <span className="categoria-agenda__texto">
              <strong>{k!.titulo}</strong>
              <small>{eventos === 1 ? t.categorias.unaPorVenir : formatear(t.categorias.porVenir, { n: eventos })}</small>
            </span>
            <Icono nombre="flecha" tamano={24} className="categoria-agenda__flecha" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
