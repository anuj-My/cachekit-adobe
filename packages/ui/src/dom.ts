type Attrs = Record<string, string | number | boolean | undefined>;
type Child = Node | string | null | undefined | false;

/** Tiny hyperscript helper. Works in CEP (Chromium) and UXP. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "value") (el as HTMLInputElement).value = String(v);
    else if (k === "checked") (el as HTMLInputElement).checked = !!v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/**
 * Two-step confirm button (window.confirm is not available in UXP).
 * First click arms it, second click within 4s runs the action.
 */
export function confirmButton(label: string, armedLabel: () => string, action: () => Promise<void>, cls = "danger"): HTMLButtonElement {
  const btn = h("button", { class: cls }, label);
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reset = () => {
    armed = false;
    btn.textContent = label;
    btn.classList.remove("armed");
  };
  btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    if (!armed) {
      armed = true;
      btn.textContent = armedLabel();
      btn.classList.add("armed");
      timer = setTimeout(reset, 4000);
      return;
    }
    if (timer) clearTimeout(timer);
    reset();
    btn.disabled = true;
    try {
      await action();
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

export function busyButton(label: string, action: () => Promise<void>, cls = ""): HTMLButtonElement {
  const btn = h("button", { class: cls }, label);
  btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await action();
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}
