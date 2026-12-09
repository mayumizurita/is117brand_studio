import { test, expect } from "@playwright/test";

// The same user stories are checked in both versions (see SPEC.md#plan).
const versions = [
  { name: "A (one page)", path: "/", steps: false },
  { name: "B (step by step)", path: "/version-b.html", steps: true },
];

const placeButton = (page) =>
  page.getByRole("button", { name: "Place demo order" });
const badge = (page) => page.locator("#cart-button .cart-count");
const drawer = (page) => page.locator("#cart-drawer");
const sizeRadio = (page, size) =>
  page.getByRole("radio", { name: size, exact: true });

async function addToBag(page, size, quantity) {
  await sizeRadio(page, size).check();
  await page.getByRole("spinbutton", { name: "Quantity" }).fill(quantity);
  await page.locator("#add-to-bag").click();
  await expect(drawer(page)).toBeVisible();
}

async function closeBag(page) {
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await expect(drawer(page)).toBeHidden();
}

async function goToCheckout(page, version) {
  if (!(await drawer(page).isVisible())) {
    await page.locator("#cart-button").click();
  }
  await page.locator("#cart-checkout").click();
  await expect(drawer(page)).toBeHidden();
  if (version.steps) {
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
    test("US-1 negative: adding without a size shows an error and adds nothing", async ({
      page,
    }) => {
      await page.goto(version.path);
      await expect(
        page
          .getByText("no real garment measurements", { exact: false })
          .first(),
      ).toBeAttached();
      await page.locator("#add-to-bag").click();
      await expect(page.locator("#size-error")).toBeVisible();
      await expect(sizeRadio(page, "XS")).toBeFocused();
      await expect(badge(page)).toHaveText("0");
      await expect(drawer(page)).toBeHidden();
    });

    test("US-1: all five sizes share one row and fit notes are visible without opening anything", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(version.path);
      const tops = await page
        .locator(".size-option")
        .evaluateAll((labels) =>
          labels.map((label) => Math.round(label.getBoundingClientRect().top)),
        );
      expect(tops).toHaveLength(5);
      expect(new Set(tops).size).toBe(1);
      const notes = page.locator(".fit-notes");
      await expect(notes).toBeVisible();
      await expect(notes).toContainText("Regular, unisex");
      await expect(notes).toContainText("no real garment measurements");
      await expect(notes).toContainText("Fabric and care");
    });

    test("US-1: the size guide lists XS to XL and closes with Escape", async ({
      page,
    }) => {
      await page.goto(version.path);
      const opener = page.getByRole("button", { name: "Size guide" });
      await opener.click();
      const guide = page.locator("#size-guide");
      await expect(guide).toBeVisible();
      const rows = guide.locator("tbody tr th");
      await expect(rows).toHaveText(["XS", "S", "M", "L", "XL"]);
      await expect(guide).toContainText("fictional demo chart");
      await page.keyboard.press("Escape");
      await expect(guide).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test("US-2: the bag icon counts items and the side panel shows each size", async ({
      page,
    }) => {
      await page.goto(version.path);
      await addToBag(page, "M", "2");
      await expect(badge(page)).toHaveText("2");
      const lines = drawer(page).locator(".cart-line");
      await expect(lines).toHaveCount(1);
      await expect(lines.first()).toContainText("Size M, quantity 2");
      await expect(lines.first().locator("img")).toBeVisible();
      const total = drawer(page).locator("[data-cart-total]");
      await expect(total).toHaveText("$56.00");
      await closeBag(page);

      await addToBag(page, "L", "1");
      await expect(badge(page)).toHaveText("3");
      await expect(lines).toHaveCount(2);
      await expect(total).toHaveText("$84.00");

      await drawer(page)
        .getByRole("button", { name: "One more in size M" })
        .click();
      await expect(badge(page)).toHaveText("4");
      await expect(total).toHaveText("$112.00");

      await drawer(page).getByRole("button", { name: "Remove size L" }).click();
      await expect(lines).toHaveCount(1);
      await expect(badge(page)).toHaveText("3");
      await expect(total).toHaveText("$84.00");
    });

    test("US-2 negative: invalid quantities are rejected; the bag survives a reload", async ({
      page,
    }) => {
      await page.goto(version.path);
      await sizeRadio(page, "M").check();
      const quantity = page.getByRole("spinbutton", { name: "Quantity" });
      for (const bad of ["0", "11", ""]) {
        await quantity.fill(bad);
        await page.locator("#add-to-bag").click();
        await expect(page.locator("#quantity-error")).toBeVisible();
        await expect(badge(page)).toHaveText("0");
      }
      await addToBag(page, "XL", "3");
      await page.reload();
      await expect(badge(page)).toHaveText("3");
      await page.locator("#cart-button").click();
      await expect(drawer(page)).toContainText("Size XL, quantity 3");
      await expect(drawer(page).locator("[data-cart-total]")).toHaveText(
        "$84.00",
      );
    });

    test("US-3 negative: checkout requires delivery and the demo box", async ({
      page,
    }) => {
      await page.goto(version.path);
      await addToBag(page, "M", "2");
      await goToCheckout(page, version);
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
      await addToBag(page, "M", "2");
      await closeBag(page);
      await addToBag(page, "S", "1");
      await page.locator("#cart-checkout").click();
      if (version.steps) {
        await expect(
          page.locator("[data-step=review] [data-cart-total]").first(),
        ).toHaveText("$84.00");
        await page
          .getByRole("button", { name: "Continue to checkout" })
          .click();
      }
      await finishCheckout(page);
      const confirmation = page.locator("#confirmation");
      await expect(confirmation).toBeVisible();
      await expect(confirmation).toContainText("no payment taken");
      const reference = await page.locator("#confirm-reference").innerText();
      expect(reference).toMatch(/^CF-\d{8}-[A-Z2-9]{4}$/);
      await expect(page.locator("#confirm-total")).toHaveText("$84.00");
      await expect(badge(page)).toHaveText("0");

      await page.reload();
      const saved = page.locator("#order-history li").first();
      await expect(saved).toContainText(reference);
      await expect(saved).toContainText("$84.00");
      await expect(saved).toContainText("S × 1, M × 2");
      await expect(badge(page)).toHaveText("0");

      // Clearing asks first: "Keep my orders" leaves history alone.
      await page.getByRole("button", { name: "Clear demo history" }).click();
      await expect(page.locator("#clear-confirm")).toContainText(
        "cannot be undone",
      );
      await expect(
        page.getByRole("button", { name: "Keep my orders" }),
      ).toBeFocused();
      await page.getByRole("button", { name: "Keep my orders" }).click();
      await expect(page.locator("#clear-confirm")).toBeHidden();
      await expect(page.locator("#order-history li")).toHaveCount(1);
      await expect(page.locator("#history-status")).toHaveText(
        "Your demo orders were kept.",
      );

      await page.getByRole("button", { name: "Clear demo history" }).click();
      await page.getByRole("button", { name: "Yes, clear history" }).click();
      await expect(page.locator("#order-history li")).toHaveCount(0);
      await page.reload();
      await expect(page.locator("#order-history li")).toHaveCount(0);
    });

    test("US-4: broken saved data shows an empty bag and history instead of an error", async ({
      page,
    }) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(version.path);
      await page.evaluate(() => {
        localStorage.setItem("cottonfold:orders", "{not json");
        localStorage.setItem("cottonfold:bag", '[{"size":"XXL"}');
      });
      await page.reload();
      await expect(page.locator("#history-empty")).toBeVisible();
      await expect(
        page.getByText("will not appear on another device"),
      ).toBeVisible();
      await expect(badge(page)).toHaveText("0");
      expect(errors).toEqual([]);
    });

    test("product photos: arrows, thumbnails and sideways scrolling show all 3", async ({
      page,
    }) => {
      await page.goto(version.path);
      const count = page.locator("[data-gallery-count]");
      const prev = page.getByRole("button", { name: "Previous photo" });
      const next = page.getByRole("button", { name: "Next photo" });
      const track = page.locator("[data-gallery-track]");
      await expect(track.locator("img")).toHaveCount(3);
      await expect(count).toHaveText("Photo 1 of 3");
      await expect(prev).toBeDisabled();

      await next.click();
      await expect(count).toHaveText("Photo 2 of 3");
      await expect(
        page.getByRole("button", { name: "Photo 2 of 3: Worn" }),
      ).toHaveAttribute("aria-current", "true");
      await next.click();
      await expect(count).toHaveText("Photo 3 of 3");
      await expect(next).toBeDisabled();
      await expect(track.locator("img").nth(2)).toBeInViewport();

      await page
        .getByRole("button", { name: "Photo 1 of 3: On a hanger" })
        .click();
      await expect(count).toHaveText("Photo 1 of 3");

      await expect
        .poll(() => track.evaluate((element) => element.scrollLeft))
        .toBe(0);

      // Sideways scrolling (a swipe on a phone) updates the counter too.
      await track.evaluate((element) => {
        element.style.scrollBehavior = "auto";
        element.scrollLeft = element.clientWidth;
      });
      await expect(count).toHaveText("Photo 2 of 3");
      await expect(page.locator(".product-visual")).toContainText(
        "AI-generated concept images",
      );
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
      await sizeRadio(page, "XS").focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect(sizeRadio(page, "M")).toBeChecked();
      const quantity = page.getByRole("spinbutton", { name: "Quantity" });
      await quantity.focus();
      await page.keyboard.press("ArrowUp");
      await expect(quantity).toHaveValue("2");
      const add = page.locator("#add-to-bag");
      await add.focus();
      await page.keyboard.press("Enter");
      await expect(drawer(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(drawer(page)).toBeHidden();
      await expect(add).toBeFocused();

      await page.locator("#cart-button").focus();
      await page.keyboard.press("Enter");
      await expect(drawer(page)).toBeVisible();
      await page.locator("#cart-checkout").focus();
      await page.keyboard.press("Enter");
      if (version.steps) {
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

test("the bag and orders are shared by both versions", async ({ page }) => {
  await page.goto("/");
  await addToBag(page, "L", "1");
  await page.goto("/version-b.html");
  await expect(badge(page)).toHaveText("1");
  await goToCheckout(page, versions[1]);
  await finishCheckout(page);
  await page.goto("/");
  await expect(page.locator("#order-history li")).toHaveCount(1);
  await expect(page.locator("#order-history li").first()).toContainText(
    "Version B",
  );
});
