/**
 * El chat de Migue en el sitio: botones con filtros, agendar un evento y la tarjeta para reservar el Bus
 * Turístico. Las respuestas de Migue se simulan (el servidor de pruebas apunta a http://migue.e2e.test);
 * la reserva es real, contra la base local de pruebas.
 */
import { expect, test, type Page, type Request } from "@playwright/test";

import { salidas } from "./ayudas";

test.describe.configure({ mode: "serial" });

const CHAT = "http://migue.e2e.test/api/turismo/chat";

/** Simula a Migue: cada pedido recibe la respuesta siguiente; devuelve los cuerpos que mandó el sitio. */
async function simularMigue(page: Page, respuestas: object[]) {
  const pedidos: Record<string, unknown>[] = [];
  let i = 0;
  await page.route(CHAT, async (ruta) => {
    if (ruta.request().method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: cors });
    pedidos.push(JSON.parse(ruta.request().postData() || "{}"));
    const r = respuestas[Math.min(i++, respuestas.length - 1)];
    await ruta.fulfill({ json: { interactionId: null, acciones: [], ...r }, headers: cors });
  });
  return pedidos;
}
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

async function preguntar(page: Page, texto: string) {
  const campo = page.getByLabel("Escribile a Migue");
  // El botón flotante (en la portada también abre el chat la burbuja de Migue).
  if (!(await campo.isVisible())) await page.locator("button.migue__boton").click();
  await campo.fill(texto);
  await campo.press("Enter");
}

test.describe("Migue en el sitio", () => {
  test("el contenido para Migue trae los filtros y las páginas de cultura", async ({ request }) => {
    const c = await (await request.get("/api/migue/contenido")).json();
    expect(c.version).toBe(1);
    expect(c.filtros.agenda.categorias.length).toBeGreaterThan(0);
    expect(c.filtros.talleres.centros.length).toBeGreaterThan(0);
    expect(c.filtros.talleres.disciplinas.map((d: { id: string }) => d.id)).toContain("danza");
    expect(typeof c.filtros.educativo.online).toBe("boolean");
    const urls = c.fichas.map((f: { url: string }) => f.url);
    for (const u of ["/programas", "/alojamientos", "/centros-culturales", "/museos"]) expect(urls).toContain(u);
    expect(JSON.stringify(c)).not.toMatch(/@ejemplo\.test|Persona de Prueba/);
  });

  test("botones con filtros y para agendar un evento; manda la página sin tokens", async ({ page, request }) => {
    const c = await (await request.get("/api/migue/contenido")).json();
    const evento = c.fichas.find((f: { url: string }) => f.url.startsWith("/agenda/")).url.slice("/agenda/".length);
    const pedidos = await simularMigue(page, [{
      respuesta: "Este finde hay música gratis.",
      acciones: [
        { tipo: "navegar", ruta: "/agenda?cuando=finde&gratis=1", etiqueta: "Ver el finde" },
        { tipo: "calendario", ruta: `/api/agenda/${evento}/ics`, etiqueta: "Agendar" },
        { tipo: "navegar", ruta: "https://otro-sitio.test/x", etiqueta: "Afuera" },
      ],
    }]);
    await page.goto("/reserva/0f8fad5b-d9cb-469f-a165-70867728950e");
    await preguntar(page, "¿Qué hay este finde?");
    await expect(page.getByText("Este finde hay música gratis.")).toBeVisible();
    expect(pedidos[0].pagina).toBe("/reserva");

    const charla = page.getByRole("dialog");
    await expect(charla.getByRole("link", { name: "Agendar" })).toHaveAttribute("href", `/api/agenda/${evento}/ics`);
    await expect(charla.getByRole("link", { name: "Afuera" })).toHaveCount(0);
    await charla.getByRole("link", { name: "Ver el finde" }).click();
    await expect(page).toHaveURL(/\/agenda\?cuando=finde&gratis=1$/);
  });

  test("reserva el bus desde la tarjeta: los datos van al sitio, a Migue solo el resultado", async ({ page }) => {
    const salida = (await salidas(page.request)).find((s) => s.remaining >= 2)!;
    const pedidos = await simularMigue(page, [
      { respuesta: "Te dejo la reserva lista: completá tus datos y confirmá.", acciones: [{
        tipo: "reservar_bus", etiqueta: "Reservar", salida: salida.id, personas: 2, bicis: 0,
        resumen: { titulo: salida.title, fecha: salida.departure_date, hora: "10:00", punto: "Plaza Independencia", conBicis: false },
      }] },
      { respuesta: "¡Que lo disfrutes!" },
    ]);
    const reservas: Request[] = [];
    page.on("request", (r) => { if (r.url().endsWith("/api/tourist-bus/bookings")) reservas.push(r); });

    await page.goto("/");
    await preguntar(page, "Quiero reservar el bus para dos");
    const tarjeta = page.getByRole("form", { name: "Reserva en el Bus Turístico" });
    await expect(tarjeta).toBeVisible();
    await expect(tarjeta.getByText("Personas: 2")).toBeVisible();

    // Primero sin datos: la tarjeta marca los campos y no manda nada.
    await tarjeta.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(tarjeta.locator('[aria-invalid="true"]').first()).toBeVisible();
    expect(reservas).toHaveLength(0);

    await tarjeta.getByLabel("Nombre y apellido").fill("Persona de Prueba Chat");
    await tarjeta.getByLabel("Correo electrónico").fill("tarjeta-e2e@ejemplo.test");
    await tarjeta.getByLabel("Teléfono").fill("3815550000");
    await tarjeta.getByLabel("¿De qué ciudad nos visitás?").fill("Yerba Buena");
    await tarjeta.getByRole("button", { name: "Confirmar reserva" }).click();

    await expect(page.getByText(/Tu reserva para .* quedó confirmada/)).toBeVisible();
    await expect(tarjeta).toHaveCount(0);
    const despues = (await salidas(page.request)).find((s) => s.id === salida.id)!;
    expect(despues.remaining).toBe(salida.remaining - 2);
    expect(reservas[0].postDataJSON()).toMatchObject({ departureId: String(salida.id), peopleCount: "2", municipalBikes: "0" });

    // El mensaje siguiente le cuenta a Migue cómo terminó, sin los datos de la persona.
    await preguntar(page, "Gracias");
    await expect(page.getByText("¡Que lo disfrutes!")).toBeVisible();
    expect(pedidos[1].evento).toEqual({ tipo: "reserva_bus", resultado: "ok" });
    expect(JSON.stringify(pedidos)).not.toMatch(/tarjeta-e2e|Persona de Prueba Chat|3815550000/);
    // Y la charla guardada en la pestaña tampoco los tiene.
    const guardado = await page.evaluate(() => JSON.stringify(sessionStorage));
    expect(guardado).not.toMatch(/tarjeta-e2e|Persona de Prueba Chat|3815550000/);
  });

  test("«Ahora no» cierra la tarjeta sin reservar", async ({ page }) => {
    const salida = (await salidas(page.request)).find((s) => s.remaining >= 1)!;
    const pedidos = await simularMigue(page, [
      { respuesta: "Te dejo la reserva lista.", acciones: [{
        tipo: "reservar_bus", etiqueta: "Reservar", salida: salida.id, personas: 1, bicis: 0,
        resumen: { titulo: salida.title, fecha: salida.departure_date, hora: "10:00" },
      }] },
      { respuesta: "Dale." },
    ]);
    await page.goto("/");
    await preguntar(page, "Reservame uno");
    await page.getByRole("button", { name: "Ahora no" }).click();
    await expect(page.getByText(/no reservé nada/)).toBeVisible();
    await preguntar(page, "ok");
    await expect(page.getByText("Dale.")).toBeVisible();
    expect(pedidos[1].evento).toEqual({ tipo: "reserva_bus", resultado: "cancelada" });
    expect((await salidas(page.request)).find((s) => s.id === salida.id)!.remaining).toBe(salida.remaining);
  });

  test("arma la visita con lo que juntó Migue en la charla, desde otra página y con /planifica abierta", async ({ page }) => {
    const c = await (await page.request.get("/api/migue/contenido")).json();
    const tema = c.filtros.planifica.temas[0].id;
    const respuestas = { primeraVez: true, dias: 2, compania: "familia", ritmo: "tranquilo", intereses: [tema, "agenda"], gustos: "Nos gusta caminar", movilidadReducida: false };
    const pedidos: Record<string, unknown>[] = [];
    await page.route("**/api/planifica/itinerario", async (ruta) => { pedidos.push(ruta.request().postDataJSON()); await ruta.continue(); });
    await simularMigue(page, [{
      respuesta: "¡Listo! Con eso te armo la visita.",
      acciones: [{ tipo: "planificar", ruta: "/planifica", etiqueta: "Armar mi visita", respuestas }],
    }]);

    await page.goto("/agenda");
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* sin almacenamiento */ } });
    await preguntar(page, "Venimos dos días en familia, tranquilos");
    await page.getByRole("dialog").getByRole("link", { name: "Armar mi visita" }).click();

    await expect(page).toHaveURL(/\/planifica$/);
    const plan = page.locator(".planificador--plan");
    await expect(plan.locator(".planificador__dia")).toHaveCount(2);
    expect(pedidos[0]).toMatchObject({ ...respuestas, idioma: "es" });
    // Se usa una sola vez: al recargar se ve la visita guardada, no se vuelve a armar.
    expect(await page.evaluate(() => sessionStorage.getItem("migue-planifica"))).toBeNull();
    await page.reload();
    await expect(plan.locator(".planificador__dia")).toHaveCount(2);
    expect(pedidos).toHaveLength(1);

    // Con la página ya abierta, otro pedido desde el chat arma la nueva.
    await preguntar(page, "Mejor tres días");
    await page.getByRole("dialog").getByRole("link", { name: "Armar mi visita" }).last().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => pedidos.length).toBe(2);
  });

  test("/bus-turistico?salida=…&personas=… deja la reserva lista en el formulario", async ({ page }) => {
    const salida = (await salidas(page.request)).find((s) => s.remaining >= 3)!;
    await page.goto(`/bus-turistico?salida=${salida.id}&personas=3`);
    await expect(page.locator('#reserva input[type="number"]').first()).toHaveValue("3");
    await expect(page.locator("#reserva select").nth(1)).toHaveValue(String(salida.id));
  });
});
