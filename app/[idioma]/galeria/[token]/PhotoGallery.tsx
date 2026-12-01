'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { Check, ChevronLeft, ChevronRight, Download, Home, Images, X } from '@/components/buses/iconos'
import styles from './gallery.module.css'

interface Foto { id: string; name: string; thumb_url: string; view_url: string; download_url: string }
interface GalleryData {
  title: string
  tour_date: string
  description: string | null
  expires_at: string
  photos: Foto[]
}

const CADA = 5000

/**
 * Book de fotos de una salida del Bus Turístico (el QR que reciben los pasajeros). Las fotos pasan solas, grandes,
 * como un carrusel (con flechas, deslizando o con el teclado); abajo, las miniaturas para saltar a una. «Descargar
 * fotos» abre todas en miniatura para elegir cuáles bajar: una sola baja directo, varias en un .zip.
 *
 * Para que cargue rápido solo se piden en grande la foto que se ve y las de al lado; el resto, en miniatura.
 */
export default function PhotoGallery({ token }: { token: string }) {
  const [data, setData] = useState<GalleryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actual, setActual] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [elegir, setElegir] = useState(false)
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const toque = useRef<number | null>(null)
  const tira = useRef<HTMLOListElement>(null)

  useEffect(() => {
    fetch(`/api/photo-books/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'No se pudo abrir el book.')
        setData(result.data)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'No se pudo abrir el book.'))
      .finally(() => setLoading(false))
  }, [token])

  const total = data?.photos.length ?? 0
  const ir = useCallback((i: number) => { if (total) setActual(((i % total) + total) % total) }, [total])

  // Pasa sola, salvo pausa, el selector abierto o «menos movimiento» en el sistema.
  useEffect(() => {
    if (total < 2 || pausado || elegir || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const reloj = window.setTimeout(() => ir(actual + 1), CADA)
    return () => window.clearTimeout(reloj)
  }, [actual, total, pausado, elegir, ir])

  // La miniatura de la foto actual, a la vista en la tira.
  useEffect(() => {
    tira.current?.children[actual]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [actual])

  // Teclado: flechas para pasar, Escape para cerrar el selector.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (elegir) { if (e.key === 'Escape') setElegir(false); return }
      if (e.key === 'ArrowRight') ir(actual + 1)
      if (e.key === 'ArrowLeft') ir(actual - 1)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [actual, elegir, ir])

  if (loading) return <div className={styles.state}><span className="spinner" /> Cargando fotos...</div>
  if (error || !data) {
    return <div className={styles.state}><h1>Book no disponible</h1><p>{error}</p><p>El enlace puede haber vencido. Los books se conservan durante 7 días.</p></div>
  }

  const fotos = data.photos
  const foto = fotos[actual]
  // Solo la actual y las de al lado van en grande (precargadas); el resto no se pide.
  const cerca = (i: number) => total > 0 && [actual, (actual + 1) % total, (actual - 1 + total) % total].includes(i)
  const fecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' }).format(new Date(`${data.tour_date}T12:00:00`))
  const vence = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' }).format(new Date(data.expires_at))
  const alternar = (id: string) => setElegidas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const lista = fotos.filter((f) => elegidas.has(f.id))
  const enlaceDescarga = lista.length === 1
    ? lista[0].download_url
    : `/api/photo-books/${encodeURIComponent(token)}/zip?ids=${lista.map((f) => f.id).join(',')}`

  return (
    <div className={styles.page}>
      <nav className={styles.topNav} aria-label="Navegación de la galería">
        <a href="/galeria"><ChevronLeft size={17} /> Volver a la galería</a>
        <a href="/"><Home size={16} /> Ir al inicio</a>
      </nav>

      <section
        className={styles.carrusel}
        aria-roledescription="carrusel"
        aria-label={`Fotos del recorrido: ${data.title}`}
        onMouseEnter={() => setPausado(true)}
        onMouseLeave={() => setPausado(false)}
        onTouchStart={(e) => { toque.current = e.touches[0].clientX }}
        onTouchEnd={(e) => {
          if (toque.current === null) return
          const dx = e.changedTouches[0].clientX - toque.current
          if (Math.abs(dx) > 40) ir(actual + (dx < 0 ? 1 : -1))
          toque.current = null
        }}
      >
        {fotos.map((f, i) => (
          <div key={f.id} className={`${styles.diapositiva} ${i === actual ? styles.diapositivaActiva : ''}`}
            role="group" aria-roledescription="foto" aria-label={`Foto ${i + 1} de ${total}`} aria-hidden={i !== actual}>
            {/* Fondo: la miniatura desenfocada, para que una foto vertical no deje franjas vacías. */}
            <div className={styles.diapositivaFondo} style={{ backgroundImage: `url("${f.thumb_url}")` }} />
            {cerca(i) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.view_url} alt={`Foto ${i + 1} del recorrido`} decoding="async" fetchPriority={i === actual ? 'high' : 'low'} />
            )}
          </div>
        ))}
        <div className={styles.sombra} aria-hidden="true" />

        <div className={styles.datos}>
          <p className={styles.eyebrow}>Recuerdos del Bus Turístico</p>
          <h1>{data.title}</h1>
          <p>{fecha}</p>
          {data.description ? <p className={styles.description}>{data.description}</p> : null}
          <div className={styles.acciones}>
            <button type="button" className={styles.botonPrincipal} onClick={() => { setElegidas(new Set(foto ? [foto.id] : [])); setElegir(true) }}>
              <Download size={18} /> Descargar fotos
            </button>
            <span className={styles.expiry}>Disponible hasta el {vence}</span>
          </div>
        </div>

        {total > 1 && (
          <>
            <button type="button" className={`${styles.flecha} ${styles.flechaIzq}`} onClick={() => ir(actual - 1)} aria-label="Foto anterior"><ChevronLeft size={26} /></button>
            <button type="button" className={`${styles.flecha} ${styles.flechaDer}`} onClick={() => ir(actual + 1)} aria-label="Foto siguiente"><ChevronRight size={26} /></button>
            <p className={styles.contador} aria-live="polite">{actual + 1} / {total}</p>
          </>
        )}
      </section>

      {total > 1 && (
        <ol className={styles.tira} ref={tira} aria-label="Todas las fotos">
          {fotos.map((f, i) => (
            <li key={f.id}>
              <button type="button" onClick={() => ir(i)} aria-label={`Ver la foto ${i + 1}`} aria-current={i === actual ? 'true' : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.thumb_url} alt="" loading="lazy" decoding="async" />
              </button>
            </li>
          ))}
        </ol>
      )}

      <footer className={styles.footer}>
        <Images size={16} />
        Municipalidad de San Miguel de Tucumán
      </footer>

      {elegir && (
        <div className={styles.selectorFondo} onClick={(e) => e.target === e.currentTarget && setElegir(false)}>
          <section className={styles.selector} role="dialog" aria-modal="true" aria-labelledby="elegir-titulo">
            <header className={styles.selectorCabecera}>
              <div>
                <h2 id="elegir-titulo">Elegí las fotos para descargar</h2>
                <p>Tocá las que quieras. Una sola se baja tal cual; varias, juntas en un .zip.</p>
              </div>
              <button type="button" className={styles.cerrar} onClick={() => setElegir(false)} aria-label="Cerrar"><X size={20} /></button>
            </header>
            <div className={styles.selectorAtajos}>
              <button type="button" onClick={() => setElegidas(new Set(fotos.map((f) => f.id)))}>Elegir todas</button>
              <button type="button" onClick={() => setElegidas(new Set())} disabled={!elegidas.size}>Ninguna</button>
            </div>
            <ul className={styles.selectorGrilla}>
              {fotos.map((f, i) => {
                const marcada = elegidas.has(f.id)
                return (
                  <li key={f.id}>
                    <button type="button" className={marcada ? styles.marcada : ''} onClick={() => alternar(f.id)} aria-pressed={marcada} aria-label={`Foto ${i + 1}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.thumb_url} alt="" loading="lazy" decoding="async" />
                      <span className={styles.tilde} aria-hidden="true">{marcada ? <Check size={16} /> : null}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <footer className={styles.selectorPie}>
              <span>{lista.length ? `${lista.length} ${lista.length === 1 ? 'foto elegida' : 'fotos elegidas'}` : 'Ninguna foto elegida'}</span>
              {lista.length ? (
                <a className={styles.botonPrincipal} href={enlaceDescarga} download onClick={() => window.setTimeout(() => setElegir(false), 300)}>
                  <Download size={18} /> {lista.length === 1 ? 'Descargar la foto' : `Descargar ${lista.length} fotos (.zip)`}
                </a>
              ) : (
                <button type="button" className={styles.botonPrincipal} disabled><Download size={18} /> Descargar</button>
              )}
            </footer>
          </section>
        </div>
      )}
    </div>
  )
}
