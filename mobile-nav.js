(() => {
  if (document.getElementById("hc-tabbar")) return;
  const style = document.createElement("style");
  style.textContent = `
    #hc-tabbar{display:none}
    @media(max-width:759px){
      #hc-tabbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:99990;background:#100f0d;border-top:1px solid #292720;padding-bottom:env(safe-area-inset-bottom,0px)}
      #hc-tabbar a{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:60px;gap:2px;font:11px Arial,sans-serif;color:#b5a883;text-decoration:none}
      #hc-tabbar a span{font-size:20px;line-height:1}
      #hc-tabbar a[aria-current]{color:#e4b125;font-weight:bold;background:#181613}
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
  for (const [name,icon,label] of [["discussions","💬","Discussions"],["groupes","👥","Groupes"],["appels","📞","Appels"],["trio","🎯","Trio"],["outils","🧰","Outils"]]) {
    const a = document.createElement("a"), i = document.createElement("span");
    a.href = "/index.html#" + name;
    i.textContent = icon;
    a.append(i, label);
    if (name === ((page === "chat" || page === "messages") ? "discussions" : page === "groupes" ? "groupes" : page === "messages" ? "discussions" : "outils")) a.setAttribute("aria-current", "page");
    bar.appendChild(a);
  }
  // Les styles des pages ciblent la balise nav : on les neutralise ici.
  bar.style.cssText = "flex-direction:row;gap:0;overflow:visible;margin:0;top:auto;width:auto";
  document.body.appendChild(bar);
})();
