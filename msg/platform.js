/* Sociax : pont site web / application native (Capacitor).
   Sur le site il ne fait presque rien. Dans l'application Android ou iPhone il branche le bouton retour,
   le Push natif, le retour tactile et l'ouverture des liens. Voir APPLICATION.md. */
(() => {
  "use strict";
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const plug = n => (cap && cap.Plugins && cap.Plugins[n]) || null;
  const name = native ? cap.getPlatform() : "web";
  const root = document.documentElement;
  root.classList.toggle("native", native);
  if (name === "ios") root.classList.add("ios");
  if (name === "android") root.classList.add("android");

  window.Platform = {
    native, name,
    // fn() renvoie true si elle a géré le retour ; sinon l'application se ferme (Android)
    onBack(fn) {
      const App = plug("App");
      if (native && App) App.addListener("backButton", () => { if (!fn()) App.exitApp(); });
    },
    // register(jeton) est appelée avec le jeton de l'appareil ; renvoie false hors application
    async registerPush(register) {
      const PN = plug("PushNotifications");
      if (!native || !PN) return false;
      const perm = await PN.requestPermissions();
      if (perm.receive !== "granted") return false;
      PN.addListener("registration", t => register(t.value));
      await PN.register();
      return true;
    },
    openExternal(url) { const B = plug("Browser"); if (native && B) B.open({ url }); else window.open(url, "_blank", "noopener"); },
    share(data) { const S = plug("Share"); return native && S ? S.share(data) : navigator.share ? navigator.share(data) : Promise.reject(new Error("Partage indisponible")); },
    haptic() { const H = plug("Haptics"); if (native && H) H.impact({ style: "LIGHT" }); else navigator.vibrate && navigator.vibrate(10); },
    async ready() {
      const SB = plug("StatusBar"), SS = plug("SplashScreen");
      try { if (native && SB) { await SB.setStyle({ style: "DARK" }); if (name === "android") await SB.setBackgroundColor({ color: "#17212b" }); } } catch (e) { /* facultatif */ }
      try { if (native && SS) SS.hide(); } catch (e) { /* facultatif */ }
    }
  };
})();
