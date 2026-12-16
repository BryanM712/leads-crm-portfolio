/* Renderizador nativo de dashboards declarativos de Lip + modal de pantalla completa +
   drawer de historial privado ("Mis dashboards").
   - 100 % DOM (createElement + textContent), cero innerHTML sobre datos de usuario/IA.
   - Cero emojis: solo iconos SVG outline según docs/GUIA_VISUAL_HUB.md.
   - Respeta el diseño adaptable de Dashboard General (dashboard-hub.css, ECharts SVG, modo claro/oscuro). */
(function () {
  'use strict';

  const fmtNum = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const fmtUsd = (v) => new Intl.NumberFormat('es-CO', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(v) || 0);

  const formatear = (v, unidad) => {
    if (v == null || v === '') return '—';
    if (unidad === 'usd') return fmtUsd(v);
    if (unidad === '%') return `${fmtNum.format(Number(v) || 0)} %`;
    if (unidad === 'num' && typeof v === 'number') return fmtNum.format(v);
    return String(v);
  };

  const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

  function el(tag, props, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style') for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) n.style.setProperty(p, val); else n.style[p] = val; }
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos.flat(Infinity)) {
      if (h == null || h === false) continue;
      n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    }
    return n;
  }

  const TRAZOS = {
    expandir: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
    cerrar: 'M18 6 6 18M6 6l12 12',
    guardar: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
    visto: 'M20 6 9 17l-5-5',
    descargar: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
    borrar: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
    historial: 'M2.5 4.5a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-15zM2.5 8h19M8 12v3h3a3 3 0 1 1-3-3zM14 18v-2.5M16.5 18v-4.5M19 18v-6',
    ajustar: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    buscar: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  };

  function icono(nombre) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const attrs = {
      viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'lip-icono lip-icono--sm',
    };
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', TRAZOS[nombre] || TRAZOS.historial);
    svg.append(p);
    return svg;
  }

  const cssVar = (n, defecto) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || defecto;

  function coloresGrafica(forzarClaro = false) {
    if (forzarClaro) {
      return {
        ink: '#0f1525', muted: '#7d859a', grid: '#e4e7ef', surface: '#ffffff',
        paleta: ['#5b5bf6', '#f97316', '#06b6d4', '#16a34a', '#8b5cf6'],
      };
    }
    return {
      ink: cssVar('--ink', cssVar('--text-primary', '#0f1525')),
      muted: cssVar('--muted', cssVar('--text-muted', '#7d859a')),
      grid: cssVar('--grid', cssVar('--border', '#e4e7ef')),
      surface: cssVar('--surface', cssVar('--bg-card', '#ffffff')),
      paleta: [
        cssVar('--s-blue', '#5b5bf6'),
        cssVar('--s-orange', '#f97316'),
        cssVar('--s-aqua', '#06b6d4'),
        cssVar('--success', '#16a34a'),
        '#8b5cf6',
      ],
    };
  }

  // Construye la opción ECharts coherente con Dashboard General (reutilizada en pantalla y exportación).
  function opcionGrafica(bloque, forzarClaro = false) {
    const c = coloresGrafica(forzarClaro);
    const cats = bloque.categorias || [];
    const series = bloque.series || [];
    const tipo = bloque.chartType || 'bar';

    if (tipo === 'donut') {
      const s0 = series[0] || { nombre: '', unidad: 'num', valores: [] };
      const total = (s0.valores || []).reduce((acc, v) => acc + (Number(v) || 0), 0);
      return {
        color: c.paleta,
        tooltip: {
          trigger: 'item',
          backgroundColor: c.surface,
          borderColor: c.grid,
          textStyle: { color: c.ink, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 12 },
          formatter: (p) => `<b>${escapar(p.name)}</b><br/>${escapar(s0.nombre)}: ${escapar(formatear(p.value, s0.unidad))} (${Number(p.percent || 0).toFixed(1)} %)`,
        },
        legend: { bottom: 0, textStyle: { color: c.muted, fontSize: 11.5 }, type: 'scroll' },
        graphic: [
          { type: 'text', left: 'center', top: '38%', style: { text: formatear(total, s0.unidad), fontSize: 18, fontWeight: 800, fill: c.ink, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
          { type: 'text', left: 'center', top: '50%', style: { text: s0.nombre || 'Total', fontSize: 11, fill: c.muted, textAlign: 'center', fontFamily: 'Inter, system-ui, sans-serif' } },
        ],
        series: [{
          type: 'pie',
          radius: ['48%', '74%'],
          center: ['50%', '45%'],
          padAngle: 3,
          itemStyle: { borderRadius: 8 },
          label: { show: true, formatter: (p) => (p.percent >= 6 ? `${Math.round(p.percent)}%` : ''), position: 'inside', color: '#ffffff', fontWeight: 700, fontSize: 11 },
          data: cats.map((name, i) => ({ name, value: Number(s0.valores?.[i]) || 0 })),
        }],
      };
    }

    const esHorizontal = tipo === 'bar_horizontal';
    const esLinea = tipo === 'line' || tipo === 'area';
    const ejeCat = {
      type: 'category',
      data: cats,
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { show: false },
      axisLabel: {
        color: c.muted, fontSize: 11,
        interval: cats.length > 14 ? 'auto' : 0,
        rotate: !esHorizontal && cats.length > 7 ? 24 : 0,
        formatter: (v) => (String(v).length > 18 ? `${String(v).slice(0, 17)}…` : v),
      },
    };
    const ejeVal = {
      type: 'value',
      splitLine: { lineStyle: { color: c.grid, type: 'dashed' } },
      axisLabel: {
        color: c.muted, fontSize: 11,
        formatter: (v) => (series[0]?.unidad === 'usd' ? `$${fmtNum.format(v)}` : series[0]?.unidad === '%' ? `${v}%` : fmtNum.format(v)),
      },
    };

    return {
      color: c.paleta,
      grid: { left: esHorizontal ? 130 : 48, right: 18, top: series.length > 1 ? 34 : 18, bottom: !esHorizontal && cats.length > 7 ? 56 : 32, containLabel: false },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: esLinea ? 'line' : 'shadow' },
        backgroundColor: c.surface,
        borderColor: c.grid,
        textStyle: { color: c.ink, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 12 },
        formatter: (params) => {
          const arr = Array.isArray(params) ? params : [params];
          if (!arr.length) return '';
          const lines = [`<b>${escapar(arr[0].axisValueLabel || arr[0].name)}</b>`];
          for (const p of arr) {
            const s = series[p.seriesIndex];
            lines.push(`<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${escapar(p.color)};margin-right:6px"></span>${escapar(p.seriesName)}: <b>${escapar(formatear(p.value, s?.unidad))}</b>`);
          }
          return lines.join('<br/>');
        },
      },
      legend: series.length > 1 ? { top: 0, right: 0, textStyle: { color: c.muted, fontSize: 11.5 } } : undefined,
      xAxis: esHorizontal ? ejeVal : ejeCat,
      yAxis: esHorizontal ? ejeCat : ejeVal,
      series: series.map((s) => ({
        name: s.nombre,
        type: esLinea ? 'line' : 'bar',
        smooth: esLinea,
        areaStyle: tipo === 'area' ? { opacity: 0.16 } : undefined,
        barMaxWidth: 34,
        itemStyle: esLinea ? undefined : { borderRadius: esHorizontal ? [0, 6, 6, 0] : [6, 6, 0, 0] },
        data: s.valores || [],
      })),
    };
  }

  /* ---------- Renderizado de bloques ---------- */

  function pintarBloqueKpi(b) {
    const items = b.items || [];
    const colores = ['blue', 'orange', 'aqua', 'green'];
    return el('div', { class: 'lip-db-bloque' },
      b.titulo && el('div', { class: 'lip-db-bloque-h' },
        el('h4', { text: b.titulo }),
        b.subtitulo && el('span', { class: 'lip-nota', text: b.subtitulo })),
      el('div', { class: `lip-db-kpis lip-db-kpis--${Math.min(4, Math.max(1, items.length))}` },
        items.map((it, idx) => el('div', { class: `card lip-db-kpi lip-db-kpi--${colores[idx % colores.length]}` },
          el('div', { class: 'lip-db-kpi-lbl', text: it.etiqueta }),
          el('div', { class: 'lip-db-kpi-val', text: formatear(it.valor, it.unidad) })))));
  }

  function pintarBloqueChart(b, graficasActivas) {
    const lienzo = el('div', { class: 'lip-db-chart' });
    const card = el('div', { class: 'card lip-db-card' },
      el('div', { class: 'card-h' },
        el('div', null,
          el('h3', { text: b.titulo || 'Gráfica' }),
          b.subtitulo && el('p', { text: b.subtitulo }))),
      (b.categorias && b.categorias.length)
        ? lienzo
        : el('div', { class: 'lip-db-vacio', text: 'Sin datos en el periodo seleccionado.' }));

    if (b.categorias && b.categorias.length && window.echarts) {
      requestAnimationFrame(() => {
        if (!lienzo.isConnected) return;
        const ch = window.echarts.init(lienzo, null, { renderer: 'svg' });
        ch.setOption(opcionGrafica(b, false));
        if (window.ResizeObserver) {
          ch._ro = new ResizeObserver(() => { if (!ch.isDisposed()) ch.resize(); });
          ch._ro.observe(lienzo);
        }
        graficasActivas.push({ ch, bloque: b });
      });
    }
    return card;
  }

  function pintarBloqueTabla(b) {
    const cols = b.columnas || [];
    const filas = b.filas || [];
    let filtro = '';
    const tbody = el('tbody');
    const contador = el('span', { class: 'lip-nota', text: `${filas.length} registros` });

    const dibujarFilas = () => {
      const q = filtro.trim().toLowerCase();
      const vis = q ? filas.filter((f) => f.some((v) => String(v ?? '').toLowerCase().includes(q))) : filas;
      contador.textContent = q ? `${vis.length} de ${filas.length} registros` : `${filas.length} registros`;
      if (!vis.length) {
        tbody.replaceChildren(el('tr', null, el('td', { colspan: String(Math.max(1, cols.length)), class: 'lip-vacio', text: 'Sin registros para mostrar.' })));
        return;
      }
      tbody.replaceChildren(...vis.map((f) => el('tr', null, cols.map((c, ci) => {
        const esNum = c.unidad && c.unidad !== 'texto';
        return el('td', { class: esNum ? 'r num' : null, text: formatear(f[ci], c.unidad) });
      }))));
    };
    dibujarFilas();

    const buscador = filas.length > 8 && el('div', { class: 'lip-db-buscar' },
      icono('buscar'),
      el('input', {
        type: 'search',
        placeholder: 'Filtrar tabla…',
        'aria-label': `Filtrar ${b.titulo || 'tabla'}`,
        oninput: (e) => { filtro = e.target.value; dibujarFilas(); },
      }));

    return el('div', { class: 'card lip-db-card' },
      el('div', { class: 'card-h lip-db-card-h' },
        el('div', null,
          el('h3', { text: b.titulo || 'Detalle' }),
          b.subtitulo && el('p', { text: b.subtitulo })),
        el('div', { class: 'lip-db-tabla-meta' },
          b.esListadoClientes && el('span', { class: 'lip-pastilla', text: 'Listado de clientes' }),
          contador,
          buscador)),
      el('div', { class: 'tbl-wrap lip-db-tbl-wrap' },
        el('table', { class: 'tbl' },
          el('thead', null, el('tr', null, cols.map((c) => el('th', {
            scope: 'col', class: c.unidad && c.unidad !== 'texto' ? 'r' : null, text: c.etiqueta || c.clave,
          })))),
          tbody)));
  }

  function menuDescarga(datos) {
    const wrap = el('div', { class: 'lip-db-dl-wrap' });
    const lista = el('div', { class: 'lip-db-dl-menu', hidden: true, role: 'menu' });
    const toggle = el('button', {
      class: 'lip-boton lip-boton--sm', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      onclick: (e) => {
        e.stopPropagation();
        const abierto = !lista.hidden;
        lista.hidden = abierto;
        toggle.setAttribute('aria-expanded', String(!abierto));
      },
    }, icono('descargar'), 'Descargar');

    const cerrar = () => { lista.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
    document.addEventListener('click', cerrar);

    const opciones = [
      ['Excel (.xlsx)', () => window.LipExportar && window.LipExportar.exportarExcel(datos)],
      ['CSV (.csv)', () => window.LipExportar && window.LipExportar.exportarCSV(datos)],
      ['Imagen PNG (.png)', () => window.LipExportar && window.LipExportar.exportarPNG(datos)],
      ['Documento PDF (.pdf)', () => window.LipExportar && window.LipExportar.exportarPDF(datos)],
    ];
    for (const [etiqueta, accion] of opciones) {
      lista.append(el('button', {
        class: 'lip-db-dl-item', type: 'button', role: 'menuitem',
        onclick: async (e) => {
          e.stopPropagation();
          cerrar();
          toggle.disabled = true;
          try { await accion(); } finally { toggle.disabled = false; }
        },
      }, etiqueta));
    }
    wrap.append(toggle, lista);
    return wrap;
  }

  function cuerpoDashboard(datos, graficasActivas) {
    const nodos = [];
    if (Array.isArray(datos.avisos) && datos.avisos.length) {
      for (const av of datos.avisos) nodos.push(el('p', { class: 'lip-aviso lip-db-aviso', role: 'status', text: av }));
    }
    for (const b of datos.bloques || []) {
      if (b.tipo === 'kpi_row') nodos.push(pintarBloqueKpi(b));
      else if (b.tipo === 'chart') nodos.push(pintarBloqueChart(b, graficasActivas));
      else if (b.tipo === 'table') nodos.push(pintarBloqueTabla(b));
    }
    return el('div', { class: 'lip-db-cuerpo' }, nodos);
  }

  /* ---------- Tarjeta embebida en el chat ---------- */

  function renderizarTarjeta({
    dashboard, api, alGuardar, alAjustar, alBorrar, esGuardado = false, idGuardado = null, enModal = false,
  }) {
    const datos = dashboard.datos || {};
    const graficasActivas = [];
    const estadoMsg = el('span', { class: 'lip-db-estado', role: 'status' });
    let guardadoActual = esGuardado;
    let idActual = idGuardado;

    // Solo se puede guardar lo que el servidor generó (trae su código); el servidor guarda su propia foto.
    const btnGuardar = (!guardadoActual && dashboard.puedeGuardar !== false && dashboard.codigo) && el('button', {
      class: 'lip-boton lip-boton--sm lip-boton--principal', type: 'button',
      onclick: async () => {
        btnGuardar.disabled = true;
        estadoMsg.textContent = 'Guardando…';
        const r = await api('/dashboards', {
          method: 'POST',
          body: {
            codigo: dashboard.codigo,
            titulo: datos.titulo || dashboard.especificacion?.titulo || 'Dashboard',
            descripcion: datos.subtitulo || '',
          },
        });
        if (!r.ok) {
          estadoMsg.textContent = r.datos?.error || 'No se pudo guardar.';
          estadoMsg.className = 'lip-db-estado lip-rojo';
          btnGuardar.disabled = false;
          return;
        }
        guardadoActual = true;
        idActual = r.datos.dashboard.id;
        btnGuardar.replaceChildren(icono('visto'), 'Guardado');
        btnGuardar.className = 'lip-boton lip-boton--sm';
        estadoMsg.textContent = 'Guardado en tu historial privado.';
        estadoMsg.className = 'lip-db-estado lip-verde';
        if (typeof alGuardar === 'function') alGuardar(r.datos.dashboard);
      },
    }, icono('guardar'), 'Guardar');

    const btnAjustar = (!esGuardado && !enModal && typeof alAjustar === 'function') && el('button', {
      class: 'lip-boton lip-boton--sm', type: 'button',
      onclick: () => alAjustar(dashboard),
    }, icono('ajustar'), 'Ajustar');

    const btnExpandir = !enModal && el('button', {
      class: 'lip-boton lip-boton--sm', type: 'button',
      onclick: () => abrirPantallaCompleta({
        dashboard, api, alGuardar, alBorrar, esGuardado: guardadoActual, idGuardado: idActual,
      }),
    }, icono('expandir'), 'Pantalla completa');

    const btnBorrar = (guardadoActual && idActual && typeof alBorrar === 'function') && el('button', {
      class: 'lip-boton lip-boton--sm lip-db-btn-peligro', type: 'button',
      onclick: async () => {
        if (!window.confirm(`¿Eliminar "${datos.titulo || 'este dashboard'}" de tu historial?`)) return;
        btnBorrar.disabled = true;
        const r = await api(`/dashboards/${encodeURIComponent(idActual)}`, { method: 'DELETE' });
        if (!r.ok) {
          estadoMsg.textContent = r.datos?.error || 'No se pudo eliminar.';
          estadoMsg.className = 'lip-db-estado lip-rojo';
          btnBorrar.disabled = false;
          return;
        }
        alBorrar(idActual);
      },
    }, icono('borrar'), 'Eliminar');

    const fechaFoto = datos.generadoEn
      ? new Date(datos.generadoEn).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '';

    const cont = el('div', { class: `lip-db${enModal ? ' lip-db--modal' : ''}` },
      el('div', { class: 'lip-db-header' },
        el('div', { class: 'lip-db-titulos' },
          el('h3', { text: datos.titulo || 'Dashboard personalizado' }),
          el('div', { class: 'lip-db-meta' },
            datos.subtitulo && el('span', { text: datos.subtitulo }),
            fechaFoto && el('span', { class: 'lip-pastilla', text: `Foto: ${fechaFoto}` }),
            guardadoActual && el('span', { class: 'lip-pastilla lip-pastilla--acento', text: 'Guardado' }))),
        el('div', { class: 'lip-db-acciones' },
          btnExpandir, btnAjustar, btnGuardar, menuDescarga(datos), btnBorrar)),
      estadoMsg,
      cuerpoDashboard(datos, graficasActivas));

    // Re-colorear ECharts cuando cambia el tema claro/oscuro de hub.
    const refrescarTema = () => {
      for (const g of graficasActivas) {
        if (g.ch && !g.ch.isDisposed()) g.ch.setOption(opcionGrafica(g.bloque, false), true);
      }
    };
    const obs = new MutationObserver(() => {
      if (!cont.isConnected) { obs.disconnect(); return; }
      refrescarTema();
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    cont._soltar = () => {
      obs.disconnect();
      for (const g of graficasActivas) {
        if (g.ch?._ro) g.ch._ro.disconnect();
        if (g.ch && !g.ch.isDisposed()) g.ch.dispose();
      }
    };
    return cont;
  }

  /* ---------- Modal de pantalla completa ---------- */

  function abrirPantallaCompleta({ dashboard, api, alGuardar, alBorrar, esGuardado = false, idGuardado = null }) {
    const fondo = el('div', { class: 'lip-db-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': dashboard.datos?.titulo || 'Dashboard en pantalla completa' });
    const cerrar = () => {
      if (tarjeta?._soltar) tarjeta._soltar();
      document.removeEventListener('keydown', onKey);
      fondo.remove();
    };
    const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', onKey);

    const tarjeta = renderizarTarjeta({
      dashboard, api, alGuardar,
      alBorrar: (id) => { cerrar(); if (typeof alBorrar === 'function') alBorrar(id); },
      esGuardado, idGuardado, enModal: true,
    });

    const cerrarBtn = el('button', { class: 'lip-boton lip-boton--sm', type: 'button', onclick: cerrar, 'aria-label': 'Cerrar pantalla completa' }, icono('cerrar'), 'Cerrar');
    const acciones = tarjeta.querySelector('.lip-db-acciones');
    if (acciones) acciones.append(cerrarBtn);

    const caja = el('div', { class: 'lip-db-fullscreen', onclick: (e) => e.stopPropagation() }, tarjeta);
    fondo.addEventListener('click', cerrar);
    fondo.append(caja);
    document.body.append(fondo);
  }

  /* ---------- Drawer de historial privado ("Mis dashboards") ---------- */

  async function abrirHistorial({ api, alCambiarConteo }) {
    const fondo = el('div', { class: 'lip-db-overlay lip-db-overlay--drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Mis dashboards guardados' });
    const cerrar = () => { document.removeEventListener('keydown', onKey); fondo.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', onKey);

    const cuerpo = el('div', { class: 'lip-db-drawer-body' }, el('p', { class: 'lip-vacio', text: 'Cargando historial…' }));
    const contadorLbl = el('span', { class: 'lip-nota' });
    let listaDatos = [];
    let limite = 50;
    let filtro = '';

    const pintarLista = () => {
      contadorLbl.textContent = `${listaDatos.length} de ${limite}`;
      if (typeof alCambiarConteo === 'function') alCambiarConteo(listaDatos.length);
      const q = filtro.trim().toLowerCase();
      const vis = q ? listaDatos.filter((d) => `${d.titulo} ${d.descripcion}`.toLowerCase().includes(q)) : listaDatos;
      if (!vis.length) {
        cuerpo.replaceChildren(el('p', {
          class: 'lip-vacio',
          text: listaDatos.length ? 'Ningún dashboard coincide con tu búsqueda.' : 'Todavía no tienes dashboards guardados. Pídele uno a Lip en el chat y pulsa "Guardar".',
        }));
        return;
      }
      cuerpo.replaceChildren(...vis.map((d) => {
        const fecha = new Date(d.creado).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const btnAbrir = el('button', {
          class: 'lip-boton lip-boton--sm lip-boton--principal', type: 'button',
          onclick: async () => {
            btnAbrir.disabled = true;
            const r = await api(`/dashboards/${encodeURIComponent(d.id)}`);
            btnAbrir.disabled = false;
            if (!r.ok) { window.alert(r.datos?.error || 'No se pudo abrir el dashboard.'); return; }
            abrirPantallaCompleta({
              dashboard: r.datos.dashboard,
              api,
              esGuardado: true,
              idGuardado: d.id,
              alBorrar: (idBorrado) => {
                listaDatos = listaDatos.filter((x) => x.id !== idBorrado);
                pintarLista();
              },
            });
          },
        }, icono('expandir'), 'Abrir');

        const btnBorrar = el('button', {
          class: 'lip-boton lip-boton--sm lip-db-btn-peligro', type: 'button',
          onclick: async () => {
            if (!window.confirm(`¿Eliminar "${d.titulo}" de tu historial?`)) return;
            btnBorrar.disabled = true;
            const r = await api(`/dashboards/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
            if (!r.ok) { window.alert(r.datos?.error || 'No se pudo eliminar.'); btnBorrar.disabled = false; return; }
            listaDatos = listaDatos.filter((x) => x.id !== d.id);
            pintarLista();
          },
        }, icono('borrar'));

        return el('article', { class: 'lip-db-hist-item' },
          el('div', { class: 'lip-db-hist-info' },
            el('strong', { text: d.titulo }),
            d.descripcion && el('span', { class: 'lip-db-hist-desc', text: d.descripcion }),
            el('span', { class: 'lip-nota', text: `Guardado el ${fecha}` })),
          el('div', { class: 'lip-db-hist-acc' }, btnAbrir, btnBorrar));
      }));
    };

    const drawer = el('aside', { class: 'lip-db-drawer', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'lip-db-drawer-h' },
        el('div', null, el('h3', { text: 'Mis dashboards' }), contadorLbl),
        el('button', { class: 'lip-boton lip-boton--sm', type: 'button', onclick: cerrar, 'aria-label': 'Cerrar historial' }, icono('cerrar'))),
      el('div', { class: 'lip-db-buscar lip-db-buscar--full' },
        icono('buscar'),
        el('input', {
          type: 'search', placeholder: 'Buscar en mi historial…', 'aria-label': 'Buscar en mis dashboards guardados',
          oninput: (e) => { filtro = e.target.value; pintarLista(); },
        })),
      cuerpo);

    fondo.addEventListener('click', cerrar);
    fondo.append(drawer);
    document.body.append(fondo);

    const r = await api('/dashboards');
    if (!r.ok) {
      cuerpo.replaceChildren(el('p', { class: 'lip-vacio lip-rojo', text: r.datos?.error || 'No se pudo cargar tu historial.' }));
      return;
    }
    listaDatos = r.datos.dashboards || [];
    limite = r.datos.limite || 50;
    pintarLista();
  }

  window.LipDashboard = {
    renderizarTarjeta,
    abrirPantallaCompleta,
    abrirHistorial,
    opcionGrafica,
  };
}());
