
// Return to the exact institutional portal, only in the originating visit.
(() => {
  const current = new URL(location.href);
  const key = "origen", value = "proteccion-vegetal";
  const scope = new URL(".", current);
  const internal = url => url.protocol === current.protocol && url.host === current.host &&
    url.pathname.startsWith(scope.pathname) && /(?:\/|\.html)$/i.test(url.pathname);
  const marked = url => url.searchParams.getAll(key).join(",") === value;
  let referring = null;
  try { referring = new URL(document.referrer); } catch {}
  if (!marked(current)) {
    if (current.searchParams.has(key) || !referring || !internal(referring) || !marked(referring)) return;
    current.searchParams.set(key, value);
    history.replaceState(history.state, "", current.href);
  }
  function ready() {
    if (document.querySelector("[data-pv-return]")) return;
    const link = document.createElement("a");
    link.dataset.pvReturn = "";
    link.href = "https://proteccionvegetal.github.io/lemarscience.github.io/proteccion-vegetal/#inicio";
    link.target = "_top";
    link.setAttribute("aria-label","Volver al inicio de Protección Vegetal");
    link.title = "Volver al inicio de Protección Vegetal";
    const mark = document.createElement("img");
    mark.src = new URL("proteccion-vegetal-regreso.svg", scope).href;
    mark.alt = ""; mark.width = 40; mark.height = 40;
    const label = document.createElement("span");
    label.textContent = "Protección Vegetal";
    link.append(mark, label);
    const style = document.createElement("style");
    style.textContent = '[data-pv-return]{position:fixed;z-index:11000;inset-inline-start:max(12px,env(safe-area-inset-left));bottom:max(12px,env(safe-area-inset-bottom));display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:4px 11px 4px 5px;border:1px solid #aebfc6;border-radius:25px;background:#fff;color:#14374e;font:700 14px/1.25 system-ui,sans-serif;text-decoration:none;box-shadow:0 3px 12px #102b3a30}[data-pv-return] img{display:block;width:40px;height:40px;object-fit:contain}[data-pv-return]:focus-visible{outline:3px solid #1d6991;outline-offset:2px}@media(max-width:360px){[data-pv-return]{padding-inline:4px}[data-pv-return] span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}}';
    document.head.append(style);
    document.body.append(link);
    function markAnchor(a) {
      if (a.hasAttribute("download") || a.hasAttribute("data-pv-return")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      let u; try { u = new URL(href, document.baseURI); } catch { return; }
      if (!internal(u) || marked(u)) return;
      u.searchParams.set(key, value); a.setAttribute("href",u.href);
    }
    document.querySelectorAll("a[href]").forEach(markAnchor);
    const watch = new MutationObserver(events => {
      for (const event of events) {
        if (event.type==="attributes") markAnchor(event.target);
        else for(const node of event.addedNodes) if(node.nodeType===1){
          if(node.matches("a[href]")) markAnchor(node);
          node.querySelectorAll("a[href]").forEach(markAnchor);
        }
      }
    });
    watch.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["href"]});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready,{once:true});
  else ready();
})();

