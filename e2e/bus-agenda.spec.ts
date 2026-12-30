/** Las salidas del Bus Turístico aparecen solas en la agenda y llevan a reservar. */
import { expect, test } from "@playwright/test";

import { salidas, sinDesbordeHorizontal } from "./ayudas";

test.describe("Bus Turístico en la agenda", () => {
  test("cada salida activa aparece con sus lugares y abre su reserva @celular", async ({ page, request }) => {
    const [salida] = (await salidas(request)).filter((s) => s.remaining > 1 && s.circuit_slug === "historico-cultural");
    await page.goto("/agenda?q=bus+turistico&categoria=turismo");
    const tarjeta = page.locator(`.agenda-filtrable a.tarjeta-evento[href="/bus-turistico?salida=${salida.id}"]`);
    await expect(tarjeta).toBeVisible();
    await expect(tarjeta.locator(".tarjeta-evento__titulo")).toContainText("Bus Turístico: ");
    await expect(tarjeta.getByText(/lugares libres/)).toBeVisible();
    await expect(tarjeta.getByText("Reservar lugar")).toBeVisible();
    await sinDesbordeHorizontal(page);

    await tarjeta.click();
    await expect(page).toHaveURL(new RegExp(`/bus-turistico\\?salida=${salida.id}$`));
    await expect(page.locator("#reserva")).toBeInViewport();
  });

  test("las salidas canceladas o que ya partieron no están", async ({ page }) => {
    await page.goto("/agenda?q=nocturno");
    await expect(page.locator('.agenda-filtrable a[href^="/bus-turistico"]')).toHaveCount(0);
    await page.goto("/agenda?cuando=hoy");
    await expect(page.locator('.agenda-filtrable a[href^="/bus-turistico"]')).toHaveCount(0);
  });

  test("en inglés lleva a la página en inglés", async ({ page }) => {
    await page.goto("/en/agenda?q=tourist+bus");
    const tarjeta = page.locator('.agenda-filtrable a.tarjeta-evento[href*="/tourist-bus?salida="]').first();
    await expect(tarjeta).toContainText("Tourist Bus: ");
    await expect(tarjeta).toContainText("Book a seat");
  });
});
