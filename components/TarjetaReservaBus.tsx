"use client";

import { useId, useState } from "react";

import { touristPageCopy } from "@/lib/buses/tourist-copy";
import { validateTouristBookingForm, type TouristBookingFormErrors } from "@/lib/buses/tourist-bus";
import { formatear } from "@/lib/i18n/definir";
import { LOCALE, type Idioma } from "@/lib/i18n/config";
import { useTextos } from "./i18n/Idioma";

/**
 * La reserva del Bus Turístico dentro del chat de Migue.
 *
 * Migue propone la salida y la cantidad de personas (ya controladas contra los cupos del momento) y
 * esta tarjeta pide el resto: nombre, correo, teléfono y ciudad. Al confirmar, el NAVEGADOR manda la
 * reserva a la misma API del formulario de /bus-turistico (POST /api/tourist-bus/bookings): mismos
 * límites, mismo antiduplicado, misma reserva atómica y el mismo correo con el enlace para cancelar.
 *
 * Los datos de la persona viven solo en el estado de esta tarjeta: no se guardan en la charla
 * (sessionStorage) ni viajan a Migue. A Migue le llega solo el resultado, como un código.
 */

export type AccionReservaBus = {
  tipo: "reservar_bus";
  etiqueta: string;
  salida: number;
  personas: number;
  bicis: number;
  resumen: { titulo: string; fecha: string; hora: string; punto?: string | null; conBicis?: boolean };
};

/** "ok", "cancelada" o el código de error de la API de reservas (NO_CAPACITY, DUPLICATE…). */
export type ResultadoReserva = string;

const CAMPOS = ["fullName", "email", "phone", "originCity"] as const;
type Campo = (typeof CAMPOS)[number];

export function TarjetaReservaBus({ accion, idioma, alTerminar }: {
  accion: AccionReservaBus;
  idioma: Idioma;
  alTerminar: (resultado: ResultadoReserva, texto: string) => void;
}) {
  const t = useTextos().migue.reserva;
  // Los textos del formulario del bus existen en español e inglés (en portugués se usa el español, como en /bus-turistico).
  const copia = touristPageCopy[idioma === "en" ? "en" : "es"];
  const id = useId();
  const [datos, setDatos] = useState<Record<Campo, string>>({ fullName: "", email: "", phone: "", originCity: "" });
  const [errores, setErrores] = useState<TouristBookingFormErrors>({});
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  const { resumen } = accion;
  const fecha = new Intl.DateTimeFormat(LOCALE[idioma].intl, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${resumen.fecha}T12:00:00Z`));

  const formulario = () => ({
    departureId: String(accion.salida),
    peopleCount: String(accion.personas),
    municipalBikes: String(accion.bicis),
    ...datos,
  });

  const confirmar = async () => {
    if (enviando) return;
    setAviso("");
    const encontrados = validateTouristBookingForm(formulario(), { bikesEnabled: true });
    setErrores(encontrados);
    if (Object.keys(encontrados).length) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/tourist-bus/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formulario(), language: idioma === "en" ? "en" : "es" }),
      });
      const cuerpo = (await r.json().catch(() => ({}))) as { code?: string; fieldErrors?: TouristBookingFormErrors };
      if (r.status === 201) {
        alTerminar("ok", formatear(t.ok, { salida: `${resumen.titulo} (${fecha})` }));
        return;
      }
      const codigo = typeof cuerpo.code === "string" && cuerpo.code in copia.apiErrors ? cuerpo.code : "SERVER";
      // Un dato mal escrito se corrige en la misma tarjeta; lo demás la cierra con el motivo.
      if (codigo === "VALIDATION" || codigo === "RATE_LIMITED") {
        if (cuerpo.fieldErrors) setErrores(cuerpo.fieldErrors);
        setAviso(copia.apiErrors[codigo as keyof typeof copia.apiErrors]);
        return;
      }
      alTerminar(codigo, copia.apiErrors[codigo as keyof typeof copia.apiErrors]);
    } catch {
      setAviso(copia.apiErrors.SERVER);
    } finally {
      setEnviando(false);
    }
  };

  const etiquetas: Record<Campo, string> = { fullName: t.nombre, email: t.correo, phone: t.telefono, originCity: t.origen };
  const tipos: Record<Campo, { type: string; autoComplete: string; inputMode?: "email" | "tel" }> = {
    fullName: { type: "text", autoComplete: "name" },
    email: { type: "email", autoComplete: "email", inputMode: "email" },
    phone: { type: "tel", autoComplete: "tel", inputMode: "tel" },
    originCity: { type: "text", autoComplete: "address-level2" },
  };

  return (
    <form className="migue__tarjeta" aria-label={t.titulo} noValidate onSubmit={(e) => { e.preventDefault(); void confirmar(); }}>
      <p className="migue__tarjeta-titulo">{t.titulo}</p>
      <p><strong>{resumen.titulo}</strong></p>
      <ul className="migue__tarjeta-datos">
        <li>{formatear(t.cuando, { fecha, hora: resumen.hora })}</li>
        {resumen.punto && <li>{formatear(t.sale, { punto: resumen.punto })}</li>}
        <li>{formatear(t.personas, { n: accion.personas })}</li>
        {accion.bicis > 0 && <li>{formatear(t.bicis, { n: accion.bicis })}</li>}
      </ul>
      {CAMPOS.map((campo) => {
        const error = errores[campo] ? copia.fieldErrors[errores[campo]!] : "";
        return (
          <div className="migue__campo" key={campo}>
            <label htmlFor={`${id}-${campo}`}>{etiquetas[campo]}</label>
            <input
              id={`${id}-${campo}`}
              {...tipos[campo]}
              required
              maxLength={campo === "originCity" ? 120 : 160}
              value={datos[campo]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-${campo}-error` : undefined}
              onChange={(e) => setDatos((d) => ({ ...d, [campo]: e.target.value }))}
            />
            {error && <span className="migue__campo-error" id={`${id}-${campo}-error`}>{error}</span>}
          </div>
        );
      })}
      <p className="migue__aviso">{t.privacidad}</p>
      {aviso && <p className="migue__campo-error" role="alert">{aviso}</p>}
      <div className="migue__tarjeta-botones">
        <button type="submit" className="boton boton--primario" disabled={enviando}>{enviando ? t.enviando : t.confirmar}</button>
        <button type="button" className="boton boton--claro" disabled={enviando} onClick={() => alTerminar("cancelada", t.descartada)}>{t.ahoraNo}</button>
      </div>
    </form>
  );
}
