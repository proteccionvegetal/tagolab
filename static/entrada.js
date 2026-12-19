(() => {
 const overlay = document.querySelector('.intro');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const hide = () => { overlay.hidden = true; };
 if (reduced.matches || new URLSearchParams(location.search).has('sin-intro')) return;
 overlay.addEventListener('animationend', e => { if(e.target === overlay) hide(); });
 document.addEventListener('keydown', e => { if(e.key === 'Escape') hide(); });
 reduced.addEventListener('change', e => { if(e.matches) hide(); });
 const image = overlay.querySelector('img');
 image.decode().then(() => { if(!reduced.matches) overlay.hidden=false; }).catch(hide);
})();