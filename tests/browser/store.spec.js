import { test, expect } from "@playwright/test";

// The same user stories are checked in both versions (see SPEC.md#plan).
const versions = [
  { name: "A (one page)", path: "/", steps: false },
  { name: "B (step by step)", path: "/version-b.html", steps: true },
];

const placeButton = (page) =>
  page.getByRole("button", { name: "Place demo order" });

async function chooseSizeAndQuantity(page, version, size, quantity) {
  await page.getByRole("radio", { name: size, exact: true }).check();
  await page.getByRole("spinbutton", { name: "Quantity" }).fill(quantity);
  if (version.steps) {
    await page.getByRole("button", { name: "Continue to review" }).click();
    await page.getByRole("button", { name: "Continue to checkout" }).click();
  }
}

async function finishCheckout(page) {
  await page.getByRole("radio", { name: /Standard delivery/ }).check();
  await page.getByRole("checkbox", { name: /demo order/ }).check();
  await placeButton(page).click();
}

for (const version of versions) {
  test.describe(`Version ${version.name}`, () => {
    test("US-1 negative: no size shows an error and saves nothing", async ({
      page,
    }) => {
      await page.goto(version.path);
      await expect(page.getByText("cannot confirm fit")).toBeAttached();
      if (version.steps) {
        await page.getByRole("button", { name: "Continue to review" }).click();
      } else {
        await placeButton(page).click();
      }
      await expect(page.locator("#size-error")).toBeVisible();
      await expect(
        page.getByRole("radio", { name: "S", exact: true }),
      ).toBeFocused();
      await expect(page.locator("#order-history li")).toHaveCount(0);
    });

    test("US-2: quantity updates the total; invalid quantity is rejected", async ({
      page,
    }) => {
      await page.goto(version.path);
      await page.getByRole("radio", { name: "M", exact: true }).check();
      const quantity = page.getByRole("spinbutton", { name: "Quantity" });
      const total = page.locator("[data-summary-total]").first();
      await quantity.fill("2");
      await expect(total).toHaveText("$56.00");
      await quantity.fill("3");
      await expect(total).toHaveText("$84.00");
      for (const bad of ["0", "11", ""]) {
        await quantity.fill(bad);
        await expect(page.locator("#quantity-error")).toBeVisible();
        await expect(total).toHaveText("$84.00");
      }
      await quantity.fill("2");
      await expect(page.locator("#quantity-error")).toBeHidden();
      await expect(total).toHaveText("$56.00");
    });

    test("US-3 negative: checkout requires delivery and the demo box", async ({
      page,
    }) => {
      await page.goto(version.path);
      await chooseSizeAndQuantity(page, version, "M", "2");
      await placeButton(page).click();
      await expect(page.locator("#delivery-error")).toBeVisible();
      await expect(page.locator("#demo-error")).toBeVisible();
      await expect(page.locator("#confirmation")).toBeHidden();
      await expect(page.locator("#order-history li")).toHaveCount(0);
    });

    test("US-3 and US-4: demo order shows a reference and survives a reload", async ({
      page,
    }) => {
      await page.goto(version.path);
      await chooseSizeAndQuantity(page, version, "M", "2");
      await finishCheckout(page);
      const confirmation = page.locator("#confirmation");
      await expect(confirmation).toBeVisible();
      await expect(confirmation).toContainText("no payment taken");
      const reference = await page.locator("#confirm-reference").innerText();
      expect(reference).toMatch(/^CF-\d{8}-[A-Z2-9]{4}$/);
      await expect(page.locator("#confirm-total")).toHaveText("$56.00");

      await page.reload();
      const saved = page.locator("#order-history li").first();
      await expect(saved).toContainText(reference);
      await expect(saved).toContainText("$56.00");
      await expect(saved).toContainText("Size M, quantity 2");

      await page.getByRole("button", { name: "Clear demo history" }).click();
      await expect(page.locator("#order-history li")).toHaveCount(0);
      await page.reload();
      await expect(page.locator("#order-history li")).toHaveCount(0);
    });

    test("US-4: broken saved data shows an empty history instead of an error", async ({
      page,
    }) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(version.path);
      await page.evaluate(() =>
        localStorage.setItem("cottonfold:orders", "{not json"),
      );
      await page.reload();
      await expect(page.locator("#history-empty")).toBeVisible();
      expect(errors).toEqual([]);
    });

    test("US-5: contact, delivery and returns are reachable from the header", async ({
      page,
    }) => {
      await page.goto(version.path);
      await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Help" })
        .click();
      const help = page.locator("#help");
      await expect(help).toContainText("Contact");
      await expect(help).toContainText("Delivery");
      await expect(help).toContainText("Returns");
    });

    test("keyboard: the whole order works without a mouse", async ({
      page,
    }) => {
      await page.goto(version.path);
      await page.getByRole("radio", { name: "S", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowRight");
      await expect(
        page.getByRole("radio", { name: "M", exact: true }),
      ).toBeChecked();
      const quantity = page.getByRole("spinbutton", { name: "Quantity" });
      await quantity.focus();
      await page.keyboard.press("ArrowUp");
      await expect(quantity).toHaveValue("2");
      if (version.steps) {
        await page.getByRole("button", { name: "Continue to review" }).focus();
        await page.keyboard.press("Enter");
        await expect(
          page.getByRole("heading", { name: /Step 2/ }),
        ).toBeFocused();
        await page
          .getByRole("button", { name: "Continue to checkout" })
          .focus();
        await page.keyboard.press("Enter");
      }
      await page.getByRole("radio", { name: /Campus pickup/ }).focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("Tab");
      await expect(
        page.getByRole("checkbox", { name: /demo order/ }),
      ).toBeFocused();
      await page.keyboard.press("Space");
      await page.keyboard.press("Tab");
      await expect(placeButton(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#confirm-title")).toBeFocused();
      await expect(page.locator("#confirm-total")).toHaveText("$56.00");
    });
  });
}

test("orders from both versions share one history", async ({ page }) => {
  await page.goto("/");
  await chooseSizeAndQuantity(page, versions[0], "L", "1");
  await finishCheckout(page);
  await page.goto("/version-b.html");
  await expect(page.locator("#order-history li")).toHaveCount(1);
  await expect(page.locator("#order-history li").first()).toContainText(
    "Version A",
  );
});
