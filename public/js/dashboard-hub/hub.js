/*
 * Cargador de secciones de la copia del HUB.
 * Un solo marco (index.html: barra lateral, pestañas de arriba, filtros y contenido) y cada sección en su carpeta:
 *   secciones/team-sales/   → pestaña "Team Sales"
 *   secciones/fastgem/      → pestaña "Fastgem"
 *   secciones/fastgem-leads/→ pestaña "Fastgem Leads"
 * Se carga UNA sección a la vez (las dos usan los mismos contenedores y el nombre window.Model), así no chocan.
 * La sección se elige con la dirección: index.html#team-sales, #fastgem o #fastgem-leads (por defecto, la última abierta).
 * Para agregar Ring Central: crear su carpeta en secciones/ y registrarla aquí.
 */
(function () {
  const SECCIONES = {
    'team-sales': {
      tab: 'Team Sales',
      title: 'Team Sales — HUB ALLITECH (copia)',
      nota: 'Esta página es una copia independiente de la pestaña Team Sales. No modifica el HUB original.',
      version: 'v1.30.0 · copia Team Sales',
      css: [],
      js: ['js/bar-labels.js', 'js/csv.js', 'js/granular.js', 'js/series-picker.js', 'secciones/team-sales/js/data-real.js', 'secciones/team-sales/js/data-model.js', 'secciones/team-sales/js/app.js'],
    },
    fastgem: {
      tab: 'Fastgem',
      title: 'Fastgem — HUB ALLITECH (copia)',
      nota: 'Esta página es una copia independiente de la pestaña Fastgem. No modifica el HUB original.',
      version: 'v1.30.0 · copia Fastgem',
      css: ['secciones/fastgem/css/fastgem.css'],
      js: ['js/bar-labels.js', 'js/csv.js', 'js/granular.js', 'js/series-picker.js', 'secciones/fastgem/js/usa-geo.js', 'secciones/fastgem/js/city-cluster.js', 'secciones/fastgem/js/data-real.js', 'secciones/fastgem/js/data-model.js', 'secciones/fastgem/js/app.js'],
    },
    'fastgem-leads': {
      tab: 'Fastgem Leads',
      title: 'Fastgem Leads — HUB ALLITECH (copia)',
      nota: 'Esta página es una copia independiente de la pestaña Fastgem Leads. No modifica el HUB original.',
      version: 'v1.30.0 · copia Fastgem Leads',
      // Reutiliza los estilos y el mapa de estados de Fastgem (mismos componentes); lo propio va en su carpeta.
      css: ['secciones/fastgem/css/fastgem.css', 'secciones/fastgem-leads/css/fastgem-leads.css'],
      // Leads solo usa el mapa de estados (en Looker "Ubicación leads" no tiene mapa de ciudades).
      js: ['js/bar-labels.js', 'js/csv.js', 'js/granular.js', 'secciones/fastgem/js/usa-geo.js', 'secciones/fastgem-leads/js/data-real.js', 'secciones/fastgem-leads/js/data-model.js', 'secciones/fastgem-leads/js/app.js'],
    },
    'ring-central': {
      tab: 'Ring Central',
      title: 'Ring Central — HUB ALLITECH (copia)',
      nota: 'Esta página es una copia independiente de la pestaña Ring Central. No modifica el HUB original.',
      version: 'v1.30.0 · copia Ring Central',
      css: ['secciones/fastgem/css/fastgem.css', 'secciones/ring-central/css/ring-central.css'],
      js: ['js/bar-labels.js', 'js/csv.js', 'js/granular.js', 'js/series-picker.js', 'secciones/ring-central/js/data-real.js', 'secciones/ring-central/js/data-model.js', 'secciones/ring-central/js/app.js'],
    },
  };
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const fromHash = location.hash.replace('#', '');
  const id = SECCIONES[fromHash] ? fromHash : SECCIONES[store.get('hub-seccion')] ? store.get('hub-seccion') : 'team-sales';
  const S = SECCIONES[id];
  store.set('hub-seccion', id);
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  window.HUB_SECCION = id;

  // Marco: título, nota de copia, versión y pestaña activa
  document.title = S.title;
  const nota = document.querySelector('#copyNoteText'); if (nota) nota.textContent = S.nota;
  const ver = document.querySelector('#versionLabel'); if (ver) ver.textContent = S.version;
  document.querySelectorAll('.pills [data-seccion]').forEach((b) => {
    const on = b.dataset.seccion === id;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    // Cambiar de sección = recargar el marco con la otra sección (cada una arranca limpia, sin restos de la anterior).
    b.addEventListener('click', () => { if (!on) { if (window.Loader) Loader.show(`Abriendo ${b.textContent.trim()}`); store.set('hub-seccion', b.dataset.seccion); location.hash = b.dataset.seccion; location.reload(); } });
  });
  window.addEventListener('hashchange', () => { if (SECCIONES[location.hash.slice(1)] && location.hash.slice(1) !== id) location.reload(); });

  // Archivos de la sección: estilos y scripts en orden (async = false conserva el orden de ejecución).
  // "?v=" evita que el navegador use una versión vieja guardada en caché (copia de trabajo: los archivos cambian seguido).
  // En la integración al HUB esto lo resuelve el empaquetado del proyecto.
  const v = '?v=' + Date.now();
  S.css.forEach((href) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + v; document.head.appendChild(l); });
  // Animación de carga (js/loader.js) mientras se cargan los archivos y se dibuja la sección; se oculta al terminar el último.
  if (window.Loader) Loader.show(`Abriendo ${S.tab}`);
  S.js.forEach((src, i) => {
    const s = document.createElement('script'); s.src = src + v; s.async = false;
    if (i === S.js.length - 1) { s.onload = () => window.Loader && Loader.hide(700); s.onerror = () => window.Loader && Loader.hide(0); }
    document.body.appendChild(s);
  });
})();
