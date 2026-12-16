/*
 * Mapa de ciudades agrupado y con zoom (compartido por Fastgem y Fastgem Leads).
 *
 * Por qué (pedido del usuario 13/11): 613 círculos con sombra difuminada (un <filter> SVG por punto) daban lag
 * y se tapaban entre sí. Ahora:
 *   - Las ciudades que en pantalla quedan a menos de RADIUS px se juntan en un círculo con el total (agrupación por zoom).
 *   - Zoom con los botones + / − / ver todo, con Ctrl + rueda (o pellizco) y con clic en un grupo. Al acercar, los grupos
 *     se separan hasta mostrar ciudad por ciudad. La rueda sola sigue moviendo la página.
 *   - Arrastrar para moverse solo cuando hay zoom (a zoom 1 no atrapa el desplazamiento de la página en el celular).
 *   - Una ciudad marcada nunca queda dentro de un grupo: sale sola, con su nombre.
 *
 * Contrato con la gráfica (la arma cada sección, con sus tooltips y colores):
 *   geo 0 con el mapa · serie 0 id 'ci' = ciudades (value [lng, lat, peso]) · serie 1 id 'cl' = grupos (data vacía).
 * Uso: CityCluster.attach(chart, el, { pts: [{ xy, w }], citySize(w), clusterSize(suma) }) → api
 *   api.clusterOf(k) → índice del grupo (serie 'cl') que contiene la ciudad k, o undefined si se ve sola.
 */
(function () {
  const RADIUS = 34; // px en pantalla: más cerca que esto, se agrupan
  // Niveles fijos de zoom: 1, 2, 4, 8 agrupan; en 16 (máximo) se ve ciudad por ciudad.
  // Los grupos se arman una sola vez y ANIDADOS (cada grupo de un nivel es la unión de grupos del nivel siguiente):
  // dentro de un nivel los números no cambian, y al pasar al siguiente un círculo solo se divide en otros que suman lo mismo
  // (pedido del usuario 13/11: "¿por qué cada que se hace zoom se cambia el valor del número?").
  const LEVELS = 4;
  const MAX_ZOOM = 2 ** LEVELS;
  const STEP = 2; // cada clic en + / − = un nivel
  const REF = [[-120, 38], [-75, 38]]; // dos puntos fijos para saber si cambió la escala en pantalla

  const SVG = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    in: SVG('<path d="M12 5v14M5 12h14"/>'),
    out: SVG('<path d="M5 12h14"/>'),
    home: SVG('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    // mano abierta (aviso de arrastre)
    hand: SVG('<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>'),
  };

  function attach(ch, el, o) {
    const st = { hidden: new Set(), clusterOf: new Map(), pinned: new Set(), scale: 0, roam: null, tree: null, level: null };
    const geoModel = () => { try { return ch.getModel().getComponent('geo', 0); } catch (e) { return null; } };
    const zoomNow = () => { const m = geoModel(); return (m && m.get('zoom')) || 1; };
    const px = (xy) => ch.convertToPixel({ geoIndex: 0 }, xy);
    const midPx = () => [el.clientWidth / 2, el.clientHeight / 2]; // el cuadro del mapa es simétrico: su centro es el de la vista
    const scaleNow = () => { const a = px(REF[0]), b = px(REF[1]); return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0; };
    const home = ch.convertFromPixel({ geoIndex: 0 }, midPx()); // centro inicial, para "ver todo"

    const levelOf = (z) => Math.min(LEVELS, Math.floor(Math.log2(z) + 1e-6));

    // Árbol de grupos en coordenadas del mapa (grados), del nivel más fino al más grueso: cada nivel agrupa los nodos
    // del nivel siguiente (de mayor a menor peso, cada uno se une al primer nodo cercano), así quedan anidados.
    function buildTree() {
      const degPx = scaleNow() / zoomNow() / Math.abs(REF[1][0] - REF[0][0]); // px por grado a zoom 1
      let nodes = o.pts.map((p, k) => ({ x: p.xy[0], y: p.xy[1], w: p.w, m: [k] })).filter((n) => !st.pinned.has(n.m[0]));
      const tree = [];
      for (let L = LEVELS - 1; L >= 0; L--) {
        const r = RADIUS / (degPx * 2 ** L);
        const seeds = [];
        [...nodes].sort((a, b) => b.w - a.w).forEach((n) => {
          const s = seeds.find((g) => Math.hypot(n.x - g.x, n.y - g.y) < r);
          if (s) s.n.push(n); else seeds.push({ x: n.x, y: n.y, n: [n] });
        });
        nodes = seeds.map((s) => {
          if (s.n.length === 1) return s.n[0];
          let W = 0, x = 0, y = 0, w = 0; const m = [];
          s.n.forEach((n) => { const q = Math.max(1, n.w); W += q; x += n.x * q; y += n.y * q; w += n.w; m.push(...n.m); });
          return { x: x / W, y: y / W, w, m };
        });
        tree[L] = nodes;
      }
      st.tree = tree;
    }

    function compute() {
      const hidden = new Set(), clusterOf = new Map(), groups = [];
      const L = levelOf(zoomNow());
      if (L < LEVELS) {
        st.tree[L].filter((n) => n.m.length > 1).forEach((n) => {
          n.m.forEach((k) => { hidden.add(k); clusterOf.set(k, groups.length); });
          groups.push({ value: [n.x, n.y, n.w], members: n.m });
        });
      }
      return { hidden, clusterOf, groups, level: L };
    }

    function apply() {
      if (ch.isDisposed()) return;
      const r = compute();
      st.hidden = r.hidden; st.clusterOf = r.clusterOf; st.level = r.level;
      const z = zoomNow();
      const roam = z > 1.02 ? true : 'scale';
      const geo = { roam };
      if (z <= 1.02) Object.assign(geo, { zoom: 1, center: home }); // de vuelta a zoom 1: el mapa se recentra
      ch.setOption({
        geo,
        series: [
          { id: 'ci', symbolSize: (v, p) => (st.hidden.has(p.dataIndex) ? 0 : o.citySize(v[2])) },
          { id: 'cl', data: r.groups.map((g) => ({ value: g.value, members: g.members, symbolSize: o.clusterSize(g.value[2]) })) },
        ],
      });
      st.roam = roam;
      syncButtons();
    }
    const degPxNow = () => scaleNow() / zoomNow(); // escala a zoom 1: cambia solo si cambia el tamaño del mapa
    function rebuild() { if (ch.isDisposed()) return; st.scale = degPxNow(); buildTree(); apply(); }

    function zoomTo(z, center) {
      z = Math.min(MAX_ZOOM, Math.max(1, z));
      ch.setOption({ geo: { zoom: z, center: z <= 1.001 ? home : center || ch.convertFromPixel({ geoIndex: 0 }, midPx()) } });
      apply();
    }

    // Controles: + / − / ver todo, sobre la esquina del mapa
    const stage = el.parentElement;
    stage.classList.add('map-stage');
    const bar = document.createElement('div');
    bar.className = 'map-zoom';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Zoom del mapa');
    bar.innerHTML = `<button type="button" data-z="in" title="Acercar" aria-label="Acercar">${ICONS.in}</button><button type="button" data-z="out" title="Alejar" aria-label="Alejar">${ICONS.out}</button><button type="button" data-z="home" title="Ver todo el mapa" aria-label="Ver todo el mapa">${ICONS.home}</button>`;
    stage.appendChild(bar);
    const hint = document.createElement('div');
    hint.className = 'map-hint';
    hint.setAttribute('aria-hidden', 'true');
    hint.textContent = 'Usa Ctrl + rueda para acercar el mapa';
    stage.appendChild(hint);
    const pan = document.createElement('div');
    pan.className = 'map-hint map-pan';
    pan.setAttribute('aria-hidden', 'true');
    pan.innerHTML = `${ICONS.hand} Arrastra para mover el mapa`;
    stage.appendChild(pan);
    let panT;
    // Cursor de mano sobre el fondo del mapa cuando hay zoom (sobre ciudades y grupos sigue la mano de clic)
    const zr = ch.getZr();
    let dragging = false;
    const zoomed = () => zoomNow() > 1.02;
    zr.on('mousemove', (e) => { if (!e.target && zoomed()) zr.setCursorStyle(dragging ? 'grabbing' : 'grab'); });
    zr.on('mousedown', (e) => { if (!e.target && zoomed()) { dragging = true; zr.setCursorStyle('grabbing'); pan.classList.remove('show'); } });
    zr.on('mouseup', (e) => { dragging = false; if (!e.target && zoomed()) zr.setCursorStyle('grab'); });
    zr.on('globalout', () => { dragging = false; });
    const btn = (k) => bar.querySelector(`[data-z="${k}"]`);
    function syncButtons() {
      const z = zoomNow(); btn('in').disabled = z >= MAX_ZOOM - 0.01; btn('out').disabled = btn('home').disabled = z <= 1.02;
      // Con zoom se puede arrastrar: mano en el cursor y aviso "Arrastra para mover el mapa" (pedido del usuario 17/11)
      const was = stage.classList.contains('zoomed');
      stage.classList.toggle('zoomed', z > 1.02);
      if (z > 1.02 && !was) { pan.classList.add('show'); clearTimeout(panT); panT = setTimeout(() => pan.classList.remove('show'), 2600); }
      if (z <= 1.02) pan.classList.remove('show');
    }
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      // + / − saltan a los niveles fijos (1, 2, 4, 8, 16), aunque antes se haya acercado con la rueda a un punto intermedio.
      const z = zoomNow(), L = levelOf(z);
      if (b.dataset.z === 'in') zoomTo(STEP ** (L + 1)); else if (b.dataset.z === 'out') zoomTo(z > STEP ** L + 0.01 ? STEP ** L : STEP ** (L - 1)); else zoomTo(1);
    });

    // Rueda: sola desplaza la página (no llega a la gráfica); con Ctrl/⌘ o pellizco del trackpad, zoom del mapa.
    let hintT;
    el.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); return; }
      e.stopPropagation();
      hint.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => hint.classList.remove('show'), 1400);
    }, { capture: true, passive: false });

    // Zoom o arrastre del usuario: solo se reagrupa si cambió el nivel (o si volvió a zoom 1, para recentrar).
    let roamT;
    ch.on('georoam', () => { clearTimeout(roamT); roamT = setTimeout(() => { if (ch.isDisposed()) return; const z = zoomNow(); if (levelOf(z) !== st.level || (z <= 1.02) !== (st.roam !== true)) apply(); else syncButtons(); }, 90); });
    // Clic en un grupo: acerca al nivel siguiente, centrado en él (el grupo se divide en sus partes).
    ch.on('click', { seriesId: 'cl' }, (p) => zoomTo(STEP ** (levelOf(zoomNow()) + 1), p.value.slice(0, 2)));
    // Una ciudad marcada sale de su grupo (los grupos que la contenían bajan en lo que vale la ciudad).
    ch.on('selectchanged', (e) => {
      const s = (e.selected || []).find((x) => x.seriesIndex === 0);
      const next = new Set(s ? s.dataIndex : []);
      if (next.size === st.pinned.size && [...next].every((k) => st.pinned.has(k))) return;
      st.pinned = next; buildTree(); apply();
    });
    // Tarjeta ampliada o ventana con otro tamaño: cambia la escala en pantalla y se rearma el árbol.
    const resize0 = ch.resize.bind(ch);
    ch.resize = (...a) => { resize0(...a); if (!ch.isDisposed() && Math.abs(degPxNow() / (st.scale || 1) - 1) > 0.01) rebuild(); };

    rebuild();
    return { clusterOf: (k) => st.clusterOf.get(k), refresh: rebuild };
  }

  window.CityCluster = { attach };
})();
