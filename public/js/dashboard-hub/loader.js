/*
 * Animación de carga del dashboard (17/11, pedido del usuario): el logo del HUB con barras que suben y bajan y un anillo
 * que gira mientras se procesa. SVG + animación CSS (estilos en css/styles.css, bloque "Carga"). Común a todas las secciones.
 *
 *   Loader.show(msg)  → muestra la capa (msg: texto bajo "Cargando").
 *   Loader.hide(min)  → la oculta, dejándola visible al menos `min` ms para que no parpadee.
 *   Loader.run(fn, msg) → muestra la capa, deja pintar la animación (2 cuadros) y ejecuta fn; al terminar la oculta.
 *
 * index.html la carga antes de js/hub.js; hub.js la muestra al abrir la sección y la oculta cuando la sección terminó de
 * dibujarse. Las secciones la usan al cambiar el período (Anual, Trimestre…), que es lo que más se demora.
 */
(function () {
  // Versión 2 (17/11, pedido del usuario: "algo más clásico y enfocado a este proyecto"): el logo del HUB (cuadro con
  // barras, el de la barra lateral) con sus barras subiendo y bajando como un gráfico que se calcula, y un anillo que gira.
  const BARS = [[38, 0], [52, 0.15], [66, 0.3], [80, 0.45]]; // [x, retraso en s]
  const SVG = `<svg class="ld-mark" viewBox="0 0 120 120" aria-hidden="true">
    <defs><linearGradient id="ldGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="ld-g1" /><stop offset="1" class="ld-g2" /></linearGradient></defs>
    <circle cx="60" cy="60" r="54" class="ld-track" />
    <circle cx="60" cy="60" r="54" class="ld-arc" pathLength="100" />
    <rect x="28" y="28" width="64" height="64" rx="18" fill="url(#ldGrad)" class="ld-box" />
    ${BARS.map(([x, d]) => `<rect x="${x - 4.5}" y="40" width="9" height="40" rx="4.5" class="ld-bar" style="animation-delay:${d}s" />`).join('')}
  </svg>`;

  let el = null, shownAt = 0, hideT = null;
  function getTargetContainer() {
    const isVisible = (c) => c && c.style.display !== 'none' && getComputedStyle(c).display !== 'none';
    const dyn = document.getElementById('mktHubDynamicContainer');
    if (isVisible(dyn)) return dyn;
    const mkt = document.getElementById('mktMarketingContainer');
    if (isVisible(mkt)) return mkt;
    const main = document.getElementById('mainContent');
    if (isVisible(main)) return main;
    return document.body;
  }
  function ensure() {
    const container = getTargetContainer();
    const isScoped = container !== document.body;
    if (el) {
      if (el.parentNode !== container) {
        container.appendChild(el);
      }
      el.classList.toggle('ld-scoped', isScoped);
      return el;
    }
    el = document.createElement('div');
    el.className = 'ld-ov' + (isScoped ? ' ld-scoped' : '');
    el.id = 'loader';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `<div class="ld-card">${SVG}<div class="ld-t">Cargando<span class="ld-dots" aria-hidden="true"><i></i><i></i><i></i></span></div><div class="ld-sub"></div></div>`;
    if (isScoped && getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
    }
    container.appendChild(el);
    return el;
  }
  function show(msg = 'Procesando datos') {
    const e = ensure();
    clearTimeout(hideT);
    hideT = null;
    const container = e.parentNode;
    if (e.classList.contains('ld-scoped') && container) {
      if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
      if (container.offsetHeight < 360) container.style.minHeight = '420px';
    }
    const sub = e.querySelector('.ld-sub');
    if (sub) sub.textContent = msg;
    if (!e.classList.contains('show')) { shownAt = performance.now(); e.classList.add('show'); }
  }
  function hide(min = 500) {
    if (!el) return;
    clearTimeout(hideT);
    const elapsed = performance.now() - shownAt;
    const delay = Math.max(0, min - elapsed);
    hideT = setTimeout(() => {
      el.classList.remove('show');
      const container = el.parentNode;
      if (container && container.id === 'mktHubDynamicContainer') {
        container.style.minHeight = '';
      }
      hideT = null;
    }, delay);
  }
  // Deja que el navegador pinte la capa antes de un cálculo largo (si no, la animación aparece cuando ya terminó).
  // Soporta funciones síncronas y asíncronas (async/Promise) para mantener el loader visible durante fetch de datos.
  function run(fn, msg) {
    show(msg);
    return new Promise((resolve, reject) => requestAnimationFrame(() => requestAnimationFrame(async () => {
      try {
        const res = await Promise.resolve().then(() => fn());
        resolve(res);
      } catch (err) {
        reject(err);
        console.error(err);
      } finally {
        hide(450);
      }
    })));
  }
  window.Loader = { show, hide, run };
})();
