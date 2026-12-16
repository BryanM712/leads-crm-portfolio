/*
 * Etiquetas de barras comunes a todas las secciones (pedido del usuario 17/11: "que en las gráficas se muestren los
 * valores, no solo en una parte, y el total; aplica para todas las gráficas de barras").
 *
 * BarLabels.stack(chart, o): barras APILADAS. Después de dibujar, mide cada segmento en píxeles:
 *   - si su número cabe, va dentro del segmento;
 *   - si no cabe, no se pone (17/11: nada de pastillas por fuera; el valor queda en el tooltip);
 *   - el total va al final de la barra (arriba en columnas, a la derecha en barras horizontales).
 *   Se recalcula al ocultar series desde la leyenda y al cambiar el tamaño de la gráfica.
 *   o = {
 *     n,                       número de categorías
 *     horizontal,              true = barras horizontales (valor en X)
 *     segs: [{ id, name, color, ink, values: [..], text: (i) => '…' }],   en el orden de apilado
 *     totalId,                 id de una serie scatter (symbolSize 0) que lleva el total
 *     totalPos(i, vis)         posición del total en el eje de valores (por defecto: suma de los segmentos visibles)
 *     totalText(i, vis)        texto del total (por defecto: la suma con separador de miles)
 *     totalColor, font         color del total y tamaño de letra (11)
 *   }   vis = índices de los segmentos visibles.
 *
 * BarLabels.fitBars(chart, ids, o): barras simples o agrupadas con el número DENTRO de la barra. Si la barra es más
 *   angosta que su número, el número se pone vertical; si tampoco cabe así (barra muy angosta o muy baja), no se pone.
 */
(function () {
  const ctx = document.createElement('canvas').getContext('2d');
  const textW = (s, size = 11, weight = 700) => { ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`; return ctx.measureText(String(s)).width; };
  const NF0 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
  const seriesById = (ch, id) => ch.getModel().getSeries().find((s) => s.id === id);
  // Recalcular también cuando la gráfica cambia de tamaño (tarjeta ampliada, ventana).
  const onResize = (ch, fn) => { const r0 = ch.resize.bind(ch); ch.resize = (...a) => { r0(...a); if (!ch.isDisposed()) fn(); }; };

  function stack(ch, o) {
    const size = o.font || 11;
    let sel = {};
    const visIdx = () => o.segs.map((s, j) => j).filter((j) => sel[o.segs[j].name] !== false);
    const totalPos = o.totalPos || ((i, vis) => vis.reduce((a, j) => a + (+o.segs[j].values[i] || 0), 0));
    const totalText = o.totalText || ((i, vis) => NF0.format(totalPos(i, vis)));

    function apply() {
      if (ch.isDisposed()) return;
      const vis = visIdx();
      const hidden = o.segs.map(() => new Set());
      o.segs.forEach((seg, j) => {
        const sm = seriesById(ch, seg.id);
        if (!sm || !vis.includes(j)) return;
        const data = sm.getData();
        for (let i = 0; i < o.n; i++) {
          if (!+seg.values[i]) continue;
          const L = data.getItemLayout(i);
          if (!L) { hidden[j].add(i); continue; }
          const w = Math.abs(L.width), h = Math.abs(L.height), need = textW(seg.text(i), size) + 8;
          const fits = o.horizontal ? w >= need && h >= size + 2 : w >= need && h >= size + 6;
          if (!fits) hidden[j].add(i);
        }
      });
      // Si un segmento no deja leer su número, no se pone (pedido del usuario 17/11: nada de pastillas por fuera,
      // es mucha información). Solo queda el total al final de la barra; el valor sigue en el tooltip.
      const rich = { t: { color: o.totalColor, fontWeight: 800, fontSize: size + 0.5, lineHeight: size + 6 } };
      const label = (i) => (vis.length ? `{t|${totalText(i, vis)}}` : '');
      const pos = Array.from({ length: o.n }, (_, i) => (vis.length ? totalPos(i, vis) : 0));
      ch.setOption({
        series: [
          ...o.segs.map((seg, j) => ({ id: seg.id, label: { formatter: (p) => (hidden[j].has(p.dataIndex) || !+p.value ? '' : seg.text(p.dataIndex)) } })),
          { id: o.totalId, data: pos.map((v, i) => (o.horizontal ? [v, i] : [i, v])), label: { rich, formatter: (p) => label(p.dataIndex) } },
        ],
      });
    }
    ch.on('legendselectchanged', (e) => { sel = e.selected || {}; requestAnimationFrame(apply); });
    onResize(ch, apply);
    apply();
    return { refresh: apply };
  }

  function fitBars(ch, ids, o = {}) {
    const size = o.font || 11;
    const orig = {};  // formateador original de la etiqueta de cada serie
    function apply() {
      if (ch.isDisposed()) return;
      const upd = [];
      ids.forEach((id) => {
        const sm = seriesById(ch, id);
        if (!sm) return;
        if (!(id in orig)) orig[id] = sm.get(['label', 'formatter']);
        const data = sm.getData();
        let barW = Infinity, maxText = 0;
        for (let i = 0; i < data.count(); i++) {
          const L = data.getItemLayout(i); if (L) barW = Math.min(barW, Math.abs(L.width));
          const txt = o.text(id, i);
          if (txt) maxText = Math.max(maxText, textW(txt, size));
        }
        // flat: cabe derecho · vertical: se gira 90° dentro de la barra · ninguno: la barra es más angosta que la
        // letra, así que el número no se pone (pedido del usuario 17/11: nada de números por fuera de la barra).
        const mode = barW >= maxText + 6 ? 'flat' : barW >= size + 3 ? 'vertical' : 'none';
        // Además, cada barra demasiado baja para su número tampoco lo lleva (sigue en el tooltip). Solo aplica a los
        // números que van DENTRO de la barra; los que van encima (Ventas, como en Looker) no dependen del alto.
        const pos = sm.get(['label', 'position']);
        const inside = !['top', 'bottom', 'left', 'right'].includes(pos);
        const hide = new Set();
        for (let i = 0; inside && i < data.count(); i++) {
          const L = data.getItemLayout(i), txt = o.text(id, i);
          if (!L || !txt) continue;
          const h = Math.abs(L.height);
          if (mode === 'flat' ? h < size + 6 : h < textW(txt, size) + 10) hide.add(i);
        }
        const f0 = orig[id];
        const formatter = (p) => (hide.has(p.dataIndex) ? '' : typeof f0 === 'function' ? f0(p) : p.value);
        const align = pos === 'insideTop' ? 'right' : 'left'; // girado: se lee de abajo hacia arriba desde la base (o hacia el tope)
        if (mode === 'none') upd.push({ id, label: { show: false } });
        else if (mode === 'flat') upd.push({ id, label: { show: true, formatter, rotate: 0, align: 'center', verticalAlign: 'middle' } });
        else upd.push({ id, label: { show: true, formatter, rotate: 90, align, verticalAlign: 'middle' } });
      });
      if (upd.length) ch.setOption({ series: upd });
    }
    ch.on('legendselectchanged', () => requestAnimationFrame(apply));
    onResize(ch, apply);
    apply();
    return { refresh: apply };
  }

  window.BarLabels = { stack, fitBars, textW };
})();
