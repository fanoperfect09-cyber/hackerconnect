/* Sociax Messenger : éléments d'interface partagés (menus, fenêtres, toasts, visionneuse). */
(() => {
  "use strict";
  const M = window.MSG, h = M.h;

  /* Pile « Échap » : la dernière couche ouverte se ferme la première */
  const stack = [];
  M.esc = {
    push(fn) { stack.push(fn); return () => { const i = stack.indexOf(fn); if (i >= 0) stack.splice(i, 1); }; },
    run() { const fn = stack[stack.length - 1]; if (!fn) return false; fn(); return true; }
  };

  const layer = () => M.$("#layer");

  /* ───────── toast ───────── */
  let toastTimer;
  const toast = (text, ms = 2800) => {
    M.$(".toast")?.remove();
    const t = h("div", { class: "toast", role: "status" }, text);
    layer().append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), ms);
  };

  /* ───────── menu contextuel ───────── */
  const QUICK = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🙏"];
  function menu(items, { x = 0, y = 0, reactions = null, onReact = null, align = "left" } = {}) {
    closeMenu();
    const box = h("div", { class: "menu", role: "menu" });
    if (reactions && onReact) {
      box.append(h("div", { class: "menu-react" }, reactions.map(e => h("button", { type: "button", class: "rx-pick", onclick: () => { closeMenu(); onReact(e); } }, e))));
    }
    for (const it of items.filter(Boolean)) {
      if (it.sep) { box.append(h("div", { class: "menu-sep" })); continue; }
      box.append(h("button", { type: "button", role: "menuitem", class: "menu-item" + (it.danger ? " danger" : ""), onclick: () => { closeMenu(); it.onclick?.(); } },
        it.icon ? M.ic(it.icon, 20) : null, h("span", {}, it.label)));
    }
    const ov = h("div", { class: "menu-ov", onclick: closeMenu, oncontextmenu: e => { e.preventDefault(); closeMenu(); } }, box);
    layer().append(ov);
    const r = box.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let left = align === "right" ? x - r.width : x, top = y;
    left = Math.max(8, Math.min(left, W - r.width - 8));
    top = Math.max(8, Math.min(top, H - r.height - 8));
    box.style.left = left + "px"; box.style.top = top + "px";
    ov._off = M.esc.push(closeMenu);
    return box;
  }
  function closeMenu() {
    const ov = M.$(".menu-ov");
    if (!ov) return;
    ov._off?.(); ov.remove();
  }
  // Ouvre le menu sous un bouton (coin haut-droit de l'écran par défaut)
  const menuAt = (btn, items, opts = {}) => {
    const r = btn.getBoundingClientRect();
    return menu(items, { x: opts.align === "left" ? r.left : r.right, y: r.bottom + 4, align: opts.align === "left" ? "left" : "right", ...opts });
  };

  /* ───────── fenêtre modale ───────── */
  function modal({ title = "", body = null, actions = [], wide = false, onclose = null } = {}) {
    const ov = h("div", { class: "modal-ov" });
    const card = h("div", { class: "modal" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title });
    let off = null;
    const close = () => { off?.(); ov.remove(); onclose?.(); };
    card.append(h("div", { class: "modal-head" }, h("h3", {}, title), M.ibtn("close", "Fermer", close)));
    if (body) card.append(h("div", { class: "modal-body" }, body));
    if (actions.length) {
      card.append(h("div", { class: "modal-actions" }, actions.map(a => {
        const b = h("button", { type: "button", class: "btn" + (a.primary ? " primary" : "") + (a.danger ? " danger" : "") }, a.label);
        b.addEventListener("click", async () => {
          if (a.onclick) { b.disabled = true; try { const keep = await a.onclick(close); if (keep === false) b.disabled = false; } catch (e) { b.disabled = false; toast(e.message || "Erreur"); } }
          else close();
        });
        return b;
      })));
    }
    ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
    ov.append(card);
    layer().append(ov);
    off = M.esc.push(close);
    queueMicrotask(() => (card.querySelector("input,textarea") || card.querySelector(".btn.primary"))?.focus());
    return { el: card, close };
  }

  const confirm = ({ title, text, ok = "Confirmer", danger = false }) => new Promise(res => {
    let done = false;
    const m = modal({
      title, body: h("p", { class: "modal-text" }, text),
      actions: [{ label: "Annuler", onclick: c => { done = true; c(); res(false); } }, { label: ok, primary: !danger, danger, onclick: c => { done = true; c(); res(true); } }],
      onclose: () => { if (!done) res(false); }
    });
    return m;
  });

  /* ───────── visionneuse d'image ───────── */
  function lightbox(url, name = "") {
    const ov = h("div", { class: "lightbox", onclick: e => { if (e.target === ov) close(); } },
      h("div", { class: "lb-bar" }, h("span", { class: "lb-name" }, name), M.ibtn("close", "Fermer", () => close())),
      h("img", { src: url, alt: name }));
    const off = M.esc.push(() => close());
    function close() { off(); ov.remove(); }
    layer().append(ov);
  }

  M.ui = { toast, menu, menuAt, closeMenu, modal, confirm, lightbox, QUICK };
})();
