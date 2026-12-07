"use strict";

// Shared Cotton Fold store logic for Version A (one page) and Version B (step by step).
// Both pages use the same product data, form fields, element ids and saved order history.
(() => {
  const PRODUCT = Object.freeze({
    name: "Cotton Fold white tee",
    unitPrice: 28,
    sizes: ["S", "M", "L", "XL"],
    minQuantity: 1,
    maxQuantity: 10,
  });
  const DELIVERY = Object.freeze({
    standard: "Standard delivery (fictional, free)",
    pickup: "Campus pickup (fictional, free)",
  });
  const STORAGE_KEY = "cottonfold:orders";

  const form = document.querySelector("#order-form");
  if (!form) return;

  const version = document.body.dataset.version || "A";
  const $ = (selector) => document.querySelector(selector);
  const money = (amount) => `$${amount.toFixed(2)}`;

  // State: information that can change while the shopper uses the page.
  const state = { size: null, quantity: 1 };

  const totalFor = (quantity) => quantity * PRODUCT.unitPrice;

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
  const loadOrders = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (!Array.isArray(saved)) return [];
      return saved.filter(
        (order) =>
          order &&
          typeof order.reference === "string" &&
          typeof order.total === "number" &&
          PRODUCT.sizes.includes(order.size) &&
          Number.isInteger(order.quantity),
      );
    } catch {
      return [];
    }
  };

  const saveOrders = (orders) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
      return true;
    } catch {
      return false;
    }
  };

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
    delivery: () =>
      showError("delivery", "delivery-error", !form.elements.delivery.value),
    demo: () =>
      showError("demo-ack", "demo-error", !form.elements["demo-ack"].checked),
  };

  // Component: the order summary, rendered the same way in both versions.
  const renderSummary = () => {
    document.querySelectorAll("[data-summary-size]").forEach((node) => {
      node.textContent = state.size ?? "Not chosen yet";
    });
    document.querySelectorAll("[data-summary-quantity]").forEach((node) => {
      node.textContent = String(state.quantity);
    });
    document.querySelectorAll("[data-summary-total]").forEach((node) => {
      node.textContent = money(totalFor(state.quantity));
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
        const item = document.createElement("li");
        const reference = document.createElement("strong");
        reference.className = "history-reference";
        reference.textContent = order.reference;
        const details = document.createElement("span");
        details.textContent = `Size ${order.size}, quantity ${order.quantity}, ${money(order.total)}. Placed in Version ${order.version ?? "?"} on ${formatDate(order.placedAt)}.`;
        item.append(reference, document.createElement("br"), details);
        list.append(item);
      });
    $("#history-empty").hidden = orders.length > 0;
    $("#clear-history").disabled = orders.length === 0;
    document.querySelectorAll("[data-history-count]").forEach((node) => {
      node.textContent = String(orders.length);
    });
  };

  // Steps exist only in Version B; Version A shows every group at once.
  const steps = Array.from(document.querySelectorAll("[data-step]"));
  const showStep = (name, moveFocus = true) => {
    if (!steps.length) return;
    steps.forEach((step) => {
      step.hidden = step.dataset.step !== name;
    });
    document.querySelectorAll("[data-step-indicator]").forEach((marker) => {
      if (marker.dataset.stepIndicator === name)
        marker.setAttribute("aria-current", "step");
      else marker.removeAttribute("aria-current");
    });
    if (moveFocus)
      document
        .querySelector(`[data-step="${name}"] [data-step-heading]`)
        ?.focus();
  };

  const focusFirstInvalid = () => {
    form.querySelector('[aria-invalid="true"]')?.focus();
  };

  form.addEventListener("change", (event) => {
    const { name, value } = event.target;
    if (name === "size" && PRODUCT.sizes.includes(value)) {
      state.size = value;
      validators.size();
    }
    if (name === "delivery") validators.delivery();
    if (name === "demo-ack") validators.demo();
    renderSummary();
  });

  form.elements.quantity.addEventListener("input", () => {
    const quantity = readQuantity();
    validators.quantity();
    if (quantity !== null) state.quantity = quantity;
    renderSummary();
  });

  form.addEventListener("click", (event) => {
    const button = event.target.closest("[data-go]");
    if (!button) return;
    const needs = (button.dataset.validate ?? "").split(" ").filter(Boolean);
    const results = needs.map((name) => validators[name]());
    if (results.every(Boolean)) showStep(button.dataset.go);
    else focusFirstInvalid();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const results = Object.values(validators).map((validate) => validate());
    if (!results.every(Boolean)) {
      const firstBad = form.querySelector('[aria-invalid="true"]');
      const step = firstBad?.closest("[data-step]")?.dataset.step;
      if (step) showStep(step, false);
      focusFirstInvalid();
      return;
    }
    const order = {
      reference: makeReference(),
      size: state.size,
      quantity: state.quantity,
      unitPrice: PRODUCT.unitPrice,
      total: totalFor(state.quantity),
      delivery: form.elements.delivery.value,
      version,
      placedAt: new Date().toISOString(),
    };
    const saved = saveOrders([...loadOrders(), order]);
    $("#confirm-reference").textContent = order.reference;
    $("#confirm-summary").textContent =
      `Size ${order.size}, quantity ${order.quantity}. ${DELIVERY[order.delivery]}`;
    $("#confirm-total").textContent = money(order.total);
    $("#confirm-storage").textContent = saved
      ? "Saved in this browser's order history. Reload the page to check that it is still there."
      : "This browser blocked saving, so the order will not appear after a reload.";
    renderHistory();
    const confirmation = $("#confirmation");
    confirmation.hidden = false;
    if (steps.length) showStep("done", false);
    confirmation.querySelector("[data-confirm-heading]")?.focus();
  });

  $("#clear-history").addEventListener("click", () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing saved to clear.
    }
    renderHistory();
    $("#history-status").textContent = "Demo order history cleared.";
  });

  $("#new-order").addEventListener("click", () => {
    form.reset();
    state.size = null;
    state.quantity = 1;
    $("#confirmation").hidden = true;
    renderSummary();
    if (steps.length) showStep("choose");
    else form.querySelector('input[name="size"]').focus();
  });

  renderSummary();
  renderHistory();
  showStep("choose", false);
})();
