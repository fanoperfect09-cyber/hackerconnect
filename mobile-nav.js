(() => {
  if (document.getElementById("sx-nav")) return;
  const page = location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  const params = new URLSearchParams(location.search);
  // Dans une conversation ouverte, la barre d'envoi occupe le bas de l'écran : pas de barre flottante.
  const inThread = page === "chat" || (page === "messages" && params.get("with")) || (page === "groupes" && params.get("id"));
  if (page === "chat") document.body.classList.add("hc-chat");
  if (inThread) return;
  document.body.classList.add("sx-nav");

  const style = document.createElement("style");
  style.textContent = `
    #sx-nav{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:99990;
      display:flex;gap:6px;padding:8px;border-radius:999px;background:rgba(15,31,77,.58);border:1px solid rgba(142,201,242,.22);
      -webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);box-shadow:0 12px 40px rgba(0,0,0,.5)}
    #sx-nav a{width:52px;height:46px;border-radius:999px;display:grid;place-items:center;color:#8EC9F2;text-decoration:none;
      transition:background 200ms,color 200ms,box-shadow 200ms}
    #sx-nav a svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #sx-nav a.sx-create{background:linear-gradient(120deg,#22D3EE,#3B82F6);color:#03101a}
    #sx-nav a[aria-current]{background:rgba(255,255,255,.92);color:#05070D;box-shadow:0 0 18px rgba(34,211,238,.45)}
    body.sx-nav{padding-bottom:calc(92px + env(safe-area-inset-bottom,0px)) !important}
    @media(max-width:380px){#sx-nav a{width:46px}}
    @supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){#sx-nav{background:#0A1230}}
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
    : (page === "messages" || page === "groupes" || page === "chat") ? "messages"
    : (page === "profile" || page === "settings") ? "profile" : "";

  const bar = document.createElement("nav");
  bar.id = "sx-nav";
  bar.setAttribute("aria-label", "Navigation principale");
  for (const [key, href, label] of [
    ["home", "/index.html", "Accueil"],
    ["discover", "/members.html", "Découvrir"],
    ["create", "/index.html#creer", "Créer"],
    ["messages", "/messages.html", "Messages"],
    ["profile", "/profile.html", "Profil"]
  ]) {
    const a = document.createElement("a");
    a.href = href;
    a.setAttribute("aria-label", label);
    a.title = label;
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[key] + "</svg>";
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
