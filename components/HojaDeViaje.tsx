"use client";

import { useEffect } from "react";

import { Icono } from "./Iconos";
import { formatear } from "@/lib/i18n/definir";
import { LOCALE, type Idioma } from "@/lib/i18n/config";
import type { comun } from "@/lib/i18n/textos/comun";
import type { planificador } from "@/lib/i18n/textos/planificador";
import { alertaDelDia } from "@/lib/clima";
import type { Momento, Plan } from "@/lib/planificador";
import { URL_TESELA, mapaDelDia, rangoDeFechas, type Teselas } from "@/lib/planificador-hoja";
import { LEJOS_METROS, distanciaTexto, duracionTexto, type Parada, type RecorridoAPie } from "@/lib/recorrido-a-pie";

type Textos = (typeof planificador)["es"];
type Cielo = (typeof comun)["es"]["clima"];

const ICONO_TIPO: Record<string, string> = {
  lugar: "ubicacion", experiencia: "estrella", recorrido: "caminata", sabor: "plato", escapada: "brujula", evento: "calendario", bus: "bus-linea",
};
const ICONO_MOMENTO: Record<Momento, string> = { manana: "sol", mediodia: "plato", tarde: "nube-sol", noche: "luna" };
/** Una ilustración por día, que va rotando (la portada ya lleva las empanadas y el mate con el bombo). */
/** Las ilustraciones, achicadas por el optimizador de imágenes del sitio (las originales pesan 300 kB). */
const achicada = (src: string, w: number) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;
const STICKERS_DIA = ["cristo-bendicente", "tamal-humita", "paisajes-tafi-cadillal", "locro", "ruinas-quilmes", "sanguche-milanesa", "empanadas"];

/**
 * La hoja de viaje: la visita armada para imprimir o guardar en PDF. En pantalla no se ve; al imprimir
 * es lo único de la página que sale (styles/hoja-viaje.css). Va al final de <body> (portal), fuera del
 * encabezado y el pie del sitio. Los enlaces quedan activos en el PDF; el QR abre la misma visita.
 */
export function HojaDeViaje({ plan, t, cielo, idioma, recorridos, enSitio, fechaLarga, qr, teselas }: {
  plan: Plan; t: Textos; cielo: Cielo; idioma: Idioma;
  recorridos: { paradas: Parada[]; aPie?: RecorridoAPie | null }[];
  enSitio: (url: string) => string;
  fechaLarga: (dia: string) => string;
  /** El código para abrir la visita en el celular: su dirección y el dibujo (SVG), si se pudo crear. */
  qr: { url: string; svg: string } | null;
  /** De dónde salen las calles del mapa de cada día (OpenStreetMap, o CARTO si no carga). */
  teselas: Teselas;
}) {
  const intl = LOCALE[idioma].intl;
  const rango = rangoDeFechas(plan.dias[0].fecha, plan.dias.at(-1)!.fecha, intl);
  const nActividades = plan.dias.reduce((n, d) => n + d.actividades.length, 0);

  // El PDF se guarda con el nombre de la pestaña: mientras se imprime, uno que diga qué es.
  useEffect(() => {
    let antes = "";
    const alImprimir = () => { antes = document.title; document.title = `${t.hoja.archivo} · ${rango}`; };
    const alTerminar = () => { if (antes) document.title = antes; antes = ""; };
    window.addEventListener("beforeprint", alImprimir);
    window.addEventListener("afterprint", alTerminar);
    return () => { window.removeEventListener("beforeprint", alImprimir); window.removeEventListener("afterprint", alTerminar); };
  }, [t.hoja.archivo, rango]);

  return (
    <article className="hoja" lang={idioma}>
      <header className="hoja__portada">
        <div className="hoja__portada-texto">
          {/* eslint-disable-next-line @next/next/no-img-element -- en la hoja impresa basta la imagen tal cual */}
          <img className="hoja__logo" src="/img/logo-smt-neg.png" alt="Municipalidad de San Miguel de Tucumán" width={910} height={297} />
          <p className="hoja__kicker">{t.hoja.kicker}</p>
          <h1>{plan.titulo}</h1>
          {plan.resumen && <p className="hoja__resumen">{plan.resumen}</p>}
          <ul className="hoja__datos">
            <li><Icono nombre="calendario" tamano={14} /> {rango}</li>
            <li>{plan.dias.length === 1 ? t.hoja.unDia : formatear(t.hoja.dias, { n: plan.dias.length })}</li>
            <li>{nActividades === 1 ? t.hoja.unaActividad : formatear(t.hoja.actividades, { n: nActividades })}</li>
            {plan.base && <li><Icono nombre="cama" tamano={14} /> {plan.base.nombre}</li>}
          </ul>
        </div>
        <div className="hoja__stickers" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- tamaño fijo: se espera a que cargue antes de imprimir */}
          <img className="hoja__sticker hoja__sticker--1" src={achicada("/stickers/empanadas.webp", 384)} alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element -- tamaño fijo: se espera a que cargue antes de imprimir */}
          <img className="hoja__sticker hoja__sticker--2" src={achicada("/stickers/mate-bombo.webp", 384)} alt="" />
        </div>
      </header>
      <p className="hoja__ia"><Icono nombre={plan.conIA ? "chispas" : "info"} tamano={14} /> {plan.conIA ? t.conIA : t.sinIA}</p>

      {plan.dias.map((d, i) => {
        const rd = recorridos[i];
        const paradas = rd?.paradas ?? [];
        const mapa = paradas.length ? mapaDelDia(paradas, rd.aPie?.trazado ?? undefined) : null;
        const total = paradas.filter((p) => !p.base).length;
        const alerta = alertaDelDia(d.clima);
        const metros = rd?.aPie?.tramos.reduce((x, y) => x + y.metros, 0) ?? 0;
        const minutos = rd?.aPie?.tramos.reduce((x, y) => x + y.minutos, 0) ?? 0;
        const vuelta = paradas.at(-1)?.base ? rd.aPie?.tramos.at(-1) : undefined;
        const sticker = STICKERS_DIA[i % STICKERS_DIA.length];
        return (
          <section key={d.fecha} className="hoja__dia">
            <header className="hoja__dia-cabecera">
              <span className="hoja__dia-numero" aria-hidden="true">{i + 1}</span>
              <div>
                <p className="hoja__dia-etiqueta">{formatear(t.dia, { n: i + 1 })}</p>
                <h2>{fechaLarga(d.fecha)}</h2>
                {d.titulo && <p className="hoja__dia-titulo">{d.titulo}</p>}
              </div>
              {d.clima && (
                <p className="hoja__clima">
                  <Icono nombre={d.clima.icono} tamano={22} />
                  <span>{formatear(t.climaDia, { cielo: cielo[d.clima.estado], min: d.clima.min, max: d.clima.max, lluvia: d.clima.lluvia })}</span>
                </p>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element -- tamaño fijo: se espera a que cargue antes de imprimir */}
              <img className="hoja__dia-sticker" src={achicada(`/stickers/${sticker}.webp`, 256)} alt="" />
            </header>
            {alerta && <p className="hoja__alerta"><Icono nombre={alerta === "lluvia" ? "lluvia" : "sol"} tamano={16} /> {alerta === "lluvia" ? t.hoja.lluvia : formatear(t.avisoCalor, { max: d.clima!.max })}</p>}

            {mapa && total > 0 && (
              <figure className="hoja__mapa">
                <svg viewBox={`0 0 ${mapa.ancho} ${mapa.alto}`} role="img" aria-label={formatear(t.mapaDe, { n: i + 1 })}>
                  <rect width={mapa.ancho} height={mapa.alto} fill="#EEF2F6" />
                  {mapa.teselas.map((x) => (
                    <image key={`${x.x}-${x.y}`} href={URL_TESELA[teselas](x)} x={x.izquierda} y={x.arriba} width={x.tamano + 0.5} height={x.tamano + 0.5} preserveAspectRatio="none" />
                  ))}
                  {mapa.camino && (
                    <>
                      <polyline points={mapa.camino} fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.9" />
                      <polyline points={mapa.camino} fill="none" stroke="#0066FF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"
                        strokeDasharray={mapa.recto ? "2 10" : undefined} />
                    </>
                  )}
                  {mapa.marcas.map((m) => (
                    <g key={`${m.base}-${m.numero}`} transform={`translate(${m.x} ${m.y})`} className={`hoja__marca${m.base ? " hoja__marca--base" : m.clase ? ` hoja__marca--${m.clase}` : ""}`}>
                      <circle r="14" />
                      {m.base
                        ? <path d="M0 -7 -8 0h2.5v7h4.5v-4.5h2v4.5h4.5v-7h2.5z" />
                        : <text dy="0.36em" textAnchor="middle">{m.numero}</text>}
                    </g>
                  ))}
                </svg>
                <figcaption>
                  <strong>{t.hoja.recorrido}</strong>
                  {rd.aPie && <span>{formatear(total === 1 ? t.resumenDiaUna : t.resumenDia, { paradas: total, dist: distanciaTexto(metros, intl), tiempo: duracionTexto(minutos) })}</span>}
                  {mapa.recto && total > 1 && <span>{t.hoja.esquemaRecto}</span>}
                  <span className="hoja__creditos">© OpenStreetMap{teselas === "carto" ? " · © CARTO" : ""}</span>
                </figcaption>
              </figure>
            )}

            {d.actividades.length ? (
              <ol className="hoja__actividades">
                {d.actividades.map((a, j) => {
                  const parada = paradas.find((p) => p.actividades.includes(j));
                  const primeraDelMomento = j === 0 || d.actividades[j - 1].momento !== a.momento;
                  const k = parada && parada.actividades[0] === j ? paradas.indexOf(parada) : -1;
                  const tramo = k > 0 ? rd.aPie?.tramos[k - 1] : undefined;
                  const desde = k > 0 ? (paradas[k - 1].base ? t.base.tuAlojamiento : paradas[k - 1].titulos.at(-1)!) : "";
                  const marca = !parada || total < 2 ? "" : parada.numero === 1 ? " hoja__numero--inicio" : parada.numero === total ? " hoja__numero--fin" : "";
                  return (
                    <li key={j} className={`hoja__actividad${primeraDelMomento ? " hoja__actividad--momento" : ""}`}>
                      <div className="hoja__momento">
                        {primeraDelMomento && <><Icono nombre={ICONO_MOMENTO[a.momento]} tamano={16} /> {t.momentos[a.momento]}</>}
                        {a.hora && <strong>{a.hora} h</strong>}
                      </div>
                      <div className="hoja__riel" aria-hidden="true">
                        {parada ? <span className={`hoja__numero${marca}`}>{parada.numero}</span> : <span className="hoja__punto" />}
                      </div>
                      <div className="hoja__contenido">
                        {tramo && (
                          <p className={`hoja__tramo${tramo.metros > LEJOS_METROS ? " hoja__tramo--lejos" : ""}`}>
                            <Icono nombre={tramo.metros > LEJOS_METROS ? "bus-linea" : "caminata"} tamano={13} />
                            {formatear(tramo.metros > LEJOS_METROS ? t.tramoLejos : t.tramoAPie, { tiempo: duracionTexto(tramo.minutos), dist: distanciaTexto(tramo.metros, intl), titulo: desde })}
                          </p>
                        )}
                        <div className={`hoja__tarjeta hoja__tarjeta--${a.tipo ?? "lugar"}`}>
                          <p className="hoja__tipo">
                            {a.tipo && <span><Icono nombre={ICONO_TIPO[a.tipo] ?? "estrella"} tamano={12} /> {t.tipos[a.tipo]}</span>}
                            {a.aireLibre && alerta && <span className="hoja__aire-libre">{t.aireLibre}</span>}
                          </p>
                          <h3>{a.url ? <a href={enSitio(a.url)}>{a.titulo}</a> : a.titulo}</h3>
                          {a.detalle && <p>{a.detalle}</p>}
                          {a.fueraDeHorario && <p className="hoja__horario"><Icono nombre="reloj" tamano={13} /> {formatear(t.hoja.fueraDeHorario, { horario: a.fueraDeHorario })}</p>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="hoja__libre">{t.sinActividades}</p>
            )}
            {vuelta && (
              <p className="hoja__vuelta">
                <Icono nombre={vuelta.metros > LEJOS_METROS ? "bus-linea" : "cama"} tamano={14} />
                {formatear(vuelta.metros > LEJOS_METROS ? t.base.vueltaLejos : t.base.vuelta, { tiempo: duracionTexto(vuelta.minutos), dist: distanciaTexto(vuelta.metros, intl) })}
              </p>
            )}
          </section>
        );
      })}

      <footer className="hoja__cierre">
        {plan.consejos.length > 0 && (
          <section className="hoja__consejos">
            <h2><Icono nombre="chispas" tamano={18} /> {t.consejos}</h2>
            <ul>{plan.consejos.map((c) => <li key={c}>{c}</li>)}</ul>
          </section>
        )}
        {plan.alojamientos && plan.alojamientos.length > 0 && (
          <section className="hoja__alojamientos">
            <h2><Icono nombre="cama" tamano={18} /> {t.alojarse.titulo}</h2>
            <ul>
              {plan.alojamientos.map((a) => (
                <li key={a.id}>
                  <strong>{a.nombre}</strong>
                  <span>
                    {t.alojarse.tipos[a.tipo]}{a.estrellas > 0 && ` · ${formatear(t.alojarse.estrellas, { n: a.estrellas })}`}
                    {" · "}
                    {a.metros < 1000 ? formatear(t.alojarse.metros, { m: a.metros }) : formatear(t.alojarse.km, { km: (a.metros / 1000).toLocaleString(intl, { maximumFractionDigits: 1 }) })}
                  </span>
                  {a.direccion && <span>{a.direccion}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="hoja__llevala">
          {qr ? (
            <>
              <span className="hoja__qr" dangerouslySetInnerHTML={{ __html: qr.svg }} />
              <div>
                <h2>{t.hoja.llevala}</h2>
                <p>{t.hoja.llevalaTexto}</p>
                <a href={qr.url}>{qr.url.replace(/^https?:\/\//, "")}</a>
              </div>
            </>
          ) : (
            <div>
              <h2>{t.hoja.llevala}</h2>
              <p>{formatear(t.hoja.sinCodigo, { url: enSitio("/planifica").replace(/^https?:\/\//, "") })}</p>
            </div>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element -- tamaño fijo: se espera a que cargue antes de imprimir */}
          <img className="hoja__llevala-sticker" src={achicada("/stickers/paisajes-tafi-cadillal.webp", 384)} alt="" />
        </section>
        <p className="hoja__firma">
          <span>{t.hoja.firma}</span>
          <span>{t.hoja.confirmar}</span>
        </p>
      </footer>
    </article>
  );
}
