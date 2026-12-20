(() => {
  if (document.getElementById("sx-nav")) return;
  const page = location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  // La messagerie (app.html) a sa propre navigation ; les anciennes adresses ne font que rediriger vers elle.
  if (page === "app" || page === "messages" || page === "chat" || page === "groupes") return;
  document.body.classList.add("sx-nav");

  const style = document.createElement("style");
  style.textContent = `
    #sx-nav{position:fixed;left:0;right:0;bottom:0;z-index:99990;display:flex;justify-content:space-around;gap:0;
      padding:6px 6px calc(6px + env(safe-area-inset-bottom,0px));background:#17212b;border-top:1px solid #0b131b}
    #sx-nav a{flex:1;max-width:96px;height:52px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
      color:#8ea3b8;text-decoration:none;font:600 11px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;transition:color 160ms,background 160ms}
    #sx-nav a:hover{background:rgba(127,145,164,.12)}
    #sx-nav a svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #sx-nav a.sx-create svg{width:38px;height:38px;padding:7px;border-radius:50%;background:#3d84c6;color:#fff;stroke:#fff}
    #sx-nav a.sx-create span{display:none}
    #sx-nav a[aria-current]{color:#6ab3f3}
    body.sx-nav{padding-bottom:calc(76px + env(safe-area-inset-bottom,0px)) !important}
    @media(prefers-reduced-motion:reduce){#sx-nav a{transition:none}}
  `;
  document.head.appendChild(style);

  const ICONS = {
    home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    create: '<path d="M12 5v14M5 12h14"/>',
    messages: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>'
  };
  const current = page === "index" ? "home" : page === "members" ? "discover"
    : (page === "profile" || page === "settings") ? "profile" : "";

  const bar = document.createElement("nav");
  bar.id = "sx-nav";
  bar.setAttribute("aria-label", "Navigation principale");
  for (const [key, href, label] of [
    ["messages", "/app.html", "Discussions"],
    ["home", "/index.html", "Fil"],
    ["create", "/index.html#creer", "Créer"],
    ["discover", "/members.html", "Découvrir"],
    ["profile", "/profile.html", "Profil"]
  ]) {
    const a = document.createElement("a");
    a.href = href;
    a.setAttribute("aria-label", label);
    a.title = label;
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[key] + "</svg><span>" + label + "</span>";
    if (key === "create") {
      a.className = "sx-create";
      if (page === "index") {
        a.addEventListener("click", e => {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("sx:create"));
        });
      }
    }
    if (key === current) a.setAttribute("aria-current", "page");
    bar.appendChild(a);
  }
  // Les styles des pages ciblent la balise nav : on les neutralise ici.
  bar.style.cssText += ";overflow:visible;margin:0;top:auto;width:auto;flex-direction:row";
  document.body.appendChild(bar);
})();
