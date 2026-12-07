"use strict";

// Shared Cotton Fold store logic for Version A (one page) and Version B (step by step).
// Both pages use the same product data, bag, form fields, element ids and saved order history.
(() => {
  const PRODUCT = Object.freeze({
    name: "Cotton Fold white tee",
    image: "assets/photos/white-tee.webp",
    unitPrice: 28,
    sizes: ["XS", "S", "M", "L", "XL"],
    minQuantity: 1,
    maxQuantity: 10,
  });
  const DELIVERY = Object.freeze({
    standard: "Standard delivery (fictional, free)",
    pickup: "Campus pickup (fictional, free)",
  });
  const ORDERS_KEY = "cottonfold:orders";
  const BAG_KEY = "cottonfold:bag";

  const form = document.querySelector("#order-form");
  if (!form) return;

  const version = document.body.dataset.version || "A";
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const money = (amount) => `$${amount.toFixed(2)}`;

  const readList = (key) => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  };
  const writeList = (key, list) => {
    try {
      localStorage.setItem(key, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  };

  const validLine = (line) =>
    line &&
    PRODUCT.sizes.includes(line.size) &&
    Number.isInteger(line.quantity) &&
    line.quantity >= PRODUCT.minQuantity &&
    line.quantity <= PRODUCT.maxQuantity;

  // State: information that can change while the shopper uses the page.
  const state = {
    size: null,
    quantity: 1,
    bag: readList(BAG_KEY).filter(validLine),
  };

  const bagCount = () =>
    state.bag.reduce((sum, line) => sum + line.quantity, 0);
  const bagTotal = () => bagCount() * PRODUCT.unitPrice;
  const describeLines = (lines) =>
    lines.map((line) => `${line.size} × ${line.quantity}`).join(", ");

  const makeReference = (date = new Date()) => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const random = new Uint8Array(4);
    crypto.getRandomValues(random);
    const code = Array.from(random, (n) => alphabet[n % alphabet.length]).join(
      "",
    );
    const stamp = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("");
    return `CF-${stamp}-${code}`;
  };

  // Saved order history: read safely so missing or broken data never stops the page.
  const orderLines = (order) => {
    if (Array.isArray(order.items)) return order.items.filter(validLine);
    return validLine(order)
      ? [{ size: order.size, quantity: order.quantity }]
      : [];
  };
  const loadOrders = () =>
    readList(ORDERS_KEY).filter(
      (order) =>
        order &&
        typeof order.reference === "string" &&
        typeof order.total === "number" &&
        orderLines(order).length > 0,
    );

  const showError = (fieldName, errorId, show) => {
    const error = $(`#${errorId}`);
    if (error) error.hidden = !show;
    form.querySelectorAll(`[name="${fieldName}"]`).forEach((input) => {
      if (show) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    });
    return !show;
  };

  const readQuantity = () => {
    const raw = form.elements.quantity.value.trim();
    if (!/^\d+$/.test(raw)) return null;
    const quantity = Number(raw);
    return quantity >= PRODUCT.minQuantity && quantity <= PRODUCT.maxQuantity
      ? quantity
      : null;
  };

  const validators = {
    size: () => showError("size", "size-error", !state.size),
    quantity: () =>
      showError("quantity", "quantity-error", readQuantity() === null),
    cart: () => {
      const ok = state.bag.length > 0;
      $$("#cart-error").forEach((error) => {
        error.hidden = ok;
      });
      return ok;
    },
    delivery: () =>
      showError("delivery", "delivery-error", !form.elements.delivery.value),
    demo: () =>
      showError("demo-ack", "demo-error", !form.elements["demo-ack"].checked),
  };

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // Component: one bag line in the side panel (image, size, quantity stepper, price).
  const renderBagLine = (line) => {
    const item = make("li", "cart-line");
    const image = make("img", "cart-image");
    image.src = PRODUCT.image;
    image.alt = "";
    image.width = 72;
    image.height = 90;
    const info = make("div", "cart-info");
    const stepper = make("div", "stepper");
    const minus = make("button", "", "−");
    minus.type = "button";
    minus.dataset.change = "-1";
    minus.dataset.size = line.size;
    minus.setAttribute("aria-label", `One fewer in size ${line.size}`);
    const count = make("span", "stepper-count", String(line.quantity));
    const plus = make("button", "", "+");
    plus.type = "button";
    plus.dataset.change = "1";
    plus.dataset.size = line.size;
    plus.disabled = line.quantity >= PRODUCT.maxQuantity;
    plus.setAttribute("aria-label", `One more in size ${line.size}`);
    stepper.append(minus, count, plus);
    info.append(
      make("p", "cart-name", PRODUCT.name),
      make("p", "cart-meta", `Size ${line.size}, quantity ${line.quantity}`),
      stepper,
    );
    const remove = make("button", "text-button cart-remove", "Remove");
    remove.type = "button";
    remove.dataset.remove = line.size;
    remove.setAttribute("aria-label", `Remove size ${line.size}`);
    const side = make("div", "cart-line-side");
    side.append(
      make("p", "cart-line-total", money(line.quantity * PRODUCT.unitPrice)),
      remove,
    );
    item.append(image, info, side);
    return item;
  };

  // Component: the bag summary, rendered the same way in the side panel and checkout.
  const sortedBag = () =>
    PRODUCT.sizes
      .map((size) => state.bag.find((line) => line.size === size))
      .filter(Boolean);

  const renderBag = () => {
    const lines = sortedBag();
    $("#cart-lines").replaceChildren(...lines.map(renderBagLine));
    $$("[data-summary-lines]").forEach((list) => {
      list.replaceChildren(
        ...lines.map((line) => {
          const item = make("li");
          item.append(
            make("span", "", `Size ${line.size} × ${line.quantity}`),
            make("span", "", money(line.quantity * PRODUCT.unitPrice)),
          );
          return item;
        }),
      );
    });
    $$("[data-cart-empty], [data-summary-empty]").forEach((node) => {
      node.hidden = lines.length > 0;
    });
    $$("[data-cart-count]").forEach((node) => {
      node.textContent = String(bagCount());
    });
    $$("[data-cart-total]").forEach((node) => {
      node.textContent = money(bagTotal());
    });
    $("#cart-checkout").disabled = lines.length === 0;
    if (lines.length) validators.cart();
  };

  const saveBag = () => {
    writeList(BAG_KEY, state.bag);
    renderBag();
  };

  const renderPick = () => {
    $$("[data-pick-total]").forEach((node) => {
      node.textContent = money(state.quantity * PRODUCT.unitPrice);
    });
  };

  const formatDate = (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        });
  };

  // Component: order history, read from localStorage on every page load.
  const renderHistory = () => {
    const orders = loadOrders();
    const list = $("#order-history");
    list.replaceChildren();
    orders
      .slice()
      .reverse()
      .forEach((order) => {
        const item = make("li");
        item.append(
          make("strong", "history-reference", order.reference),
          make("br"),
          make(
            "span",
            "",
            `Sizes ${describeLines(orderLines(order))}, total ${money(order.total)}. Placed in Version ${order.version ?? "?"} on ${formatDate(order.placedAt)}.`,
          ),
        );
        list.append(item);
      });
    $("#history-empty").hidden = orders.length > 0;
    $("#clear-history").disabled = orders.length === 0;
  };

  // Component: product photo gallery. Swipe or scroll sideways, or use the arrows and thumbnails.
  const setUpGallery = () => {
    const track = $("[data-gallery-track]");
    if (!track) return;
    const slides = Array.from(track.children);
    const thumbs = $$("[data-gallery-go]");
    const prev = $('[data-gallery-step="-1"]');
    const next = $('[data-gallery-step="1"]');
    const count = $("[data-gallery-count]");
    let current = 0;
    // While an arrow or thumbnail scroll is moving, ignore the in-between positions.
    let pending = null;
    let pendingTimer;

    const show = (index) => {
      current = index;
      thumbs.forEach((thumb, i) => {
        if (i === index) thumb.setAttribute("aria-current", "true");
        else thumb.removeAttribute("aria-current");
      });
      prev.disabled = index === 0;
      next.disabled = index === slides.length - 1;
      count.textContent = `Photo ${index + 1} of ${slides.length}`;
    };

    const goTo = (index) => {
      const target = Math.max(0, Math.min(slides.length - 1, index));
      pending = target;
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        pending = null;
      }, 1000);
      track.scrollTo({ left: target * track.clientWidth });
      show(target);
    };

    track.addEventListener(
      "scroll",
      () => {
        const index = Math.round(track.scrollLeft / track.clientWidth);
        if (pending !== null) {
          if (index === pending) pending = null;
          return;
        }
        if (index !== current) show(index);
      },
      { passive: true },
    );
    [prev, next].forEach((button) =>
      button.addEventListener("click", () =>
        goTo(current + Number(button.dataset.galleryStep)),
      ),
    );
    thumbs.forEach((thumb) =>
      thumb.addEventListener("click", () =>
        goTo(Number(thumb.dataset.galleryGo)),
      ),
    );
    show(0);
  };

  // Dialogs: the bag side panel and the size guide.
  const cartDrawer = $("#cart-drawer");
  const sizeGuide = $("#size-guide");
  let returnFocus = null;
  const openDialog = (dialog, opener) => {
    returnFocus = opener ?? document.activeElement;
    dialog.showModal();
  };
  $$("dialog").forEach((dialog) => {
    dialog.addEventListener("close", () => {
      returnFocus?.focus();
      returnFocus = null;
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
  $$("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog").close());
  });
  $("#cart-button").addEventListener("click", (event) =>
    openDialog(cartDrawer, event.currentTarget),
  );
  $$("[data-open-size-guide]").forEach((button) => {
    button.addEventListener("click", () => openDialog(sizeGuide, button));
  });

  cartDrawer.addEventListener("click", (event) => {
    const change = event.target.closest("[data-change]");
    const remove = event.target.closest("[data-remove]");
    if (change) {
      const line = state.bag.find((l) => l.size === change.dataset.size);
      if (!line) return;
      line.quantity = Math.min(
        PRODUCT.maxQuantity,
        line.quantity + Number(change.dataset.change),
      );
      if (line.quantity < PRODUCT.minQuantity)
        state.bag = state.bag.filter((l) => l !== line);
      saveBag();
      const same = cartDrawer.querySelector(
        `[data-change="${change.dataset.change}"][data-size="${change.dataset.size}"]`,
      );
      (same && !same.disabled
        ? same
        : cartDrawer.querySelector(".cart-close")
      ).focus();
    }
    if (remove) {
      const size = remove.dataset.remove;
      state.bag = state.bag.filter((l) => l.size !== size);
      saveBag();
      $("#bag-status").textContent = `Removed size ${size} from your bag.`;
      cartDrawer.querySelector(".cart-close").focus();
    }
  });

  // Steps exist only in Version B; Version A shows every group at once.
  const steps = $$("[data-step]");
  const showStep = (name, moveFocus = true) => {
    if (!steps.length) return;
    steps.forEach((step) => {
      step.hidden = step.dataset.step !== name;
    });
    $$("[data-step-indicator]").forEach((marker) => {
      if (marker.dataset.stepIndicator === name)
        marker.setAttribute("aria-current", "step");
      else marker.removeAttribute("aria-current");
    });
    if (moveFocus)
      document
        .querySelector(`[data-step="${name}"] [data-step-heading]`)
        ?.focus();
  };

  $("#cart-checkout").addEventListener("click", () => {
    returnFocus = null;
    cartDrawer.close();
    if (steps.length) {
      showStep("review");
    } else {
      const heading = $("#checkout-title");
      heading.scrollIntoView({ block: "start" });
      heading.focus();
    }
  });

  const focusFirstInvalid = () => {
    form.querySelector('[aria-invalid="true"]')?.focus();
  };

  $("#add-to-bag").addEventListener("click", (event) => {
    const okSize = validators.size();
    const okQuantity = validators.quantity();
    if (!okSize || !okQuantity) {
      focusFirstInvalid();
      return;
    }
    const line = state.bag.find((l) => l.size === state.size);
    const before = line ? line.quantity : 0;
    const after = Math.min(PRODUCT.maxQuantity, before + state.quantity);
    if (line) line.quantity = after;
    else state.bag.push({ size: state.size, quantity: after });
    saveBag();
    $("#bag-status").textContent =
      after - before < state.quantity
        ? `Size ${state.size} is limited to ${PRODUCT.maxQuantity}. Your bag now has ${after} in size ${state.size}.`
        : `Added ${state.quantity} × size ${state.size} to your bag.`;
    openDialog(cartDrawer, event.currentTarget);
  });

  form.addEventListener("change", (event) => {
    const { name, value } = event.target;
    if (name === "size" && PRODUCT.sizes.includes(value)) {
      state.size = value;
      validators.size();
    }
    if (name === "delivery") validators.delivery();
    if (name === "demo-ack") validators.demo();
  });

  form.elements.quantity.addEventListener("input", () => {
    const quantity = readQuantity();
    validators.quantity();
    if (quantity !== null) state.quantity = quantity;
    renderPick();
  });

  form.addEventListener("click", (event) => {
    const button = event.target.closest("[data-go]");
    if (!button) return;
    const needs = (button.dataset.validate ?? "").split(" ").filter(Boolean);
    if (needs.map((name) => validators[name]()).every(Boolean)) {
      showStep(button.dataset.go);
    } else {
      $("#bag-status").textContent =
        "Your bag is empty. Choose a size and add a tee first.";
      showStep("choose", false);
      form.querySelector('input[name="size"]').focus();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const results = ["cart", "delivery", "demo"].map((name) =>
      validators[name](),
    );
    if (!results.every(Boolean)) {
      if (!results[0]) {
        $("#bag-status").textContent =
          "Your bag is empty. Choose a size and add a tee first.";
        showStep("choose", false);
        form.querySelector('input[name="size"]').focus();
        return;
      }
      focusFirstInvalid();
      return;
    }
    const items = sortedBag().map((line) => ({
      size: line.size,
      quantity: line.quantity,
    }));
    const order = {
      reference: makeReference(),
      items,
      quantity: bagCount(),
      unitPrice: PRODUCT.unitPrice,
      total: bagTotal(),
      delivery: form.elements.delivery.value,
      version,
      placedAt: new Date().toISOString(),
    };
    const saved = writeList(ORDERS_KEY, [...loadOrders(), order]);
    $("#confirm-reference").textContent = order.reference;
    $("#confirm-summary").textContent =
      `Sizes ${describeLines(items)}. ${DELIVERY[order.delivery]}`;
    $("#confirm-total").textContent = money(order.total);
    $("#confirm-storage").textContent = saved
      ? "Saved in this browser's order history. Reload the page to check that it is still there."
      : "This browser blocked saving, so the order will not appear after a reload.";
    state.bag = [];
    saveBag();
    renderHistory();
    const confirmation = $("#confirmation");
    confirmation.hidden = false;
    if (steps.length) showStep("done", false);
    confirmation.querySelector("[data-confirm-heading]")?.focus();
  });

  // Clearing history asks first, so one stray click cannot delete every saved order.
  const clearConfirm = $("#clear-confirm");
  const closeClearConfirm = () => {
    clearConfirm.hidden = true;
  };

  $("#clear-history").addEventListener("click", () => {
    clearConfirm.hidden = false;
    $("#history-status").textContent = "";
    $("#clear-cancel").focus();
  });

  $("#clear-cancel").addEventListener("click", () => {
    closeClearConfirm();
    $("#history-status").textContent = "Your demo orders were kept.";
    $("#clear-history").focus();
  });

  $("#clear-yes").addEventListener("click", () => {
    try {
      localStorage.removeItem(ORDERS_KEY);
    } catch {
      // Nothing saved to clear.
    }
    closeClearConfirm();
    renderHistory();
    $("#history-status").textContent = "Demo order history cleared.";
    $("#history-title").focus();
  });

  $("#new-order").addEventListener("click", () => {
    form.reset();
    state.size = null;
    state.quantity = 1;
    $("#confirmation").hidden = true;
    renderPick();
    if (steps.length) showStep("choose");
    else form.querySelector('input[name="size"]').focus();
  });

  setUpGallery();
  renderPick();
  renderBag();
  renderHistory();
  showStep("choose", false);
})();
