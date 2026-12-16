/* Tickets (Gestión CRM): bandeja de todos los casos para resolver.
   Llegan de "Reportar problema" (public/js/reportar.js) y de Lip, cuando el líder manda a revisión
   una pregunta que Lip no pudo responder. Datos: /api/tickets (routes/tickets.js).
   Sigue docs/GUIA_VISUAL_HUB.md: variables de hub, iconos SVG de contorno, sin emojis.
   Todo el texto de los tickets se pinta con textContent (nunca como HTML). */
(function () {
  'use strict';

  const ESTADOS = [
    { clave: 'pendiente', nombre: 'Pendientes', uno: 'Pendiente' },
    { clave: 'en_revision', nombre: 'En revisión', uno: 'En revisión' },
    { clave: 'resuelto', nombre: 'Resueltos', uno: 'Resuelto' },
  ];
  const ORIGENES = [
    { clave: '', nombre: 'Todos los orígenes' },
    { clave: 'reporte', nombre: 'Reportar problema' },
    { clave: 'lip', nombre: 'Lip' },
  ];
  const ETIQUETAS_DETALLE = {
    pregunta: 'Pregunta', respuesta: 'Respuesta de Lip', lider: 'Panel de', grupo: 'Grupo', comentario: 'Comentario',
    vista_previa: 'Vista previa', rol: 'Rol', version: 'Versión de hub', url: 'Página', navegador: 'Navegador',
    ultimo_error: 'Último error de la API', vista_previa_de: 'En Preview User de',
  };
  const TRAZOS = {
    alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    reiniciar: 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
    usuario: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    reloj: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    imagen: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
    visto: 'M20 6 9 17l-5-5',
    bandeja: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z',
  };

  let filtroEstado = 'pendiente';
  let filtroOrigen = '';
  let pedido = 0;

  function el(etiqueta, props, ...hijos) {
    const n = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos.flat(Infinity)) {
      if (h == null || h === false) continue;
      n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    }
    return n;
  }

  function icono(nombre) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const a = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'tk-icono' };
    for (const [k, v] of Object.entries(a)) svg.setAttribute(k, v);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', TRAZOS[nombre]);
    svg.append(p);
    return svg;
  }

  async function api(ruta, opciones = {}) {
    const init = { method: opciones.method || 'GET', headers: { Authorization: `Bearer ${localStorage.getItem('crm_token') || ''}` } };
    if (opciones.body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opciones.body); }
    try {
      const r = await fetch(`/api/tickets${ruta}`, init);
      let datos = {};
      try { datos = await r.json(); } catch (_) { /* sin cuerpo */ }
      return { ok: r.ok, status: r.status, datos };
    } catch (_) {
      return { ok: false, status: 0, datos: { error: 'No hay conexión con el servidor.' } };
    }
  }

  const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-CO', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota',
  }) : '');

  const raiz = () => document.getElementById('ticketsRaiz');

  function pastillas(opciones, actual, alElegir, etiqueta) {
    return el('div', { class: 'tk-selector', role: 'tablist', 'aria-label': etiqueta },
      opciones.map((o) => el('button', {
        class: 'tk-opcion', type: 'button', role: 'tab', 'aria-selected': String(o.clave === actual),
        onclick: () => alElegir(o.clave),
      }, o.nombre, o.cuenta != null && el('span', { class: 'tk-cuenta', text: String(o.cuenta) }))));
  }

  function insigniaOrigen(t) {
    if (t.origen === 'lip') {
      return el('span', { class: 'tk-insignia tk-insignia--lip' }, el('span', { class: 'lip-orbe tk-orbe', 'aria-hidden': 'true' }), 'Lip');
    }
    return el('span', { class: 'tk-insignia' }, icono('alerta'), 'Reportar problema');
  }

  function detalle(t) {
    const d = t.detalle || {};
    const filas = Object.entries(d).filter(([, v]) => v !== null && v !== '' && v !== false).map(([k, v]) => [
      el('dt', { text: ETIQUETAS_DETALLE[k] || k }),
      // Las respuestas de Lip traen **negrita** de Gemini: aquí se muestran como texto plano.
      el('dd', { class: k === 'respuesta' || k === 'navegador' ? 'tk-largo' : null, text: v === true ? 'Sí' : String(v).replace(/\*\*/g, '') }),
    ]);
    if (t.origen === 'reporte') {
      filas.push([el('dt', { text: 'ClickUp' }), el('dd', { text: t.clickup === true ? 'Tarea creada' : t.clickup === false ? 'No llegó (revisar)' : 'Sin confirmar' })]);
      if (t.adjuntos) filas.push([el('dt', { text: 'Capturas' }), el('dd', null, icono('imagen'), ` ${t.adjuntos} (están en la tarea de ClickUp)`)]);
    }
    if (!filas.length) return null;
    return el('details', { class: 'tk-detalle', open: t.origen === 'lip' ? true : null },
      el('summary', { text: t.origen === 'lip' ? 'Pregunta y respuesta' : 'Contexto técnico' }),
      el('dl', { class: 'tk-datos' }, filas));
  }

  function editor(t) {
    const estado = el('select', { class: 'tk-entrada', 'aria-label': `Estado del ticket ${t.id}` },
      ESTADOS.map((e) => el('option', { value: e.clave, selected: e.clave === t.estado ? true : null, text: e.uno })));
    const nota = el('textarea', { class: 'tk-entrada tk-nota', rows: '2', maxlength: '2000', placeholder: 'Nota: qué se hizo o qué falta', 'aria-label': `Nota del ticket ${t.id}` });
    nota.value = t.nota || '';
    const aviso = el('span', { class: 'tk-aviso', role: 'status' });
    const guardar = el('button', { class: 'tk-boton tk-boton--principal', type: 'button' }, 'Guardar');
    guardar.onclick = async () => {
      guardar.disabled = true;
      aviso.textContent = 'Guardando…';
      const r = await api(`/${t.id}`, { method: 'PUT', body: { estado: estado.value, nota: nota.value } });
      guardar.disabled = false;
      if (!r.ok) { aviso.textContent = r.datos.error || 'No se pudo guardar.'; return; }
      cargar();
    };
    return el('div', { class: 'tk-editor' },
      el('div', { class: 'tk-editor-fila' }, estado, nota, guardar),
      aviso,
      t.atendido_por_nombre && el('span', { class: 'tk-tenue', text: `Último cambio: ${t.atendido_por_nombre}, ${fecha(t.actualizado_en)}${t.resuelto_en ? ` · resuelto ${fecha(t.resuelto_en)}` : ''}` }));
  }

  function tarjeta(t) {
    const estado = ESTADOS.find((e) => e.clave === t.estado);
    return el('article', { class: `tk-tarjeta tk-tarjeta--${t.estado}` },
      el('header', { class: 'tk-cabeza' },
        el('strong', { class: 'tk-numero', text: `#${t.id}` }),
        insigniaOrigen(t),
        t.urgente && el('span', { class: 'tk-insignia tk-insignia--urgente', text: 'Urgente' }),
        el('span', { class: `tk-insignia tk-estado tk-estado--${t.estado}`, text: estado ? estado.uno : t.estado }),
        el('span', { class: 'tk-fecha' }, icono('reloj'), fecha(t.creado_en))),
      el('div', { class: 'tk-quien' }, icono('usuario'),
        el('span', { text: t.usuario_nombre || 'Sin nombre' }),
        t.usuario_email && el('span', { class: 'tk-tenue', text: t.usuario_email }),
        t.seccion && el('span', { class: 'tk-tenue', text: `· ${t.seccion}` })),
      el('p', { class: 'tk-descripcion', text: t.descripcion }),
      detalle(t),
      editor(t));
  }

  function pintar(datos) {
    const totales = datos.totales || {};
    const todos = ESTADOS.reduce((s, e) => s + (totales[e.clave] || 0), 0);
    const opcionesEstado = [...ESTADOS.map((e) => ({ clave: e.clave, nombre: e.nombre, cuenta: totales[e.clave] || 0 })), { clave: '', nombre: 'Todos', cuenta: todos }];
    const lista = datos.tickets || [];
    raiz().replaceChildren(el('div', { class: 'tk' },
      el('div', { class: 'tk-barra' },
        pastillas(opcionesEstado, filtroEstado, (c) => { filtroEstado = c; cargar(); }, 'Estado de los tickets'),
        pastillas(ORIGENES, filtroOrigen, (c) => { filtroOrigen = c; cargar(); }, 'Origen de los tickets'),
        el('button', { class: 'tk-boton', type: 'button', onclick: cargar }, icono('reiniciar'), 'Actualizar')),
      lista.length
        ? el('div', { class: 'tk-lista' }, lista.map(tarjeta))
        : el('div', { class: 'tk-vacio' }, icono('bandeja'), el('p', { text: 'No hay tickets con este filtro.' }))));
  }

  async function cargar() {
    const r = raiz();
    if (!r) return;
    const mio = ++pedido;
    if (!r.firstChild) r.replaceChildren(el('p', { class: 'tk-tenue', text: 'Cargando tickets…' }));
    const params = new URLSearchParams();
    if (filtroEstado) params.set('estado', filtroEstado);
    if (filtroOrigen) params.set('origen', filtroOrigen);
    const res = await api(`/?${params}`);
    if (mio !== pedido) return; // llegó una respuesta vieja
    if (!res.ok) {
      r.replaceChildren(el('div', { class: 'tk-vacio' }, icono('alerta'), el('p', { text: res.datos.error || 'No se pudieron cargar los tickets.' }),
        el('button', { class: 'tk-boton', type: 'button', onclick: cargar }, 'Reintentar')));
      return;
    }
    pintar(res.datos);
  }

  window.Tickets = { abrir: cargar };
}());
