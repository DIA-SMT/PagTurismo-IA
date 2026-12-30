import type { Metadata } from "next";
import Image from "next/image";

import { AbrirMigue } from "@/components/AbrirMigue";
import { Carrusel } from "@/components/Carrusel";
import { HeroFotos } from "@/components/HeroFotos";
import { QueHacerHoy, type AccesoHoy } from "@/components/QueHacerHoy";
import { Vinculo as Link } from "@/components/i18n/Idioma";
import { Icono } from "@/components/Iconos";
import { Cabecera, Enlace, Marca } from "@/components/Ui";
import { getClima } from "@/lib/clima";
import { agendaConBus } from "@/lib/buses/agenda";
import { DIAS_AGENDA, datosDelBusParaMigue } from "@/lib/buses/migue";
import { BUS_TURISTICO } from "@/lib/contenido";
import { contenido, destacadosVigentes, agendaDestacada, ocurrenciasDeAgenda } from "@/lib/datos";
import { CategoriasAgenda, GrillaEventos, SemanaAgenda } from "@/components/cultura/Agenda";
import { TalleresPortada } from "@/components/cultura/TalleresPortada";
import { categoriasPopulares, filtrarAgenda, proximosDias, proximosEventos, type FiltrosAgenda } from "@/lib/cultura/agenda";
import { TALLERES } from "@/lib/cultura/datos-talleres";
import { CENTROS_CULTURALES, enOrden, museosCerrados, museosDe } from "@/lib/cultura/espacios";
import { diaDeSemana, diaLocal, formatearOcurrencia, nombreMes, partesDeFecha } from "@/lib/fechas";
import { LOCALE } from "@/lib/i18n/config";
import { formatear } from "@/lib/i18n/definir";
import { alternativas, rutaLocal, textosActuales } from "@/lib/i18n/servidor";
import type { Textos } from "@/lib/i18n/textos";
import { rutas } from "@/lib/rutas";
import type { Evento } from "@/lib/tipos";

export async function generateMetadata(): Promise<Metadata> {
  const t = await textosActuales();
  // absolute: el título del layout ya es el de la portada; sin esto la plantilla lo repite.
  return { title: { absolute: t.comun.sitio.tituloInicio }, alternates: await alternativas("/") };
}

/** Las próximas fechas del calendario anual, para cuando no hay eventos confirmados. */
function proximasFechasDelCalendario(eventos: Evento[], ahora: number, cuantas: number) {
  const [anio, mes, dia] = diaLocal(ahora).split("-").map(Number);
  return eventos
    .filter((e) => e.recurrente)
    .map((e) => {
      const r = e.recurrente!;
      const pasada = r.mes < mes || (r.mes === mes && (r.dia ?? 31) < dia);
      return { e, orden: (pasada ? anio + 1 : anio) * 10_000 + r.mes * 100 + (r.dia ?? 0) };
    })
    .sort((a, b) => a.orden - b.orden)
    .slice(0, cuantas)
    .map((x) => x.e);
}

export default async function Portada() {
  const [c, textosPagina, clima, buscarEn, bus] = await Promise.all([
    contenido(), textosActuales(), getClima(), rutaLocal("/que-hacer"), datosDelBusParaMigue(DIAS_AGENDA),
  ]);
  // Próximas salidas reales del Bus Turístico (con cupo), para la sección de recorridos.
  const salidasBus = (bus?.salidas ?? []).slice(0, 3).map((s) => ({
    ...s,
    nombre: bus?.circuitos.find((k) => k.slug === s.circuito)?.nombre ?? s.titulo,
    libres: Math.max(0, s.cupo - s.reservadas),
  }));
  const { comun: tc, portada: t } = textosPagina;
  const accesos = [
    { titulo: tc.nav.agenda, detalle: t.accesos.agendaDetalle, url: "/agenda", icono: "calendario" },
    { titulo: t.accesos.talleres, detalle: t.accesos.talleresDetalle, url: "/talleres", icono: "personas" },
    { titulo: t.accesos.bus, detalle: t.accesos.busDetalle, url: BUS_TURISTICO, icono: "bus-linea" },
    { titulo: t.accesos.turismo, detalle: t.accesos.turismoDetalle, url: "/descubri", icono: "brujula" },
  ];
  const ahora = Date.now();
  const sitio = c.sitio;
  const destacados = destacadosVigentes(c, ahora);
  const categorias = c.categorias;
  const agenda = agendaDestacada(c, ahora, 3);
  const eventosAgenda = ocurrenciasDeAgenda(c, ahora);
  // La semana, los conteos y las categorías cuentan lo mismo que /agenda: también las salidas del bus.
  const ocurrenciasAgenda = agendaConBus(eventosAgenda, bus, { idioma: c.idioma, nombreBus: textosPagina.buses.turistico.titulo });
  // Las tarjetas son primero para los eventos: las salidas ya tienen su sección más abajo y solo completan los tres lugares.
  const proximosAgenda = [
    ...proximosEventos(eventosAgenda, ahora, 3),
    ...proximosEventos(ocurrenciasAgenda.filter((o) => o.reserva), ahora, 3),
  ].slice(0, 3);
  const semanaAgenda = proximosDias(ocurrenciasAgenda, diaLocal(ahora));
  const categoriasConFechas = categoriasPopulares(ocurrenciasAgenda, ahora, 4);
  const calendario = agenda.length ? [] : proximasFechasDelCalendario(c.eventos, ahora, 3);
  const recorridos = c.recorridos;
  const circuitosBus = recorridos.filter((r) => r.modalidad === "bus");
  const itinerarios = recorridos.filter((r) => r.tipo === "itinerario");
  const experiencias = c.experiencias.filter((e) => e.modalidad !== "bus");
  const platos = c.platos;
  const escapadas = c.escapadas;
  const guias = c.guias;

  // ---- ¿Qué hacer hoy? Accesos con datos del día, para vecinos y para visitantes ----
  const th = t.hoy;
  const sinFiltros: FiltrosAgenda = { cuando: "hoy", fecha: "", q: "", rubro: "", lugar: "", area: "", gratis: false };
  const hoyEnAgenda = filtrarAgenda(ocurrenciasAgenda, sinFiltros, ahora).length;
  const gratisFinde = filtrarAgenda(ocurrenciasAgenda, { ...sinFiltros, cuando: "finde", gratis: true }, ahora).length;
  const diaHoy = diaDeSemana(ahora);
  const talleresDelDia = (dia: number) => TALLERES.talleres.reduce((n, x) => n + x.horarios.filter((h) => h.dia === dia).length, 0);
  const salidaBus = salidasBus[0];
  // Si hoy no hay nada, el próximo día de la semana que tenga actividades.
  const proximoDia = hoyEnAgenda ? undefined : semanaAgenda.find((d) => d.eventos > 0 && d.dia > diaLocal(ahora));
  const nombreDia = (dia: string) => new Intl.DateTimeFormat(LOCALE[c.idioma].intl, { weekday: "long", timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`));
  const accesoAgenda: AccesoHoy = {
    titulo: th.agendaTitulo, icono: "calendario", tono: 3,
    url: hoyEnAgenda ? "/agenda?cuando=hoy" : proximoDia ? `/agenda?cuando=fecha&fecha=${proximoDia.dia}` : "/agenda",
    detalle: hoyEnAgenda === 1 ? th.agendaUna : hoyEnAgenda ? formatear(th.agendaDetalle, { n: hoyEnAgenda })
      : proximoDia ? formatear(th.agendaProximo, { dia: nombreDia(proximoDia.dia), n: proximoDia.eventos }) : th.agendaNada,
  };
  const accesosHoy: Record<"vecino" | "turista", AccesoHoy[]> = {
    vecino: [
      accesoAgenda,
      {
        titulo: th.talleresTitulo, icono: "personas", tono: 0, url: `/talleres?dia=${diaHoy === 0 ? 1 : diaHoy}`,
        detalle: diaHoy === 0 ? formatear(th.talleresDomingo, { n: talleresDelDia(1) }) : formatear(th.talleresDetalle, { n: talleresDelDia(diaHoy) }),
      },
      {
        titulo: th.gratisTitulo, icono: "ticket", tono: 4, url: "/agenda?cuando=finde&gratis=1",
        detalle: gratisFinde ? formatear(th.gratisDetalle, { n: gratisFinde }) : th.gratisNada,
      },
      { titulo: th.museosTitulo, icono: "estatua", tono: 1, url: "/museos", detalle: museosCerrados(diaHoy) ? th.museosLunes : th.museosAbiertos },
    ],
    turista: [
      accesoAgenda,
      {
        titulo: th.busTitulo, icono: "bus-linea", tono: 0, url: BUS_TURISTICO,
        detalle: !salidaBus ? th.busSinSalidas
          : salidaBus.fecha === diaLocal(ahora) ? formatear(th.busHoy, { hora: salidaBus.hora.slice(0, 5) })
            : formatear(th.busProxima, { fecha: new Intl.DateTimeFormat(LOCALE[c.idioma].intl, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${salidaBus.fecha}T12:00:00Z`)) }),
      },
      { titulo: th.museosTitulo, icono: "estatua", tono: 1, url: "/museos", detalle: museosCerrados(diaHoy) ? th.museosLunes : th.museosAbiertos },
      { titulo: th.planificaTitulo, icono: "chispas", tono: 4, url: "/planifica", detalle: th.planificaDetalle },
    ],
  };

  // ---- Museos municipales y centros culturales (solo los publicados) ----
  const museosPortada = museosDe(c.lugares).municipales;
  const centrosPortada = enOrden(c.lugares, CENTROS_CULTURALES);
  const te = textosPagina.espacios;
  const columnasEspacios = [
    { titulo: tc.nav.museos, lugares: museosPortada, url: "/museos", ver: te.portada.verMuseos, icono: "estatua" },
    { titulo: tc.nav.centros, lugares: centrosPortada, url: "/centros-culturales", ver: te.portada.verCentros, icono: "personas" },
  ].filter((k) => k.lugares.length);

  return (
    <>
      {/* ---- Hero ---- */}
      <section className="hero" id="inicio" aria-labelledby="hero-titulo">
        <HeroFotos />
        <div className="hero__velo" />
        <div className="contenedor hero__interior">
          <div className="hero__texto">
            <p className="kicker hero__kicker">{sitio.hero.kicker}</p>
            <h1 id="hero-titulo">{sitio.hero.titulo} <span>{sitio.hero.tituloAcento}</span></h1>
            <p className="hero__bajada">{sitio.hero.bajada}</p>

            <form className="hero__buscador" action={buscarEn} method="get" role="search" aria-label={tc.encabezado.buscarEnPortal}>
              <label htmlFor="hero-buscar" className="visualmente-oculto">{t.hero.queQuieresHacer}</label>
              <Icono nombre="buscar" tamano={20} />
              <input id="hero-buscar" type="search" name="q" placeholder={t.hero.buscadorEjemplo} autoComplete="off" />
              <button type="submit" className="boton boton--primario">{tc.encabezado.buscar}</button>
            </form>

            <div className="hero__botones">
              <Link className="boton boton--primario" href="/agenda">
                <Icono nombre="calendario" tamano={18} /> {t.hero.verAgenda} <Icono nombre="flecha" tamano={18} />
              </Link>
              <Link className="boton boton--claro" href="/que-hacer">
                {t.hero.explorar}
              </Link>
            </div>
          </div>

          <div className="hero__migue">
            <AbrirMigue className="hero__burbuja"><strong>{t.hero.hola}</strong><span>{t.hero.migueLinea1}<br />{t.hero.migueLinea2}</span></AbrirMigue>
            <Image src="/migue/migue-presentando-palma-abierta.png" alt="" width={1315} height={1197} sizes="(max-width: 900px) 160px, 300px" loading="eager" />
          </div>

          <nav className="accesos" aria-label={t.accesos.etiqueta}>
            {accesos.map((a, i) => (
              <Enlace className={`acceso tono-${[3, 0, 4, 1][i]}`} href={a.url} key={a.titulo}>
                <span className="icono-pastel"><Icono nombre={a.icono} tamano={24} /></span>
                <span><strong>{a.titulo}</strong><small>{a.detalle}</small></span>
                <Icono nombre={a.url.startsWith("http") ? "externo" : "flecha"} tamano={18} />
              </Enlace>
            ))}
          </nav>
        </div>
      </section>

      {/* ---- ¿Qué hacer hoy? ---- */}
      <QueHacerHoy t={th} accesos={accesosHoy} />

      {/* ---- Agenda cultural, como en la portada de Agenda Cultural: próximos eventos, la semana y la franja de categorías ---- */}
      {proximosAgenda.length > 0 ? (
        <>
          <section className="bloque contenedor agenda-portada" id="agenda" aria-labelledby="agenda-titulo" data-modulo="cultura">
            <Cabecera id="agenda-titulo" kicker={textosPagina.cultura.portada.kicker} titulo={textosPagina.cultura.portada.titulo}
              enlace={{ texto: textosPagina.cultura.portada.verAgenda, url: "/agenda" }} />
            <GrillaEventos ocurrencias={proximosAgenda} categorias={c.categoriasAgenda} />
            <SemanaAgenda dias={semanaAgenda} categorias={c.categoriasAgenda} ocurrencias={ocurrenciasAgenda} />
          </section>
          {categoriasConFechas.length > 0 && (
            <section className="franja-categorias" aria-labelledby="categorias-titulo" data-modulo="cultura">
              <div className="contenedor">
                <Cabecera id="categorias-titulo" kicker={textosPagina.cultura.categorias.kicker} titulo={textosPagina.cultura.categorias.titulo} />
                <CategoriasAgenda populares={categoriasConFechas} categorias={c.categoriasAgenda} />
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="bloque contenedor" id="agenda" aria-labelledby="agenda-titulo">
          <Cabecera id="agenda-titulo" kicker={tc.nav.agenda} titulo={agenda.length ? t.agenda.tituloSemana : t.agenda.tituloCalendario}
            bajada={agenda.length ? t.agenda.bajadaSemana : t.agenda.bajadaCalendario}
            enlace={{ texto: t.agenda.verCompleta, url: "/agenda" }} />
          <ul className="agenda">
            {agenda.map((o) => {
              const { dia, mes } = partesDeFecha(o.inicio, c.idioma);
              return (
                <li key={`${o.evento}-${o.inicio}`}>
                  <Link className="evento evento--enlace" href={rutas.evento(o.evento)}>
                    <div className="evento__fecha" aria-hidden="true">
                      <span className="evento__mes">{mes}</span>
                      <span className="evento__dia">{dia}</span>
                    </div>
                    <h3>{o.datos.titulo}</h3>
                    {o.enCurso && <Marca tipo="exito">{t.agenda.enCurso}</Marca>}
                    <p className="evento__cuando">{formatearOcurrencia(o, c.idioma)}</p>
                    {(o.sede || o.datos.sede) && <p className="evento__lugar"><Icono nombre="ubicacion" tamano={15} />{o.sede || o.datos.sede}</p>}
                  </Link>
                </li>
              );
            })}
            {calendario.map((e) => {
              const r = e.recurrente!;
              const mes = nombreMes(r.mes, c.idioma);
              return (
                <li key={e.slug}>
                  <Link className="evento evento--enlace" href={rutas.evento(e.slug)}>
                    <div className={`evento__fecha${r.dia ? "" : " evento__fecha--mes"}`} aria-hidden="true">
                      <span className="evento__mes">{mes.slice(0, 3).toUpperCase()}</span>
                      {r.dia && <span className="evento__dia">{r.dia}</span>}
                    </div>
                    <h3>
                      <span className="visualmente-oculto">
                        {r.dia ? formatear(t.agenda.cadaDia, { dia: r.dia, mes }) : formatear(t.agenda.cadaMes, { mes })}
                      </span>
                      {e.titulo}
                    </h3>
                    {e.fueraDeLaCiudad && <Marca tipo="alerta">{tc.ui.fueraDeLaCiudad}</Marca>}
                    <p className="evento__lugar"><Icono nombre="ubicacion" tamano={15} />{e.fueraDeLaCiudad ? e.localidad || e.sede : e.sede}</p>
                    <p>{e.resumen}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
  
      )}

      {/* ---- Talleres en los centros culturales ---- */}
      <TalleresPortada t={textosPagina.talleres} ahora={ahora} />

      {/* ---- Museos y centros culturales ---- */}
      {columnasEspacios.length > 0 && (
        <section className="bloque contenedor espacios-portada" id="espacios" aria-labelledby="espacios-titulo" data-modulo="cultura">
          <Cabecera id="espacios-titulo" kicker={te.portada.kicker} titulo={te.portada.titulo} bajada={te.portada.bajada} />
          <div className="espacios-portada__columnas">
            {columnasEspacios.map((k, i) => (
              <div key={k.url} className={`espacios-portada__columna tono-${[1, 0][i]}`}>
                <h3><span className="icono-pastel"><Icono nombre={k.icono} tamano={22} /></span> {k.titulo}</h3>
                <ul>
                  {k.lugares.map((l) => (
                    <li key={l.slug}>
                      <Link href={rutas.lugar(l.slug)}><strong>{l.titulo}</strong>{l.direccion && <small>{l.direccion}</small>}</Link>
                    </li>
                  ))}
                </ul>
                <Link className="enlace-flecha" href={k.url}>{k.ver} <Icono nombre="flecha" tamano={16} /></Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---- Bus Turístico y recorridos ---- */}
      <section className="recorridos" id="recorridos" aria-labelledby="recorridos-titulo">
        <div className="contenedor">
          <div className="recorridos__grilla">
            <div className="recorridos__texto">
              <p className="kicker">{t.recorridos.kicker}</p>
              <h2 id="recorridos-titulo">{t.recorridos.titulo}</h2>
              <p>{t.recorridos.bajada}</p>
              <ul className="datos-bus">
                <li><Icono nombre="bus-linea" tamano={16} /> {t.recorridos.bus}</li>
                <li><Icono nombre="reloj" tamano={16} /> {t.recorridos.duracion}</li>
                <li><Icono nombre="brujula" tamano={16} /> {formatear(circuitosBus.length === 1 ? t.recorridos.circuito : t.recorridos.circuitos, { n: circuitosBus.length })}</li>
                <li><Icono nombre="ticket" tamano={16} /> {t.recorridos.gratuito}</li>
              </ul>
              <div className="inscripcion">
                <h3>{salidasBus.length ? textosPagina.buses.proximasSalidas : t.recorridos.salidasTitulo}</h3>
                {salidasBus.length ? (
                  <ul className="salidas-portada">
                    {salidasBus.map((s) => (
                      <li key={`${s.circuito}-${s.fecha}-${s.hora}`}>
                        <strong>{s.nombre}</strong>
                        <span>{new Intl.DateTimeFormat(LOCALE[c.idioma].intl, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${s.fecha}T12:00:00Z`))} · {s.hora.slice(0, 5)}</span>
                        <span className={`estado estado--${s.libres === 0 ? "mal" : s.libres <= 3 ? "medio" : "ok"}`}>
                          {s.libres === 0 ? textosPagina.buses.completa : s.libres === 1 ? textosPagina.buses.ultimoLugar : formatear(textosPagina.buses.lugares, { n: s.libres })}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t.recorridos.salidasTexto}</p>
                )}
                <Enlace className="boton boton--amarillo" href={BUS_TURISTICO}>
                  <Icono nombre="bus-linea" tamano={18} /> {t.recorridos.reservar} <Icono nombre="flecha" tamano={16} />
                </Enlace>
              </div>
            </div>

            <div className="circuitos">
              <ol className="circuitos__lista">
                {circuitosBus.map((r, i) => (
                  <li key={r.slug}>
                    <Link className="circuito-enlace" href={rutas.recorrido(r.slug)}>
                      <span className="circuitos__numero">{i + 1}</span>
                      <span>
                        <strong>{r.titulo}</strong>
                        <small>{r.resumen} · {formatear(r.paradas.length === 1 ? t.recorridos.parada : t.recorridos.paradas, { n: r.paradas.length })}</small>
                      </span>
                      <Icono nombre="flecha" tamano={18} />
                    </Link>
                  </li>
                ))}
              </ol>
              <Link className="cabecera__enlace circuitos__todos" href="/recorridos">
                {tc.pie.enlaces.todosLosRecorridos} <Icono nombre="flecha" tamano={18} />
              </Link>
            </div>
          </div>

          {experiencias.length > 0 && (
            <ul className="experiencias" aria-label={t.recorridos.otrasExperiencias}>
              {experiencias.slice(0, 3).map((e) => (
                <li key={e.slug}>
                  <Link className="experiencia" href={rutas.experiencia(e.slug)}>
                    <span className="experiencia__icono"><Icono nombre={e.modalidad === "a-pie" ? "caminata" : "hoja-linea"} tamano={24} /></span>
                    <div>
                      <h3>{e.titulo} <Icono nombre="flecha" tamano={15} /></h3>
                      <p>{e.resumen}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* ---- Destacados ---- */}
      {destacados.length > 0 && (
        <section className="bloque contenedor" aria-labelledby="destacados-titulo">
          <Cabecera id="destacados-titulo" kicker={t.destacados.kicker} titulo={t.destacados.titulo} bajada={t.destacados.bajada} />
          <div className="destacados">
            {destacados.slice(0, 3).map((d) => (
              <Enlace className="tarjeta" href={d.url} key={d.slug}>
                <div className="tarjeta__foto"><Image src={d.imagen.src} alt="" fill sizes="(max-width: 900px) 100vw, 33vw" /></div>
                <div className="tarjeta__cuerpo">
                  <span className="etiqueta">{d.etiqueta}</span>
                  <h3>{d.titulo}</h3>
                  <p>{d.detalle}</p>
                  <span className="tarjeta__mas" aria-hidden="true">{t.destacados.verMas} <Icono nombre="flecha" tamano={18} /></span>
                </div>
              </Enlace>
            ))}
          </div>
        </section>
      )}

      {/* ---- Turismo: de acá para abajo, lo que necesita quien viene de visita ---- */}
      <div className="contenedor franja-turismo" id="turismo">
        <p className="kicker">{t.turismoBloque.kicker}</p>
        <h2>{t.turismoBloque.titulo}</h2>
        <p>{t.turismoBloque.bajada}</p>
        <Link className="boton boton--claro" href="/descubri">{tc.subnav.general.titulo} <Icono nombre="flecha" tamano={18} /></Link>
      </div>

      {/* ---- Qué hacer ---- */}
      <section className="bloque contenedor" id="que-hacer" aria-labelledby="que-hacer-titulo">
        <Cabecera id="que-hacer-titulo" kicker={tc.nav.queHacer} titulo={t.temas.titulo} bajada={t.temas.bajada}
          enlace={{ texto: t.temas.verCatalogo, url: "/que-hacer" }} />
        <Carrusel etiqueta={t.temas.carrusel}>
          {categorias.map((c) => (
            <li key={c.id}>
              <Link className={`lugar${c.tono !== undefined ? ` tono-${c.tono}` : ""}`} href={rutas.categoria(c.id)}>
                <div className={`lugar__media lugar__media--${c.tono === undefined ? "foto" : "sticker"}`}>
                  <Image src={c.imagen} alt="" fill sizes="(max-width: 600px) 80vw, (max-width: 1150px) 40vw, 25vw" />
                </div>
                <h3>{c.titulo} <Icono nombre="flecha" tamano={18} /></h3>
                <p>{c.detalle}</p>
              </Link>
            </li>
          ))}
        </Carrusel>
      </section>

      {/* ---- Itinerarios ---- */}
      {itinerarios.length > 0 && (
        <section className="bloque contenedor" aria-labelledby="tiempo-titulo">
          <Cabecera id="tiempo-titulo" kicker={t.itinerarios.kicker} titulo={t.itinerarios.titulo}
            bajada={t.itinerarios.bajada} enlace={{ texto: tc.nav.descubri, url: "/descubri" }} />
          <ul className="itinerarios">
            {itinerarios.map((r) => (
              <li key={r.slug}>
                <Link className="itinerario" href={rutas.recorrido(r.slug)}>
                  <span className="itinerario__duracion">{r.duracion}</span>
                  <strong>{r.titulo}</strong>
                  <span>{r.resumen}</span>
                  {r.estado === "borrador" && <Marca tipo="borrador">{tc.ui.borrador}</Marca>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Sabores ---- */}
      <section className="bloque contenedor" id="sabores" aria-labelledby="sabores-titulo">
        <Cabecera id="sabores-titulo" kicker={t.sabores.kicker} titulo={tc.pie.enlaces.sabores}
          bajada={t.sabores.bajada} enlace={{ texto: t.sabores.mas, url: "/sabores" }} />
        <ul className="sabores">
          {platos.map((s) => (
            <li key={s.slug}>
              <article className={`sabor tono-${s.tono}`}>
                <div className="sabor__imagen"><Image src={s.imagen.src} alt={s.imagen.alt} fill sizes="(max-width: 1024px) 45vw, 22vw" /></div>
                <div className="sabor__texto">
                  <h3>{s.titulo}</h3>
                  <p>{s.detalle}</p>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </section>

      {/* ---- Planificá ---- */}
      <section className="bloque contenedor" id="antes-de-llegar" aria-labelledby="antes-titulo">
        <Cabecera id="antes-titulo" kicker={tc.nav.planifica} titulo={t.planifica.titulo}
          bajada={t.planifica.bajada} enlace={{ texto: t.planifica.todasLasGuias, url: "/planifica" }} />
        <div className="antes">
          <div className="clima-tarjeta">
            <p className="kicker">{t.planifica.climaAhora}</p>
            {clima ? (
              <>
                <div className="clima-tarjeta__ahora">
                  <Icono nombre={clima.icono} tamano={56} />
                  <span className="clima-tarjeta__grados">{clima.temperatura}°C</span>
                </div>
                <span className="clima-tarjeta__estado">{formatear(tc.clima.enLaCiudad, { descripcion: tc.clima[clima.estado] })}</span>
              </>
            ) : (
              <div className="clima-tarjeta__ahora"><Icono nombre="nube-sol" tamano={56} /></div>
            )}
            <p>{t.planifica.climaTexto}</p>
            {clima && <small>{t.planifica.datosDe} <a href="https://open-meteo.com/" rel="noopener" target="_blank">Open-Meteo</a></small>}
          </div>
          <ul className="datos">
            {guias.filter((g) => g.estado === "publicado").slice(0, 4).map((g, i) => (
              <li key={g.slug}>
                <Link className={`dato dato--enlace tono-${[1, 3, 0, 2][i]}`} href={rutas.guia(g.slug)}>
                  <span className="icono-pastel"><Icono nombre={g.icono} tamano={24} /></span>
                  <div>
                    <h3>{g.titulo}</h3>
                    <p>{g.resumen}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---- Escapadas ---- */}
      {escapadas.length > 0 && (
        <section className="bloque contenedor" id="escapadas" aria-labelledby="escapadas-titulo">
          <Cabecera id="escapadas-titulo" kicker={t.escapadas.kicker} titulo={t.escapadas.titulo}
            bajada={t.escapadas.bajada} enlace={{ texto: t.escapadas.ver, url: "/escapadas" }} />
          <ul className="escapadas">
            {escapadas.map((e) => (
              <li key={e.slug}>
                <article className={`escapada tono-${e.tono}`}>
                  <div className="escapada__imagen"><Image src={e.imagen.src} alt={e.imagen.alt} fill sizes="144px" /></div>
                  <div>
                    {e.distancia && <span className="escapada__distancia"><Icono nombre="ubicacion" tamano={14} />{formatear(t.escapadas.distancia, { distancia: e.distancia })}</span>}
                    <h3>{e.titulo}</h3>
                    <p>{e.detalle}</p>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Contacto ---- */}
      <section className="bloque contenedor contacto" id="contacto" aria-labelledby="contacto-titulo">
        <div className="oficina">
          <p className="kicker">{t.contacto.kicker}</p>
          <h2 id="contacto-titulo">{t.contacto.titulo}</h2>
          <p>{formatear(t.contacto.texto, { area: sitio.turismo.area })}</p>
          <ul className="oficina__datos">
            <li><span className="icono-pastel"><Icono nombre="ubicacion" tamano={20} /></span>{sitio.turismo.domicilio}</li>
            <li><span className="icono-pastel"><Icono nombre="correo" tamano={20} /></span><a href={`mailto:${sitio.turismo.email}`}>{sitio.turismo.email}</a></li>
            {sitio.turismo.atencion && <li><span className="icono-pastel"><Icono nombre="reloj" tamano={20} /></span>{sitio.turismo.atencion}</li>}
          </ul>
          <div className="oficina__acciones">
            <a className="boton boton--primario" href={`mailto:${sitio.turismo.email}`}>{t.contacto.escribinos} <Icono nombre="flecha" tamano={18} /></a>
            <div className="oficina__redes">
              {sitio.redes.map((red) => (
                <a key={red.url} href={red.url} rel="noopener" target="_blank" aria-label={formatear(tc.pie.redDeLaMunicipalidad, { red: red.titulo })}>
                  <Icono nombre={red.icono} tamano={20} />
                </a>
              ))}
            </div>
          </div>
        </div>

        <Enlace className="mapa" href="/mapa">
          <div className="mapa__plano" aria-hidden="true">
            <span className="mapa__parque" />
            <span className="mapa__pin"><Icono nombre="ubicacion" tamano={40} /><span>San Miguel de Tucumán</span></span>
          </div>
          <div className="mapa__pie">
            <div>
              <h2>{tc.pie.enlaces.mapa}</h2>
              <p>{t.contacto.mapaTexto}</p>
            </div>
            <Icono nombre="flecha" tamano={22} />
          </div>
        </Enlace>
      </section>
    </>
  );
}
