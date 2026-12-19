"use strict";
(() => {
  // The embedded graphs use the same footer as the main viewer.
  if (window.parent !== window && window.name !== "seccion-del-sitio") return;

  const credit = document.createElement("footer");
  credit.className = "site-credit";
  credit.setAttribute("aria-label", "Créditos de la tesis");
  credit.innerHTML = `
    <p class="site-credit-institutions">
      <a href="https://www.unne.edu.ar/" target="_blank" rel="noopener">Universidad Nacional del Nordeste</a>
      <span class="site-credit-divider" aria-hidden="true"></span>
      <a href="https://www.agr.unne.edu.ar/" target="_blank" rel="noopener">Facultad de Ciencias Agrarias</a>
    </p>
    <p class="site-credit-authors">© 2026 Gonzalez Leandro Martín y Tarragó, José Ramón <span aria-hidden="true">·</span> Ingeniería Agronómica</p>
  `;

  function placeCredit() {
    const full = document.fullscreenElement;
    const host = full?.matches("#germinacion, #growthLayout") ? full : document.body;
    if (credit.parentElement !== host) host.append(credit);
  }

  placeCredit();
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--site-credit-height", Math.ceil(credit.getBoundingClientRect().height) + "px");
  }).observe(credit);
  document.addEventListener("fullscreenchange", placeCredit);
})();
