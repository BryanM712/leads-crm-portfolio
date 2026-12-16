/*
 * Tarjeta de casillas al costado de una gráfica de áreas apiladas (pedido del usuario 17/11: la de "Lead Rep" junto a
 * "Ventas" de Fastgem, en todas las gráficas de ese tipo). Común a las secciones; la carga js/hub.js.
 *
 * No es un filtro de la página: solo muestra u oculta series de SU gráfica (el total del día se recalcula).
 * Mismo aspecto que las listas-filtro de Looker: "Todos", casilla y color por serie, su total y "Solamente" al pasar el mouse.
 * Abajo, "Desmarcar todo" y "Sel. todo". Como solo cambia lo que se ve, aquí sí puede quedar todo desmarcado
 * (la gráfica muestra el aviso "Marca al menos una…").
 *
 *   SeriesPicker.attach(box, { label, col, items: [{ v, t, n, sw }], off: Set, onChange, chart })
 *     off: Set con las series ocultas (lo guarda la sección, así sobrevive a los cambios de filtro).
 *   SeriesPicker.sel(off) → { nombre: false } para ECharts (legend.selected).
 */
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NF = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
  const num = (v) => (v == null ? '—' : NF.format(Math.round(v)));

  // chart: el elemento de la gráfica; con todo desmarcado se le pone encima el aviso "Marca al menos una…".
  function attach(box, { label, col, items, off, onChange, chart = null }) {
    const isOn = (v) => !off.has(v);
    const hint = () => {
      if (!chart) return;
      const none = items.length && items.every((o) => !isOn(o.v));
      let el = chart.querySelector(':scope > .sp-hint');
      if (none && !el) { el = document.createElement('div'); el.className = 'sp-hint'; el.textContent = `Marca al menos una opción en ${label} para verla en la gráfica`; chart.appendChild(el); }
      if (!none && el) el.remove();
    };
    const draw = () => {
      const all = items.every((o) => isOn(o.v)), none = items.every((o) => !isOn(o.v));
      box.innerHTML = `<div class="sf-head dd-opt ${all ? 'on' : ''}" role="checkbox" aria-checked="${all}" tabindex="0"><span class="box"></span><span>Todos</span><span class="sf-col">${esc(col)}</span></div>
        <div class="sf-list" role="listbox" aria-multiselectable="true" aria-label="${esc(label)}">${items.map((o) => `<div class="dd-opt sf-row ${isOn(o.v) ? 'on' : ''}" role="option" aria-selected="${isOn(o.v)}" tabindex="0" data-v="${esc(o.v)}"><span class="box"></span><span class="sw" style="background:${o.sw}"></span><span class="sf-t" title="${esc(o.t)}">${esc(o.t)}</span><span class="sf-n num">${o.nTxt != null ? esc(o.nTxt) : num(o.n)}</span><button type="button" class="sf-only" title="Ver solamente ${esc(o.t)}">Solamente</button></div>`).join('')}</div>
        <div class="sf-actions"><button type="button" class="btn sf-clear" ${none ? 'disabled' : ''}>Desmarcar todo</button><button type="button" class="btn sf-all" ${all ? 'disabled' : ''}>Sel. todo</button></div>`;
      const head = box.querySelector('.sf-head');
      const selAll = () => { if (!all) { off.clear(); draw(); onChange(); } };
      head.addEventListener('click', selAll);
      head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selAll(); } });
      // "Desmarcar todo" (17/11, pedido del usuario): deja la lista vacía para marcar luego solo las que se quieren ver.
      // Aquí sí se permite (no es un filtro de la página, solo lo que se ve en la gráfica).
      box.querySelector('.sf-clear').addEventListener('click', () => { items.forEach((o) => off.add(o.v)); draw(); onChange(); });
      box.querySelector('.sf-all').addEventListener('click', selAll);
      requestAnimationFrame(hint);
      box.querySelectorAll('.sf-row').forEach((row) => {
        const v = row.dataset.v;
        const toggleMulti = () => {
          isOn(v) ? off.add(v) : off.delete(v);
          draw(); onChange(); box.querySelector(`.sf-row[data-v="${CSS.escape(v)}"]`)?.focus();
        };
        const selectOnly = () => {
          const activeCount = items.filter((o) => isOn(o.v)).length;
          if (isOn(v) && activeCount === 1) {
            off.clear();
          } else {
            off.clear();
            items.forEach((o) => { if (o.v !== v) off.add(o.v); });
          }
          draw(); onChange(); box.querySelector(`.sf-row[data-v="${CSS.escape(v)}"]`)?.focus();
        };
        row.addEventListener('click', (e) => {
          if (e.target.closest('.sf-only')) { off.clear(); items.forEach((o) => { if (o.v !== v) off.add(o.v); }); draw(); onChange(); return; }
          if (e.ctrlKey || e.metaKey) toggleMulti();
          else selectOnly();
        });
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) toggleMulti();
            else selectOnly();
          }
        });
      });
    };
    draw();
  }
  const sel = (off) => Object.fromEntries([...off].map((n) => [n, false]));

  window.SeriesPicker = { attach, sel };
})();
