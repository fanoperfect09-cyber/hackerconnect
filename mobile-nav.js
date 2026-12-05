(() => {
  if (document.getElementById("hc-tabbar")) return;
  const style = document.createElement("style");
  style.textContent = `
    #hc-tabbar{display:none}
    @media(max-width:759px){
      #hc-tabbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:99990;background:#0b1510;border-top:1px solid #1d3529;padding-bottom:env(safe-area-inset-bottom,0px)}
      #hc-tabbar a{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:60px;gap:2px;font:11px Arial,sans-serif;color:#91a79b;text-decoration:none}
      #hc-tabbar a span{font-size:20px;line-height:1}
      #hc-tabbar a[aria-current]{color:#00f58a;font-weight:bold;background:#0e2117}
      body{padding-bottom:calc(61px + env(safe-area-inset-bottom,0px))!important}
      #hc-notification-root{bottom:calc(76px + env(safe-area-inset-bottom,0px))!important}
      body.hc-chat #bar{padding-bottom:10px!important}
      body.hc-chat #hc-notification-root{bottom:auto!important;top:62px}
      body.hc-chat #hc-notification-panel{bottom:auto!important;top:68px}
    }`;
  document.head.appendChild(style);
  const page = location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  if (page === "chat") document.body.classList.add("hc-chat");
  const bar = document.createElement("nav");
  bar.id = "hc-tabbar";
  bar.setAttribute("aria-label", "Navigation principale");
  for (const [name, icon, label] of [["index","🏠","Accueil"],["community","📰","Communauté"],["chat","💬","Chat"],["members","👥","Membres"],["profile","👤","Profil"]]) {
    const a = document.createElement("a"), i = document.createElement("span");
    a.href = "/" + name + ".html";
    i.textContent = icon;
    a.append(i, label);
    if (page === name) a.setAttribute("aria-current", "page");
    bar.appendChild(a);
  }
  // Les styles des pages ciblent la balise nav : on les neutralise ici.
  bar.style.cssText = "flex-direction:row;gap:0;overflow:visible;margin:0;top:auto;width:auto";
  document.body.appendChild(bar);
})();
