"use strict";
(() => {
  const frameName = "seccion-del-sitio";
  const isSection = window.name === frameName && window !== parent;
  const root = document.documentElement;
  const sections = new Set(["index.html", "lemarlab.html", "tagolab.html", "visor.html", "presentacion.html", "consultas.html", "crecimiento_graficas.html", "curva_tratamientos.html"]);
  let frame;
  let frameTrigger;
  let suspended = [];
  let preview;

  const siteDirectory = new URL(".", location.href).href;
  let parentFullscreen = false;

  function isLocal(url) {
    return url.protocol === location.protocol && new URL(".", url).href === siteDirectory;
  }

  function sendTo(target, action, value) {
    const origin = location.protocol === "file:" ? "*" : location.origin;
    target.postMessage({ siteNavigation: action, value }, origin);
  }

  const api = {
    active: () => root.matches(":fullscreen"),
    async toggle() {
      if (api.active()) {
        await document.exitFullscreen();
      } else if (typeof ampliarEnsayo === "function") {
        await ampliarEnsayo(root);
      } else {
        await root.requestFullscreen();
      }
    }
  };
  window.NavegacionSitio = api;

  const exit = document.createElement("button");
  exit.type = "button";
  exit.className = "sitio-salir fullscreen-toggle";
  exit.dataset.siteFullscreen = "";
  exit.hidden = true;
  if (window === parent || isSection) document.body.append(exit);
  api.isFullscreen = () => isSection ? parentFullscreen : api.active();

  function syncControls() {
    const active = api.isFullscreen();
    const title = active ? "Salir de pantalla completa" : "Pantalla completa";
    for (const button of document.querySelectorAll("[data-site-fullscreen], #germFullscreen")) {
      button.title = button.id === "ampliarPagina" ? (active ? "Salir de pantalla completa de la página" : "Ampliar página completa") : title;
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(active));
    }
    exit.hidden = !active || [...document.querySelectorAll("[data-site-fullscreen], #germFullscreen")].some(button => button !== exit && button.getClientRects().length > 0);
    if (frame) sendTo(frame.contentWindow, "fullscreen", active);
  }

  window.addEventListener("sitio-fullscreen", syncControls);
  document.addEventListener("fullscreenchange", syncControls);
  window.addEventListener("hashchange", () => requestAnimationFrame(syncControls));
  document.addEventListener("click", async event => {
    if (event.target.closest("[role=tab]")) requestAnimationFrame(syncControls);
    if (!event.target.closest("[data-site-fullscreen], #germFullscreen")) return;
    try {
      if (isSection) sendTo(parent, "toggle");
      else await api.toggle();
    } catch {
      syncControls();
    }
  });
  syncControls();

  function showSection(url) {
    if (frame) frame.remove();
    else {
      suspended = [...document.body.children].filter(element => !element.inert);
      suspended.forEach(element => { element.inert = true; });
    }
    frame = document.createElement("iframe");
    frame.name = frameName;
    frame.className = "sitio-seccion";
    frame.title = "Sección del sitio";
    frame.allowFullscreen = true;
    frame.onload = syncControls;
    frame.src = url;
    document.body.append(frame);
    frame.focus();
  }

  function closeSection() {
    frame?.remove();
    frame = null;
    suspended.forEach(element => { element.inert = false; });
    suspended = [];
    syncControls();
    frameTrigger?.focus({ preventScroll: true });
  }

  window.addEventListener("popstate", event => {
    const url = event.state?.seccionSitio;
    if (url) {
      if (frame?.src !== url) showSection(url);
    } else if (frame) closeSection();
  });

  window.addEventListener("message", event => {
    if (location.protocol !== "file:" && event.origin !== location.origin) return;
    const { siteNavigation, value } = event.data || {};
    if (isSection && event.source === parent && siteNavigation === "fullscreen") {
      parentFullscreen = value === true;
      window.dispatchEvent(new Event("sitio-fullscreen"));
      return;
    }
    if (!frame || event.source !== frame.contentWindow) return;
    if (siteNavigation === "toggle") {
      api.toggle().catch(syncControls);
    } else if (siteNavigation === "ready") syncControls();
    else if (siteNavigation === "open" && typeof value === "string") {
      const url = new URL(value, location.href);
      const page = url.pathname.split("/").pop();
      if (!isLocal(url) || (!sections.has(page) && page)) return;
      const home = new URL(location.href);
      home.hash = "";
      if ((home.href === siteDirectory || home.href === new URL("index.html", siteDirectory).href) &&
          (page === "index.html" || !page) && !url.search) {
        history.pushState(null, "", url.hash || "#inicio");
        closeSection();
        window.dispatchEvent(new Event("hashchange"));
      } else {
        history.pushState({ seccionSitio: url.href }, "");
        showSection(url.href);
      }
    }
  });
  if (isSection) sendTo(parent, "ready");

  function showPreview(content, trigger) {
    if (!preview) {
      preview = document.createElement("dialog");
      preview.className = "sitio-ampliacion";
      preview.setAttribute("aria-label", "Vista ampliada");
      const back = document.createElement("button");
      back.type = "button";
      back.textContent = "← Volver";
      back.onclick = () => preview.close();
      const toolbar = document.createElement("div");
      toolbar.className = "sitio-ampliacion-barra";
      const title = document.createElement("h2");
      title.className = "sitio-ampliacion-titulo";
      title.id = "sitio-ampliacion-titulo";
      preview.removeAttribute("aria-label");
      preview.setAttribute("aria-labelledby", title.id);
      const zoomLabel = document.createElement("label");
      zoomLabel.textContent = "Zoom ";
      const zoom = document.createElement("select");
      zoom.className = "sitio-ampliacion-zoom";
      for (const scale of [100, 125, 150, 200, 300]) {
        zoom.add(new Option(scale === 100 ? "Ajustar" : scale + " %", scale));
      }
      zoomLabel.append(zoom);
      toolbar.append(back, title, zoomLabel);
      const view = document.createElement("div");
      view.className = "sitio-ampliacion-vista";
      zoom.onchange = () => {
        view.style.setProperty("--ampliacion", zoom.value + "%");
        if (zoom.value === "100") view.scrollTo(0, 0);
      };
      preview.append(toolbar, view);
      document.body.append(preview);
    }
    let embeddedFrame;
    try { embeddedFrame = window.frameElement; } catch { /* Visor abierto como archivo. */ }
    embeddedFrame?.classList.add("sitio-marco-ampliado");
    const view = preview.lastElementChild;
    const title = preview.querySelector(".sitio-ampliacion-titulo");
    title.textContent = content.getAttribute("aria-label") ||
      trigger.closest("figure")?.querySelector("figcaption")?.textContent.trim() ||
      content.alt || content.title || "Vista ampliada";
    preview.classList.toggle("sitio-ampliacion-documento", Boolean(trigger.closest("#desarrollo")));
    const zoom = preview.querySelector(".sitio-ampliacion-zoom");
    zoom.value = "100";
    zoom.parentElement.hidden = content.tagName === "IFRAME";
    zoom.onchange();
    view.replaceChildren(content);
    preview.addEventListener("close", () => {
      view.replaceChildren();
      embeddedFrame?.classList.remove("sitio-marco-ampliado");
      trigger.focus({ preventScroll: true });
    }, { once: true });
    preview.showModal();
  }

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href]:not([download])");
    if (!anchor) return;
    const url = new URL(anchor.href, location.href);
    const local = isLocal(url);
    const page = url.pathname.split("/").pop();
    const photoPage = local && page === "foto.html";
    const imageLink = /\.(?:png|jpe?g|webp|svg|gif|avif)$/i.test(url.pathname) ||
      ["data:", "blob:"].includes(url.protocol) && (anchor.target === "_blank" || anchor.querySelector("img"));
    if (photoPage || imageLink) {
      event.preventDefault();
      const media = document.createElement(photoPage ? "iframe" : "img");
      if (photoPage) {
        media.title = "Fotografía del ensayo";
        url.searchParams.set("ampliada", "1");
      }
      else media.alt = anchor.querySelector("img")?.alt || anchor.title || "Imagen ampliada";
      media.src = url.href;
      showPreview(media, anchor);
    } else if (local && (isSection || api.active()) && (sections.has(page) || !page) &&
        (url.pathname !== location.pathname || url.search !== location.search)) {
      event.preventDefault();
      if (isSection) {
        sendTo(parent, "open", url.href);
        return;
      }
      frameTrigger = anchor;
      history.pushState({ seccionSitio: url.href }, "");
      showSection(url.href);
    }
  });

  // Place the control beside each chart, including charts regenerated by filters.
  const chartSelector = "svg.height-profile, svg.means-profile, #germChart svg, #chart.chart svg, #distSvg, #partSvg, #assSvg, #consultaGrafica svg";
  function addChartButtons() {
    for (const chart of document.querySelectorAll(chartSelector)) {
      const position = chart.closest("#germChart") || chart;
      const previous = position.previousElementSibling;
      if (previous?.matches(".sitio-ampliar-grafico")) {
        if (position === chart) continue;
        previous.remove();
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sitio-ampliar-grafico";
      button.textContent = "Ampliar gráfico";
      button.onclick = () => {
        const enlarged = chart.cloneNode(true);
        enlarged.removeAttribute("id");
        showPreview(enlarged, button);
      };
      position.before(button);
    }
  }
  addChartButtons();
  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node =>
      node.nodeType === 1 && !node.closest(".sitio-ampliacion") &&
      (node.matches(chartSelector) || node.querySelector(chartSelector))))) addChartButtons();
  }).observe(document.body, { childList: true, subtree: true });
})();
