"use strict";

(() => {
  const intro = document.querySelector(".tagolab-intro");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) return;

  let dismissed = false;
  const dismiss = () => {
    dismissed = true;
    intro.hidden = true;
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("focusin", dismiss);
    motion.removeEventListener("change", dismiss);
  };
  const onKey = event => {
    if (event.key === "Escape") dismiss();
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("focusin", dismiss);
  motion.addEventListener("change", dismiss);
  intro.addEventListener("animationend", event => {
    if (event.target === intro) dismiss();
  });

  intro.querySelector(".tagolab-placa").decode().then(() => {
    if (!dismissed) intro.hidden = false;
  }, dismiss);
})();
