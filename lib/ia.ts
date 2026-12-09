/**
 * Conversación con el modelo de IA del portal (OpenRouter, la misma cuenta del planificador y del bus). Solo
 * servidor: la clave nunca llega al navegador. Recibe `fetch` para poder probarse sin red.
 */

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/**
 * Modelos de OpenRouter, en orden de preferencia. Si uno deja de existir o no responde, se prueba el siguiente:
 * en diciembre de 2026 OpenRouter dio de baja google/gemini-2.5-flash (respondía 404) y el planificador quedó
 * armando visitas sin IA sin que se notara. Claude Haiku 5.5 es el más barato que, con el catálogo real, arma
 * bien la visita sin agregar datos que no están (≈ US$ 0,003 por visita). Se cambia con las variables de cada
 * uso (PLANIFICADOR_MODELO, PANEL_IA_MODELO, OPENROUTER_TRANSLATE_MODEL), que se prueban primero.
 */
export const MODELOS_IA = ["anthropic/claude-haiku-5.5", "google/gemini-3.5-flash"] as const;
export const MODELO_IA: string = MODELOS_IA[0];

/** Los modelos a probar, en orden: los configurados y después los de siempre, sin repetir. */
export function modelosAProbar(...configurados: (string | null | undefined)[]): string[] {
  return [...new Set([...configurados.map((m) => m?.trim()).filter((m): m is string => !!m), ...MODELOS_IA])];
}

export type MensajeModelo = { role: "system" | "user" | "assistant"; content: string };

export function iaConfigurada(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.OPENROUTER_API_KEY);
}

type OpcionesPedido = {
  modelos: string[]; titulo: string; fetch?: typeof fetch; env?: Record<string, string | undefined>; esperaMs?: number;
  /** Recibe el modelo que respondió (para contarlo en el panel). */
  alResponder?: (modelo: string) => void;
};

/**
 * Manda el pedido al primer modelo que responda con texto y lo devuelve; null si no hay clave o ninguno sirvió.
 * Con un error del modelo (404 si ya no existe, 5xx, sin texto) prueba el siguiente; con la clave rechazada
 * (401/402) o si tarda demasiado, corta: otro modelo no lo arregla y la persona está esperando.
 * El razonamiento va en «bajo»: los modelos que razonan gastaban todo el límite de tokens pensando.
 */
export async function pedirOpenRouter(cuerpo: Record<string, unknown>, o: OpcionesPedido): Promise<string | null> {
  const env = o.env ?? process.env;
  if (!env.OPENROUTER_API_KEY) return null;
  for (const modelo of o.modelos) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), o.esperaMs ?? 45_000);
    try {
      const r = await (o.fetch ?? fetch)(OPENROUTER_URL, {
        method: "POST",
        signal: control.signal,
        headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": o.titulo },
        body: JSON.stringify({ model: modelo, reasoning: { effort: "low" }, ...cuerpo }),
      });
      if (!r.ok) {
        console.error(`${o.titulo}: ${modelo} respondió ${r.status}.`);
        if (r.status === 401 || r.status === 402) return null;
        continue;
      }
      const datos = (await r.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
      const texto = datos.choices?.[0]?.message?.content?.trim();
      if (texto) {
        o.alResponder?.(modelo);
        return texto;
      }
      console.error(`${o.titulo}: ${modelo} no devolvió texto (${datos.choices?.[0]?.finish_reason ?? "sin motivo"}).`);
    } catch (e) {
      console.error(`${o.titulo}: ${modelo} no respondió.`, e instanceof Error ? e.message : e);
      if (control.signal.aborted) return null;
    } finally {
      clearTimeout(reloj);
    }
  }
  return null;
}

/** Devuelve la respuesta del modelo, o null si no hay clave o no respondió bien. */
export async function conversar(
  mensajes: MensajeModelo[],
  opciones: { modelo?: string; maxTokens?: number; temperatura?: number; titulo?: string; fetch?: typeof fetch; env?: Record<string, string | undefined>; esperaMs?: number } = {},
): Promise<string | null> {
  return pedirOpenRouter(
    { messages: mensajes, temperature: opciones.temperatura ?? 0.3, max_tokens: opciones.maxTokens ?? 2500 },
    { modelos: modelosAProbar(opciones.modelo), titulo: opciones.titulo ?? "Turismo SMT", fetch: opciones.fetch, env: opciones.env, esperaMs: opciones.esperaMs },
  );
}
