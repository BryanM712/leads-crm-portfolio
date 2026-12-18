/* Lip (asistente de líderes con Gemini): pantalla de la sección "Lip" de hub.
   Traducción de public/app.js de la app aparte, con estos cambios:
   - Sin login: usa la sesión de hub (crm_token) contra /api/lip.
   - Sin dock lateral ni tema propio: va dentro del contenido de hub, con sus variables de color.
   - Súper admin: en Lip quedan las pestañas Usuarios activos, Fuera de tema y Cómo está construido.
     "Costo de Gemini" se pinta en Dashboard General (con el diseño de los dashboards de hub).
     Los permisos de Lip y las cuentas se manejan en "Usuarios y Accesos" de hub (sección Lip de la matriz de Accesos).
   - "Ver como" = Preview User de hub (se muestra una franja de aviso).
   Todo el texto se pinta con textContent (sin innerHTML): lo que escriba Gemini no puede inyectar HTML.
   Expone window.Lip = { abrir, abrirCostos, revisarAcceso }:
   abrir → sección Lip; abrirCostos → pestaña "Costo de Gemini" de Dashboard General;
   revisarAcceso → muestra los botones según /api/lip/yo
   y abre Lip al entrar a hub sin "#". */
(function () {
  'use strict';

  const num = new Intl.NumberFormat('es-CO');
  const MAX_PREGUNTA = 500;
  const SUGERENCIAS = [
    'Hazme un dashboard de ventas de los últimos 7 días',
    '¿Quién vendió más en los últimos 7 días?',
    '¿Qué asesores llevan dos días sin ventas?',
    'Compara este mes con el anterior',
  ];
  // Asesores y demás roles que no son líderes: su panel es solo suyo; en el chat preguntan también por sus compañeros (8 dic).
  const SUGERENCIAS_ASESOR = [
    '¿Cuántas ventas llevo este mes?',
    '¿Cómo voy frente a la semana pasada?',
    '¿Cuál fue mi conversión ayer?',
    '¿Quién vendió más en mi grupo esta semana?',
  ];
  const esAsesor = () => Boolean(app && app.perfilPanel === 'asesor');

  // Lip se pinta en dos lugares de hub: su sección y "Costo de Gemini" (dentro de Dashboard General).
  // "destino" dice cuál está abierto.
  const RAICES = { lip: 'lipRaiz', costos: 'lipCostosRaiz' };
  const SIN_ACCESO = { lip: 'Sin acceso a Lip', costos: 'Sin acceso a Costo de Gemini' };
  let destino = 'lip';
  let raiz = null;
  let app = null; // datos de /api/lip/inicio
  let enviando = false;
  // Estado de conversación de dashboards: aclaración en espera y borrador activo para ajustes en el chat.
  let aclaracionPendiente = null; // { promptOriginal, pregunta }
  let borradorDashboard = null; // { promptOrigen, especificacion, datos, puedeGuardar }
  let conteoDashboards = 0;
  // Una respuesta de Gemini puede tardar hasta 60 s. Si mientras tanto se vuelve a abrir la sección
  // o se cambia de apartado, la respuesta vieja no debe pintarse ni dejar el chat bloqueado.
  let pantalla = 0;
  const nuevaPantalla = () => {
    pantalla += 1;
    enviando = false;
    aclaracionPendiente = null;
    borradorDashboard = null;
  };

  /* ---------- utilidades ---------- */

  function el(etiqueta, props, ...hijos) {
    const n = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style') for (const [p, valor] of Object.entries(v)) { if (p.startsWith('--')) n.style.setProperty(p, valor); else n.style[p] = valor; }
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos.flat(Infinity)) {
      if (h == null || h === false) continue;
      n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    }
    return n;
  }

  // Iconos SVG de contorno (GUIA_VISUAL_HUB: sin emojis, stroke currentColor, sin relleno).
  const TRAZOS = {
    enviar: 'M5 12h14M13 6l6 6-6 6',
    alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    logro: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
    ojo: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    sube: 'M7 17 17 7M8 7h9v9',
    baja: 'M7 7l10 10M17 8v9H8',
    igual: 'M5 12h14',
    abajo: 'M6 9l6 6 6-6',
    ventas: 'M3 17l6-6 4 4 8-8M15 7h6v6',
    leads: 'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8',
    llamadas: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
    conversion: 'M19 5 5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    visto: 'M20 6 9 17l-5-5',
    reiniciar: 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
    nuevo: 'M12 5v14M5 12h14',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    escudo: 'M12 3l8 3v6c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V6zM9 12l2 2 4-4',
    dolar: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    calendario: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    tableros: 'M2.5 4.5a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-15zM2.5 8h19M8 12v3h3a3 3 0 1 1-3-3zM14 18v-2.5M16.5 18v-4.5M19 18v-6',
    cerrar: 'M18 6 6 18M6 6l12 12',
  };
  function icono(nombre, pequeno = false) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const a = {
      viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': pequeno ? '2' : '1.8',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: pequeno ? 'lip-icono lip-icono--sm' : 'lip-icono',
    };
    for (const [k, v] of Object.entries(a)) svg.setAttribute(k, v);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', TRAZOS[nombre]);
    svg.append(p);
    return svg;
  }

  const iniciales = (nombre) => String(nombre || '?').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const primerNombre = (nombre) => String(nombre || '').split(/\s+/)[0];
  const formatear = (v, unidad) => (unidad === '%' ? `${num.format(v)} %` : unidad === 'usd' ? usd(v) : num.format(v));
  const plural = (n, uno, varios) => `${num.format(n)} ${n === 1 ? uno : varios}`;

  // Llama a /api/lip con la sesión de hub (el token que hub guarda al iniciar sesión).
  async function api(ruta, opciones = {}) {
    const init = { method: opciones.method || 'GET', headers: {} };
    const token = localStorage.getItem('crm_token');
    if (token) init.headers.Authorization = `Bearer ${token}`;
    if (opciones.body) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opciones.body);
    }
    try {
      const r = await fetch(`/api/lip${ruta}`, init);
      let datos = {};
      try { datos = await r.json(); } catch (_) { /* sin cuerpo JSON */ }
      return { ok: r.ok, status: r.status, datos };
    } catch (_) {
      return { ok: false, status: 0, datos: { error: 'No hay conexión con el servidor.' } };
    }
  }

  // Texto de Gemini: párrafos, listas con "-" o "*" o numeradas, y **negrita**. Sin HTML.
  function textoEnriquecido(texto) {
    const frag = document.createDocumentFragment();
    const enLinea = (linea) => linea.split(/(\*\*[^*]+\*\*)/g).filter(Boolean)
      .map((t) => (t.startsWith('**') && t.endsWith('**') ? el('strong', { text: t.slice(2, -2) }) : t));
    let lista = null;
    for (const bruta of String(texto).split(/\r?\n/)) {
      const linea = bruta.trim();
      if (!linea) continue;
      const item = linea.match(/^(?:([-*•])|(\d+)[.)])\s+(.*)$/);
      if (item) {
        const tipo = item[2] ? 'ol' : 'ul';
        if (!lista || lista.tagName.toLowerCase() !== tipo) { lista = el(tipo); frag.append(lista); }
        lista.append(el('li', item[2] ? { value: item[2] } : null, enLinea(item[3])));
      } else {
        lista = null;
        frag.append(el('p', null, enLinea(linea.replace(/^#+\s*/, ''))));
      }
    }
    return frag;
  }

  // Foto de hub; si no hay o no carga (por ejemplo, se borró), las iniciales.
  function avatar(u, clase = '') {
    const conIniciales = () => el('div', { class: `lip-avatar ${clase}`, text: iniciales(u.nombre), 'aria-hidden': 'true' });
    if (!u.foto) return conIniciales();
    const img = el('img', { class: `lip-avatar ${clase}`, src: u.foto, alt: '' });
    img.addEventListener('error', () => img.replaceWith(conIniciales()), { once: true });
    return img;
  }

  const tarjeta = (props, ...hijos) => el('section', { class: 'lip-tarjeta', ...props }, ...hijos);
  const cabecera = (titulo, nota, id) => el('div', { class: 'lip-cabecera' },
    el('h2', { class: 'lip-titulo', id, text: titulo }), nota && el('span', { class: 'lip-nota', text: nota }));

  function pantallaMensaje(titulo, texto, reintentar = true) {
    raiz.replaceChildren(el('div', { class: 'lip' }, tarjeta({ role: 'alert' },
      el('h2', { class: 'lip-titulo', text: titulo }),
      el('p', { class: 'lip-vacio', text: texto }),
      reintentar && el('div', { class: 'lip-acciones' },
        el('button', { class: 'lip-boton lip-boton--principal', type: 'button', onclick: reabrir }, icono('reiniciar', true), 'Reintentar')))));
  }

  // Respuesta no exitosa al cargar: sesión vencida, sin acceso o error del servidor.
  function mostrarFallo(r, titulo) {
    if (r.status === 401) return pantallaMensaje('Tu sesión de hub venció', 'Vuelve a iniciar sesión en hub para usar Lip.', false);
    if (r.status === 403) return pantallaMensaje(SIN_ACCESO[destino], r.datos.error || 'Lip es para team leaders y administradores.', false);
    return pantallaMensaje(titulo, r.datos.error || 'Intenta de nuevo en unos minutos.');
  }

  /* ---------- panel del líder ---------- */

  const porcentajeUsado = (c) => (c.limite ? Math.min(100, (c.gastado / c.limite) * 100) : (c.limite === 0 ? 100 : 0));
  const textoPorcentaje = (p) => `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: p > 0 && p < 10 ? 1 : 0 }).format(p)} %`;

  function barraConsumo(usado, etiqueta, ancha = false) {
    const p = Math.max(0, Math.min(100, usado));
    return el('div', {
      class: `lip-progreso${ancha ? ' lip-progreso--ancho' : ''}${p >= 100 ? ' lleno' : p >= 80 ? ' alto' : ''}`,
      role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(p)), 'aria-label': etiqueta,
    }, el('i', { style: { width: `${p}%`, minWidth: p > 0 ? '3px' : '0' } }));
  }

  // Al líder se le muestra el cupo en porcentaje; los dólares solo los ve el súper admin.
  function textoCupo(c) {
    if (c.limite == null) return [el('span', null, el('b', { text: num.format(c.preguntas) }), ` ${c.preguntas === 1 ? 'pregunta' : 'preguntas'} hoy · sin límite`)];
    const usado = porcentajeUsado(c);
    return [barraConsumo(usado, 'Cupo del mes usado'), el('span', null, el('b', { text: textoPorcentaje(usado) }), ' de tu cupo del mes usado')];
  }

  function actualizarCupo(c) {
    app.cupo = c;
    const chip = raiz.querySelector('#lip-cupo');
    if (chip) {
      chip.className = `lip-cupo${c.agotado ? ' agotado' : ''}`;
      chip.replaceChildren(...textoCupo(c));
    }
    actualizarCompositor();
  }

  // Cifra con la parte decimal y el "%" atenuados.
  function cifra(valor, unidad) {
    const texto = formatear(valor, unidad);
    const m = texto.match(/^([^,\s]+)(,\d+)?(\s%)?$/);
    if (!m || (!m[2] && !m[3])) return texto;
    return [m[1], el('span', { class: 'lip-tenue', text: `${m[2] || ''}${m[3] || ''}` })];
  }

  // neutro: la flecha indica si subió o bajó, pero en gris. Para cifras como la inversión en Ads,
  // donde bajar no es bueno ni malo por sí solo (puede ser ahorro o una campaña pausada).
  function delta(actual, anterior, unidad, { neutro = false } = {}) {
    const dif = unidad === '%' ? Math.round((actual - anterior) * 10) / 10
      : unidad === 'usd' ? Math.round((actual - anterior) * 100) / 100
      : actual - anterior;
    const clase = dif > 0 ? 'sube' : dif < 0 ? 'baja' : 'igual';
    const texto = unidad === 'usd' ? usd(Math.abs(dif)) : `${num.format(Math.abs(dif))}${unidad === '%' ? ' pp' : ''}`;
    const color = neutro && dif !== 0 ? 'neutro' : clase;
    return el('span', { class: `lip-delta ${color}` }, icono(clase, true), dif === 0 ? 'Igual' : texto);
  }

  function saludoSegunHora() {
    const hora = Number(new Intl.DateTimeFormat('es-CO', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Bogota' }).format(new Date()));
    if (hora < 12) return 'Buenos días';
    if (hora < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }

  function encabezado(u, r) {
    const m = r.mes;
    return tarjeta({ 'aria-labelledby': 'lip-t-saludo' },
      el('div', { class: 'lip-encabezado' },
        el('div', { class: 'lip-perfil' },
          avatar(u),
          el('div', null,
            el('div', { class: 'lip-saludo', text: `${saludoSegunHora()} · datos hasta el ${r.diaTexto}` }),
            el('h1', { class: 'lip-nombre', id: 'lip-t-saludo', text: primerNombre(u.nombre) }),
            el('div', { class: 'lip-cargo' }, el('b', { text: u.nombre }), ` · ${u.cargo} · ${u.area}`))),
        // Las ventas del mes van con "Indicadores del día": si el líder no los tiene, no se muestran.
        m && el('div', { class: 'lip-meta' },
          el('div', { class: 'lip-meta-etiqueta', text: `Ventas de ${m.nombre}` }),
          el('div', { class: 'lip-meta-cifra' }, cifra(m.ventas)),
          el('div', { class: 'lip-meta-pie', text: `${num.format(m.clientes)} clientes · conversión ${formatear(m.conversion, '%')}`
            + (esAsesor() ? '' : ` · ${plural(m.asesores, 'asesor activo', 'asesores activos')}`) }))));
  }

  function seccionIndicadores(r, titulo = 'Resumen del día', nota = 'Cambio frente al día anterior') {
    const k = r.kpis;
    const ind = (etiqueta, nombreIcono, d) => el('div', { class: 'lip-indicador' },
      el('div', { class: 'lip-indicador-cabeza' }, el('span', { text: etiqueta }), icono(nombreIcono)),
      el('div', { class: 'lip-indicador-valor' }, cifra(d.valor, d.unidad)),
      delta(d.valor, d.anterior, d.unidad));
    return tarjeta({ 'aria-labelledby': 'lip-t-resumen' },
      cabecera(titulo, nota, 'lip-t-resumen'),
      el('div', { class: 'lip-indicadores' },
        ind('Ventas', 'ventas', k.ventas),
        ind('Leads atendidos', 'leads', k.leads),
        ind('Llamadas', 'llamadas', k.llamadas),
        ind('Conversión', 'conversion', k.conversion)));
  }

  // Tarjeta exclusiva del área Marketing: resumen de Google Ads y Meta Ads (día vs anterior + mes en curso).
  function seccionAdsMarketing(ads) {
    if (!ads || !ads.disponible) {
      return tarjeta({ 'aria-labelledby': 'lip-t-ads' },
        cabecera('Resumen Google Ads y Meta Ads', null, 'lip-t-ads'),
        el('p', { class: 'lip-vacio', text: 'Todavía no hay datos de Google Ads ni Meta Ads cargados en hub.' }));
    }
    const k = ads.kpis;
    const ind = (etiqueta, nombreIcono, d, opciones) => el('div', { class: 'lip-indicador' },
      el('div', { class: 'lip-indicador-cabeza' }, el('span', { text: etiqueta }), icono(nombreIcono)),
      el('div', { class: 'lip-indicador-valor' }, d.unidad === 'usd' ? usd(d.valor) : cifra(d.valor, d.unidad)),
      delta(d.valor, d.anterior, d.unidad, opciones));
    const m = ads.mesActual || { google: {}, meta: {}, total: {} };
    const filaPlat = (nombre, d, destacar = false) => el('tr', destacar ? { class: 'lip-fila-total' } : null,
      el('td', { text: nombre }),
      el('td', { text: usd(d.inversion || 0) }),
      el('td', { text: num.format(d.clics || 0) }),
      el('td', { text: num.format(d.impresiones || 0) }),
      el('td', { text: num.format(d.resultados || 0) }));
    const nombreMes = ads.mes ? nombreMesIso(ads.mes) : 'Mes en curso';
    return tarjeta({ 'aria-labelledby': 'lip-t-ads' },
      cabecera('Resumen Google Ads y Meta Ads', `Cambio frente al día anterior · acumulado de ${nombreMes}`, 'lip-t-ads'),
      ads.faltanCostos && ads.faltanCostos.length > 0 && el('p', { class: 'lip-aviso', role: 'status', text: `Datos parciales: ${ads.faltanCostos.join(' · ')}` }),
      el('div', { class: 'lip-indicadores' },
        ind('Inversión', 'dolar', k.inversion, { neutro: true }),
        ind('Clics', 'ventas', k.clics),
        ind('Impresiones', 'ojo', k.impresiones),
        ind('Resultados', 'logro', k.resultados)),
      el('div', { class: 'lip-comparacion-cabeza' },
        el('h3', { text: `Acumulado de ${nombreMes}` }),
        el('p', { class: 'lip-periodo', text: 'Google Ads (llamadas desde anuncios) y Meta Ads (resultados)' })),
      el('div', { class: 'lip-tabla-envoltura' }, el('table', { class: 'lip-tabla' },
        el('thead', null, el('tr', null, ['Plataforma', 'Inversión', 'Clics', 'Impresiones', 'Resultados'].map((t) => el('th', { scope: 'col', text: t })))),
        el('tbody', null,
          filaPlat('Google Ads', m.google),
          filaPlat('Meta Ads', m.meta),
          filaPlat('Total', m.total, true)))));
  }

  function seccionAlertas(r) {
    const fila = (a) => el('details', { class: `lip-alerta ${a.tipo === 'riesgo' ? 'riesgo' : 'logro'}` },
      el('summary', null,
        el('span', { class: 'lip-alerta-icono' }, icono(a.tipo === 'riesgo' ? 'alerta' : 'logro')),
        el('span', { class: 'lip-alerta-textos' },
          el('span', { class: 'lip-alerta-titulo' }, el('b', { text: a.cantidad }), ` ${a.titulo}`),
          el('span', { class: 'lip-alerta-resumen', text: a.analisis })),
        el('span', { class: 'lip-alerta-flecha' }, icono('abajo', true))),
      el('div', { class: 'lip-alerta-detalle' },
        el('p', null,
          a.analisisFuente === 'gemini' && el('span', { class: 'lip-pastilla lip-pastilla--ia', text: 'IA' }),
          el('b', { text: 'Análisis: ' }), a.analisis),
        el('div', { class: 'lip-nombres' }, (a.asesores || []).map((n) => el('span', { text: n })))));
    const grupo = (titulo, lista) => lista.length > 0 && el('div', { class: 'lip-alertas-grupo' },
      el('h3', { class: 'lip-subtitulo', text: `${titulo} · ${lista.length}` }),
      lista.map(fila));
    const riesgos = r.alertas.filter((a) => a.tipo === 'riesgo');
    const logros = r.alertas.filter((a) => a.tipo !== 'riesgo');
    let vacio = 'Sin alertas para este día.';
    if (r.sinDatos) vacio = 'Las llamadas de este día no están cargadas en hub, así que no se calculan alertas.';
    return tarjeta({ 'aria-labelledby': 'lip-t-alertas' },
      cabecera('Alertas', 'Solo asesores activos', 'lip-t-alertas'),
      r.alertas.length ? [grupo('Requieren atención', riesgos), grupo('Logros', logros)] : el('p', { class: 'lip-vacio', text: vacio }));
  }

  function tablaComparacion(c) {
    return el('div', { class: 'lip-tabla-envoltura' }, el('table', { class: 'lip-tabla' },
      el('thead', null, el('tr', null, ['Métrica', 'Actual', 'Anterior', 'Cambio'].map((t) => el('th', { scope: 'col', text: t })))),
      el('tbody', null, c.filas.map((f) => {
        let cambio = '—';
        let clase = null;
        if (f.unidad === '%') {
          cambio = `${f.diferenciaPuntos > 0 ? '+' : ''}${num.format(f.diferenciaPuntos)} pp`;
          clase = f.diferenciaPuntos > 0 ? 'sube' : f.diferenciaPuntos < 0 ? 'baja' : null;
        } else if (f.variacion != null) {
          cambio = `${f.variacion > 0 ? '+' : ''}${num.format(f.variacion)} %`;
          clase = f.variacion > 0 ? 'sube' : f.variacion < 0 ? 'baja' : null;
        }
        return el('tr', null,
          el('td', { text: f.metrica }), el('td', { text: formatear(f.actual, f.unidad) }),
          el('td', { text: formatear(f.anterior, f.unidad) }), el('td', { class: clase, text: cambio }));
      }))));
  }

  // Selector de píldoras (pestañas). opciones: [{ nombre, ... }]; alElegir(opción).
  function selector(opciones, etiqueta, alElegir, inicial = 0) {
    const botones = opciones.map((o, i) => el('button', {
      class: 'lip-opcion', type: 'button', role: 'tab', 'aria-selected': i === inicial ? 'true' : 'false',
      onclick: () => {
        botones.forEach((b) => b.setAttribute('aria-selected', b === botones[i] ? 'true' : 'false'));
        alElegir(o);
      },
    }, o.icono && icono(o.icono, true), o.nombre));
    return el('div', { class: 'lip-selector', role: 'tablist', 'aria-label': etiqueta }, botones);
  }

  function seccionComparaciones(r) {
    const { diaria, semanal, mensual } = r.comparaciones;
    const opciones = [
      { nombre: 'Día', c: diaria },
      { nombre: 'Semana', c: semanal },
      { nombre: 'Mes', c: mensual, nota: 'Cierre preliminar: las cancelaciones pueden bajarlo' },
    ].filter((o) => o.c);
    if (!opciones.length) return null;
    const cuerpo = el('div', { role: 'tabpanel' });
    const mostrar = (o) => cuerpo.replaceChildren(...[
      el('div', { class: 'lip-comparacion-cabeza' },
        el('h3', { text: o.c.titulo }),
        el('p', { class: 'lip-periodo', text: `${o.c.actual} frente a ${o.c.anterior}` }),
        o.nota && el('span', { class: 'lip-pastilla', text: o.nota })),
      tablaComparacion(o.c),
      o.c.destacado && el('p', { class: 'lip-destacado' }, 'Mejor asesor: ', el('b', { text: o.c.destacado.nombre }), ` con ${num.format(o.c.destacado.ventas)} ventas.`),
    ].filter(Boolean));
    mostrar(opciones[0]);
    return tarjeta({ 'aria-labelledby': 'lip-t-comp' },
      cabecera('Comparaciones', null, 'lip-t-comp'),
      opciones.length > 1 && selector(opciones, 'Periodo de comparación', mostrar),
      cuerpo);
  }

  function aviso() {
    const r = app.resumen;
    if (r && r.aviso) return el('p', { class: 'lip-aviso', role: 'status', text: r.aviso });
    if (!app.puedePreguntar) return null;
    if (app.gemini === 'sin_configurar') return el('p', { class: 'lip-aviso', role: 'status', text: 'Gemini aún no está conectado en hub. Puedes ver el resumen; las preguntas mostrarán un aviso y no se descontarán.' });
    if (app.gemini === 'simulado') return el('p', { class: 'lip-aviso', role: 'status', text: 'Modo Demo activo: Lip responde y genera dashboards usando los datos sintéticos reales de PostgreSQL.' });
    return null;
  }

  function actualizarBadgeHistorial(n) {
    if (typeof n === 'number' && Number.isFinite(n)) conteoDashboards = n;
    const btn = raiz && raiz.querySelector('#lip-mis-dashboards');
    if (btn) {
      btn.replaceChildren(icono('tableros'), `Mis dashboards (${num.format(conteoDashboards)})`);
    }
  }

  function actualizarContextoDashboardUI() {
    const barra = raiz && raiz.querySelector('#lip-db-ctx');
    if (!barra) return;
    if (aclaracionPendiente) {
      barra.hidden = false;
      barra.replaceChildren(
        el('span', { text: 'Respondiendo aclaración del dashboard' }),
        el('button', {
          class: 'lip-boton lip-boton--enlace lip-boton--sm', type: 'button',
          onclick: () => { aclaracionPendiente = null; actualizarContextoDashboardUI(); },
        }, icono('cerrar', true), 'Cancelar'));
      return;
    }
    if (borradorDashboard) {
      barra.hidden = false;
      const titulo = borradorDashboard.datos?.titulo || borradorDashboard.especificacion?.titulo || 'Dashboard';
      barra.replaceChildren(
        el('span', null, 'Ajustando borrador: ', el('b', { text: titulo }), ' · escribe un cambio o sal para hacer otra consulta'),
        el('button', {
          class: 'lip-boton lip-boton--enlace lip-boton--sm', type: 'button',
          onclick: () => { borradorDashboard = null; actualizarContextoDashboardUI(); },
        }, icono('cerrar', true), 'Nueva consulta'));
      return;
    }
    barra.hidden = true;
    barra.replaceChildren();
  }

  function compositor() {
    const area = el('textarea', {
      id: 'lip-pregunta', rows: '1', maxlength: String(MAX_PREGUNTA), 'aria-label': 'Escribe tu pregunta',
      oninput: () => { ajustarAltura(area); actualizarCompositor(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); } },
    });
    const btnHistorial = !app.vistaComo && window.LipDashboard && el('button', {
      class: 'lip-boton lip-boton--sm lip-btn-historial', id: 'lip-mis-dashboards', type: 'button',
      onclick: () => window.LipDashboard.abrirHistorial({
        api,
        alCambiarConteo: (n) => actualizarBadgeHistorial(n),
      }),
    }, icono('tableros'), `Mis dashboards (${num.format(conteoDashboards)})`);

    return el('form', { class: 'lip-compositor', onsubmit: (e) => { e.preventDefault(); enviar(); } },
      el('div', { class: 'lip-sugerencias' }, (esAsesor() ? SUGERENCIAS_ASESOR : SUGERENCIAS).map((s) => el('button', {
        class: 'lip-sugerencia', type: 'button', text: s,
        onclick: () => { area.value = s; ajustarAltura(area); actualizarCompositor(); area.focus(); },
      }))),
      el('div', { class: 'lip-db-ctx', id: 'lip-db-ctx', hidden: true, role: 'status' }),
      el('div', { class: 'lip-caja' },
        area,
        el('button', { class: 'lip-enviar', id: 'lip-enviar', type: 'submit', 'aria-label': 'Enviar pregunta' }, icono('enviar'))),
      el('div', { class: 'lip-pie' },
        el('div', { class: 'lip-pie-izq' },
          el('span', { class: 'lip-cupo', id: 'lip-cupo', role: 'status' }),
          btnHistorial),
        el('span', { id: 'lip-contador' })));
  }

  function ajustarAltura(area) {
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 160)}px`;
    area.style.overflowY = area.scrollHeight > 160 ? 'auto' : 'hidden';
  }

  // En vista previa la pregunta se cobra al administrador: el cupo agotado del líder no bloquea.
  const sinCupo = () => Boolean(app.cupo && app.cupo.agotado) && !app.vistaComo;

  function actualizarCompositor() {
    const area = raiz.querySelector('#lip-pregunta');
    if (!area) return;
    const agotado = sinCupo();
    area.disabled = agotado || enviando;
    area.placeholder = agotado ? 'Ya usaste tu cupo de este mes. Se renueva el día 1.'
      : esAsesor() ? 'Pregunta por tus ventas, leads o llamadas, o por las de tus compañeros…' :'Pregunta por ventas, asesores, llamadas o metas…';
    raiz.querySelector('#lip-enviar').disabled = agotado || enviando || !area.value.trim();
    raiz.querySelectorAll('.lip-sugerencia').forEach((b) => { b.disabled = agotado || enviando; });
    const largo = area.value.length;
    raiz.querySelector('#lip-contador').textContent = largo > MAX_PREGUNTA * 0.8 ? `${largo}/${MAX_PREGUNTA}` : 'Enter para enviar · Shift + Enter para salto de línea';
  }

  // Chat vacío: logo grande y saludo en el centro. Se oculta (no se borra) con el primer mensaje,
  // porque el chat del súper admin se reutiliza al cambiar de pestaña.
  function bienvenida() {
    return el('div', { class: 'lip-bienvenida' },
      el('span', { class: 'lip-orbe lip-orbe--grande', 'aria-hidden': 'true' }),
      el('h2', { text: 'Hola, soy Lip' }),
      el('p', { text: 'Pregúntame por ventas, leads, llamadas o asesores de cualquier grupo. Te respondo con los mismos datos de Team Sales.' }));
  }

  // pensando: el logo gira rápido mientras se espera la respuesta de Gemini.
  function agregarMensaje(tipo, contenido, pensando = false) {
    const saludo = raiz.querySelector('.lip-bienvenida');
    if (saludo) saludo.hidden = true;
    const chat = raiz.querySelector('#lip-chat');
    const fila = el('div', { class: `lip-mensaje ${tipo}` },
      tipo !== 'yo' && el('span', { class: `lip-orbe${pensando ? ' lip-orbe--pensando' : ''}`, 'aria-hidden': 'true' }),
      el('div', { class: 'lip-burbuja' }, contenido));
    chat.append(fila);
    fila.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return fila;
  }

  // Lip no encontró la respuesta: se ofrece mandarla a la bandeja de Tickets de hub,
  // con un comentario opcional. El servidor ya guardó la pregunta y la respuesta; aquí va solo el código.
  function ofertaRevision(codigo) {
    const comentario = el('input', {
      class: 'lip-entrada lip-revision-comentario', type: 'text', maxlength: '1000',
      placeholder: 'Comentario para el administrador (opcional)', 'aria-label': 'Comentario para el administrador',
    });
    const estado = el('span', { class: 'lip-mensaje-form', role: 'status' });
    const boton = el('button', { class: 'lip-boton lip-boton--sm lip-boton--principal', type: 'button' }, icono('alerta', true), 'Enviar a revisión');
    const caja = el('div', { class: 'lip-revision' },
      el('p', { class: 'lip-revision-texto', text: '¿Crees que este dato debería estar? Envía la pregunta a revisión y le llega a un administrador como ticket.' }),
      el('div', { class: 'lip-editor-fila' }, comentario, boton),
      estado);
    boton.onclick = async () => {
      boton.disabled = true;
      comentario.disabled = true;
      estado.textContent = 'Enviando…';
      const r = await api('/revision', { method: 'POST', body: { revision: codigo, comentario: comentario.value } });
      if (r.ok) {
        caja.replaceChildren(el('p', { class: 'lip-revision-texto lip-verde' }, icono('visto', true),
          `Enviado como ticket #${r.datos.id}. Un administrador lo revisará.`));
        return;
      }
      estado.textContent = r.datos.error || 'No se pudo enviar. Intenta de nuevo.';
      // 410: la respuesta ya no está guardada; no tiene sentido reintentar.
      if (r.status !== 410) { boton.disabled = false; comentario.disabled = false; }
    };
    return caja;
  }

  async function enviar(textoDirecto = null) {
    const area = raiz.querySelector('#lip-pregunta');
    const pregunta = (textoDirecto != null ? String(textoDirecto) : area.value).trim();
    if (!pregunta || enviando || sinCupo()) return;
    enviando = true;
    raiz.querySelector('.lip')?.classList.add('lip-con-chat');
    if (textoDirecto == null) {
      area.value = '';
      ajustarAltura(area);
    }
    actualizarCompositor();
    agregarMensaje('yo', pregunta);
    const espera = agregarMensaje('bot', el('span', { class: 'lip-puntos', 'aria-label': 'Consultando a Gemini' }, el('i'), el('i'), el('i')), true);
    const miPantalla = pantalla;

    const cuerpo = { pregunta };
    if (aclaracionPendiente) {
      cuerpo.dashboard = { tipo: 'aclaracion', promptOriginal: aclaracionPendiente.promptOriginal };
    } else if (borradorDashboard) {
      cuerpo.dashboard = {
        tipo: 'ajuste',
        promptOriginal: borradorDashboard.promptOrigen,
        borrador: borradorDashboard.especificacion,
      };
    }

    const r = await api('/preguntar', { method: 'POST', body: cuerpo });
    if (miPantalla !== pantalla) return; // se volvió a abrir la sección: se descarta
    espera.remove();
    if (r.status === 401) { mostrarFallo(r); return; }
    if (r.ok) {
      const fila = agregarMensaje('bot', textoEnriquecido(r.datos.respuesta));
      const burbuja = fila.querySelector('.lip-burbuja');
      if (r.datos.aclaracion) {
        aclaracionPendiente = r.datos.aclaracion;
        const ops = Array.isArray(r.datos.aclaracion.opciones) ? r.datos.aclaracion.opciones : [];
        if (ops.length) {
          burbuja.append(el('div', { class: 'lip-aclaracion-ops' }, ops.map((op) => el('button', {
            class: 'lip-sugerencia', type: 'button', text: op,
            onclick: () => enviar(op),
          }))));
        }
      } else if (r.datos.dashboard && window.LipDashboard) {
        aclaracionPendiente = null;
        borradorDashboard = r.datos.dashboard;
        burbuja.classList.add('lip-burbuja--dashboard');
        burbuja.append(window.LipDashboard.renderizarTarjeta({
          dashboard: r.datos.dashboard,
          api,
          alGuardar: () => {
            actualizarBadgeHistorial(conteoDashboards + 1);
          },
          alAjustar: (d) => {
            borradorDashboard = d;
            actualizarContextoDashboardUI();
            if (area) area.focus();
          },
        }));
      } else {
        aclaracionPendiente = null;
      }
      if (r.datos.revision) burbuja.append(ofertaRevision(r.datos.revision));
      actualizarContextoDashboardUI();
    } else {
      agregarMensaje('bot error', r.datos.error || 'Ocurrió un error. Esta pregunta no se descontó.');
    }
    enviando = false;
    if (r.datos.cupo) actualizarCupo(r.datos.cupo); else actualizarCompositor();
    if (!sinCupo()) area.focus();
  }

  function mostrarPanelLider() {
    const u = app.usuario;
    const r = app.resumen;
    const banda = app.vistaComo && el('div', { class: 'lip-banda', role: 'status' },
      icono('ojo'),
      el('span', null, 'Vista previa: estás viendo el panel de ', el('b', { text: u.nombre }),
        `. ${esAsesor() ? 'Ve solo sus propias cifras. ' : ''}${esAsesor() ? 'Esta persona' : 'El líder'}`
          + (app.chatDelLider ? ' también tiene chat' : ' no tiene chat')
          + '; aquí tus preguntas se cargan a tu cuenta y no se le marca nada como visto.'));

    const esMarketing = app.perfilPanel === 'marketing';
    const s = app.secciones || { indicadores: true, alertas: true, comparaciones: true };
    const tarjetas = esMarketing
      ? [
          r.kpis && seccionIndicadores(r, 'Resumen de ventas', 'Toda la empresa · cambio frente al día anterior'),
          seccionAdsMarketing(app.resumenAds),
        ].filter(Boolean)
      : [
          s.indicadores && r.kpis && (esAsesor()
            ? seccionIndicadores(r, 'Tu resumen del día', 'Solo tus cifras · cambio frente al día anterior')
            : seccionIndicadores(r)),
          s.alertas && seccionAlertas(r),
          s.comparaciones && seccionComparaciones(r),
        ].filter(Boolean);
    const sinNada = !tarjetas.length && !app.puedePreguntar
      && tarjeta(null, el('p', { class: 'lip-vacio', text: 'Tu cuenta todavía no tiene tarjetas habilitadas. Pídele a un administrador que las active en Usuarios y Accesos.' }));

    raiz.replaceChildren(el('div', { class: 'lip lip-panel-lider' },
      banda, aviso(), encabezado(u, r), tarjetas, sinNada,
      app.puedePreguntar && el('div', { class: 'lip-chat', id: 'lip-chat', 'aria-live': 'polite', 'aria-label': 'Conversación con Lip' }),
      app.puedePreguntar && compositor()));
    if (app.puedePreguntar && app.cupo) actualizarCupo(app.cupo);
  }

  /* ---------- súper admin ---------- */

  const fechaCortaIso = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
  const nombreMesIso = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const MODO_GEMINI = {
    n8n: 'Conectado a n8n',
    sin_configurar: 'Sin conectar (falta LIP_N8N_WEBHOOK_URL o LIP_N8N_WEBHOOK_SECRETO en hub)',
    simulado: 'Modo Demo (datos sintéticos)',
  };
  const filaDato = (etiqueta, valor, clase) => [el('dt', { text: etiqueta }), el('dd', { class: clase, text: valor })];

  function usd(v) {
    if (v == null) return '—';
    const decimales = v === 0 || v >= 1 ? 2 : 4;
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'USD', minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
  }
  const tokensTotales = (t) => t.entrada + t.cache + t.salida + t.pensamiento;

  // Editor de un número (límite mensual o tope diario global). Vacío = sin límite.
  function editorLimite({ valor, predeterminado, personalizado, ruta, campo, etiqueta, min = 0, max = 1000, paso = 1, vacio = 'Sin límite', unidad = '', formato = (n) => num.format(n) }) {
    const entrada = el('input', {
      class: 'lip-entrada', type: 'number', inputmode: paso < 1 ? 'decimal' : 'numeric', min: String(min), max: String(max), step: String(paso),
      value: valor == null ? '' : String(valor), placeholder: vacio, 'aria-label': etiqueta,
    });
    const mensaje = el('span', { class: 'lip-mensaje-form', role: 'status' });
    const guardar = async (cuerpo) => {
      mensaje.textContent = 'Guardando…';
      mensaje.className = 'lip-mensaje-form';
      const r = await api(ruta, { method: 'PUT', body: cuerpo });
      if (!r.ok) { mensaje.textContent = r.datos.error || 'No se pudo guardar.'; mensaje.className = 'lip-mensaje-form lip-rojo'; return; }
      cargarAdmin();
    };
    const textoPred = predeterminado == null ? vacio.toLowerCase() : formato(predeterminado);
    return el('form', {
      class: 'lip-editor',
      onsubmit: (e) => { e.preventDefault(); guardar({ [campo]: entrada.value.trim() === '' ? null : Number(entrada.value) }); },
    },
    el('div', { class: 'lip-editor-fila' },
      entrada,
      el('button', { class: 'lip-boton lip-boton--sm', type: 'submit' }, 'Guardar'),
      personalizado && el('button', { class: 'lip-boton lip-boton--enlace lip-boton--sm', type: 'button', onclick: () => guardar({ restaurar: true }) }, `Restaurar (${textoPred})`)),
    el('span', { class: 'lip-ayuda', text: `${unidad ? `En ${unidad} · ` : ''}Vacío = ${vacio.toLowerCase()}${personalizado ? ' · cambiado desde este panel' : ''}` }),
    mensaje);
  }

  function filasLimite(l, permisos) {
    if (!l.cupo) return [];
    const c = l.cupo;
    const gasto = (l.limite == null ? `${usd(c.gastado)} · sin límite` : `${usd(c.gastado)} de ${usd(l.limite)} (${textoPorcentaje(porcentajeUsado(c))})`)
      + (l.chat ? '' : ' · sin chat');
    return [
      el('dt', { text: 'Límite mensual' }),
      el('dd', null, permisos.costos ? editorLimite({
        valor: l.limite, predeterminado: l.limitePredeterminado, personalizado: l.limitePersonalizado,
        ruta: `/admin/lideres/${encodeURIComponent(l.id)}/limite`, campo: 'limite',
        etiqueta: `Límite mensual en dólares de ${l.nombre}`, paso: 0.01, unidad: 'dólares por mes', formato: usd,
      }) : (l.limite == null ? 'Sin límite' : usd(l.limite))),
      ...filaDato('Gasto del mes', gasto, c.agotado ? 'lip-rojo' : null),
    ];
  }

  function tarjetaLider(l, permisos) {
    const v = l.comparaciones.vistas;
    const p = l.comparaciones.pendientes;
    const semanal = (v.semanal ? `Vista el ${fechaCortaIso(v.semanal)}` : 'Aún no la ha visto') + (p.semanal ? ' · sale en su próximo ingreso' : '');
    const mensual = (v.mensual ? `Vio el cierre de ${nombreMesIso(v.mensual)}` : 'Aún no la ha visto') + (p.mensual ? ' · sale en su próximo ingreso' : '');
    const filas = [
      ...filaDato('Grupo', l.grupo ? l.area : 'Sin grupo: ve toda la empresa'),
      ...filaDato('Asesores activos', String(l.asesores), l.asesores ? null : 'lip-ambar'),
      ...(l.marketing ? filaDato('Campañas', 'Sí, por el área Marketing') : []),
      ...filaDato('Comp. semanal', semanal),
      ...filaDato('Comp. mensual', mensual),
      ...filasLimite(l, permisos),
    ];
    // --filas: cuántas filas tiene la lista de datos, para que el CSS alinee cada fila con la de las tarjetas vecinas.
    const n = filas.filter((x) => x && x.tagName === 'DT').length;
    const tarjetaL = el('article', { class: 'lip-tarjeta lip-tarjeta--lider' },
      el('div', { class: 'lip-lider-cabeza' },
        avatar(l, 'lip-avatar--sm'),
        el('div', null, el('strong', { text: l.nombre }), el('span', { text: `${l.cargo} · ${l.area}` }), el('span', { text: l.correo }))),
      el('dl', { class: 'lip-datos' }, ...filas),
      el('div', { class: 'lip-acciones' },
        permisos.lideres && l.cupo && el('button', {
          class: 'lip-boton lip-boton--sm', type: 'button',
          onclick: async () => {
            if (!window.confirm(`¿Reiniciar el cupo de ${l.nombre}? Lo gastado este mes vuelve a 0 y tendrá de nuevo todo su límite. Lo que ya cobró Google no cambia.`)) return;
            const r = await api(`/admin/lideres/${encodeURIComponent(l.id)}/reiniciar`, { method: 'POST' });
            if (!r.ok) { window.alert(r.datos.error || 'No se pudo reiniciar.'); return; }
            cargarAdmin();
          },
        }, icono('reiniciar', true), 'Reiniciar cupo')),
      el('p', { class: 'lip-ayuda', text: 'Para ver su panel tal como lo ve, usa "Preview User" en el menú de hub.' }));
    tarjetaL.style.setProperty('--filas', String(n));
    return tarjetaL;
  }

  function vistaLideres(a) {
    if (!a.lideres) return tarjeta(null, el('p', { class: 'lip-vacio', text: 'No tienes acceso a los usuarios activos de Lip. Pídelo a un administrador en Usuarios y Accesos → Accesos (sección Lip).' }));
    return [
      cabecera('Usuarios activos', `${plural(a.lideres.length, 'usuario', 'usuarios')} con acceso a Lip: los team leaders y quien tenga "Entrar a Lip" o "Chat con Gemini" en Usuarios y Accesos`),
      a.lideres.length
        ? el('div', { class: 'lip-rejilla' }, a.lideres.map((l) => tarjetaLider(l, a.permisos || {})))
        : tarjeta(null, el('p', { class: 'lip-vacio', text: 'Todavía no hay usuarios activos en Lip. Se dan de alta en "Usuarios y Accesos" de hub.' })),
    ];
  }

  /* Costo de Gemini */
  function editorPrecios(c) {
    const p = c.precios;
    const campo = (nombre, valor, etiqueta) => el('label', { class: 'lip-campo-precio' },
      el('span', { text: etiqueta }),
      el('input', { class: 'lip-entrada', type: 'number', name: nombre, min: '0', max: '1000', step: '0.0001', inputmode: 'decimal', value: String(valor), required: true }));
    const mensaje = el('span', { class: 'lip-mensaje-form', role: 'status' });
    const mandar = async (cuerpo) => {
      mensaje.textContent = 'Guardando…';
      const r = await api('/admin/precios', { method: 'PUT', body: cuerpo });
      if (!r.ok) { mensaje.textContent = r.datos.error || 'No se pudo guardar.'; mensaje.className = 'lip-mensaje-form lip-rojo'; return; }
      cargarAdmin();
    };
    const form = el('form', {
      class: 'lip-editor',
      onsubmit: (e) => { e.preventDefault(); const d = new FormData(form); mandar({ entrada: d.get('entrada'), salida: d.get('salida') }); },
    },
    el('div', { class: 'lip-editor-fila' },
      campo('entrada', p.entrada, 'Entrada'),
      campo('salida', p.salida, 'Salida'),
      el('button', { class: 'lip-boton lip-boton--sm', type: 'submit' }, 'Guardar')),
    p.personalizados && el('button', { class: 'lip-boton lip-boton--enlace lip-boton--sm', type: 'button', onclick: () => mandar({ restaurar: true }) },
      `Restaurar (${c.preciosPredeterminados.entrada} / ${c.preciosPredeterminados.salida})`),
    el('span', { class: 'lip-ayuda', text: `Dólares por millón de tokens. La caché se cobra a ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 }).format(p.cache)}. Aplica a las llamadas que vengan después.` }),
    mensaje);
    return form;
  }

  /* ---------- Costo de Gemini: va en Dashboard General de hub, con el diseño de sus dashboards ----------
     Usa los componentes de public/css/dashboard-hub.css (los de Team Sales): .card, .card-h, .kpi2 con su detalle
     .k2-pop, .grid, .tbl, .legend, .vseg y .chart con ECharts. La descarga a Excel la ponen CSV.decorate y CSV.place. */
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const coloresTablero = () => ({
    ink: cssVar('--ink'), ink2: cssVar('--ink-2'), muted: cssVar('--muted'), grid: cssVar('--grid'), axis: cssVar('--axis'),
    surface: cssVar('--surface'), hair: cssVar('--hair'),
    series: ['--s-blue', '--s-orange', '--s-aqua'].map(cssVar),
  });
  // Cada modelo con su color (azul, naranja, aqua, en el orden en que apareció); lo que no es un modelo real, en gris.
  const MODELOS_NEUTROS = new Set(['Sin registro de modelo', 'Simulado (sin Gemini)', 'Modelo sin nombre']);
  function coloresDeModelos(modelos, c) {
    const colores = new Map();
    let i = 0;
    for (const m of modelos) colores.set(m.modelo, MODELOS_NEUTROS.has(m.modelo) || i >= c.series.length ? c.axis : c.series[i++]);
    return colores;
  }
  const unDecimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
  const tokensCortos = (n) => (n >= 1e6 ? `${unDecimal.format(n / 1e6)} M` : n >= 1e3 ? `${unDecimal.format(n / 1e3)} mil` : num.format(n));
  const usdEje = (v) => (v === 0 ? 'US$0' : `US$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: v >= 0.01 ? 2 : 4 }).format(v)}`);
  // Los globos de ECharts se arman con HTML: todo texto que venga de datos se escapa.
  const escapar = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  let graficas = [];
  function soltarGraficas() {
    graficas.forEach((g) => { if (g._ro) g._ro.disconnect(); if (!g.isDisposed()) g.dispose(); });
    graficas = [];
  }
  function crearGrafica(nodo, opcion) {
    const g = window.echarts.init(nodo, null, { renderer: 'svg' });
    g.setOption(opcion);
    if (window.ResizeObserver) {
      g._ro = new ResizeObserver(() => { if (!g.isDisposed()) g.resize(); });
      g._ro.observe(nodo);
    }
    graficas.push(g);
    return g;
  }

  // Interruptor de los dashboards de hub (.vseg): la píldora se desliza a la opción elegida.
  function interruptor(opciones, etiqueta, alCambiar) {
    let actual = 0;
    const ind = el('span', { class: 'vseg-ind', 'aria-hidden': 'true' }, el('span', { class: 'vseg-face' }));
    const botones = opciones.map((o, i) => el('button', {
      type: 'button', role: 'radio', class: `vseg-opt${i === 0 ? ' active' : ''}`, 'aria-checked': i === 0 ? 'true' : 'false', tabindex: i === 0 ? '0' : '-1', text: o.nombre,
    }));
    const caja = el('div', { class: 'vseg no-anim', role: 'radiogroup', 'aria-label': etiqueta }, ind, botones);
    const colocar = () => {
      const b = botones[actual];
      ind.style.setProperty('--x', `${b.offsetLeft}px`);
      ind.style.setProperty('--w', `${b.offsetWidth}px`);
    };
    const elegir = (i) => {
      if (i === actual) return;
      actual = i;
      botones.forEach((b, j) => { b.classList.toggle('active', j === i); b.setAttribute('aria-checked', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
      colocar();
      alCambiar(opciones[i]);
    };
    botones.forEach((b, i) => b.addEventListener('click', () => elegir(i)));
    caja.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      elegir((actual + 1) % botones.length);
      botones[actual].focus();
    });
    requestAnimationFrame(() => { colocar(); requestAnimationFrame(() => caja.classList.remove('no-anim')); });
    if (window.ResizeObserver) new ResizeObserver(colocar).observe(caja);
    return caja;
  }

  // Tarjeta KPI de los dashboards de hub (.kpi2) con su detalle (.k2-pop): se abre con 1 s de cursor encima,
  // con un toque en el celular o con Enter. Lo maneja controlarDetalles(), solo dentro de Lip.
  function kpiTablero({ etiqueta, valor, color, icono: ic, delta, lado, detalle }) {
    const d = detalle || {};
    const pop = el('div', { class: 'k2-pop', role: 'dialog', 'aria-label': `Detalle de ${etiqueta}` },
      el('div', { class: 'k2p-h' },
        el('span', { class: 'k2p-ic' }, icono(ic)),
        el('div', null, el('b', { text: etiqueta }), d.sub && el('small', { text: d.sub })),
        el('button', { class: 'k2p-x', type: 'button', 'aria-label': 'Cerrar', text: '×' })),
      d.cols && el('div', { class: 'k2p-cols' }, d.cols.map((col, i) => el('div', { class: `k2p-col${i === 0 ? ' cur' : ''}` },
        el('span', { class: 'k2p-tag', text: col.tag }),
        col.rango && el('span', { class: 'k2p-range', text: col.rango }),
        el('b', { class: 'num', text: col.valor })))),
      d.variacion && el('div', { class: `k2p-var ${d.variacion.clase}` },
        el('span', { class: 'k2p-chip', text: d.variacion.chip }), el('span', { text: d.variacion.texto })),
      d.nota && el('p', { class: 'k2p-note', text: d.nota }));
    return el('div', {
      class: 'card kpi2', style: { '--k': color, '--k-ink': '#ffffff' }, tabindex: '0', 'aria-expanded': 'false',
      'aria-label': `${etiqueta}: ${valor}. Deja el cursor 1 segundo o pulsa Enter para ver el detalle.`,
    },
    el('div', { class: 'k2-top' }, el('span', { class: 'k2-ic' }, icono(ic)), pop),
    el('div', { class: 'k2-body' },
      el('div', { class: 'k2-main' }, el('div', { class: 'k2-v num', text: valor }), el('div', { class: 'k2-l', text: etiqueta })),
      el('div', { class: 'k2-side' },
        delta && el('span', { class: `delta ${delta.clase}` }, delta.icono && icono(delta.icono, true), delta.texto),
        lado && el('span', { class: 'k-cmp', text: lado }))));
  }

  // Abre y cierra los detalles de las tarjetas KPI de Lip. Los eventos no siguen hacia document: los tableros de hub
  // (Team Sales, Fastgem…) escuchan ahí las .kpi2 de toda la página y se cruzarían con estos.
  function controlarDetalles(contenedor) {
    if (contenedor.dataset.lipDetalles) return;
    contenedor.dataset.lipDetalles = '1';
    let encima = null;
    let espera = null;
    const cerrar = (k) => { k.classList.remove('pop-open', 'k2-wait', 'pop-right', 'pop-up'); k.setAttribute('aria-expanded', 'false'); };
    const abrirDetalle = (k) => {
      contenedor.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && cerrar(x));
      k.classList.remove('k2-wait', 'pop-right', 'pop-up');
      k.classList.add('pop-open');
      k.setAttribute('aria-expanded', 'true');
      const pop = k.querySelector('.k2-pop');
      const r = k.getBoundingClientRect();
      if (r.left + pop.offsetWidth > window.innerWidth - 12) k.classList.add('pop-right');
      if (window.innerHeight - r.bottom < pop.offsetHeight + 16 && r.top > pop.offsetHeight + 16) k.classList.add('pop-up');
    };
    const salir = (k) => {
      clearTimeout(espera);
      k.classList.remove('k2-wait');
      if (k.classList.contains('pop-open')) k.lipCierre = setTimeout(() => cerrar(k), 220);
    };
    contenedor.addEventListener('pointerover', (e) => {
      e.stopPropagation();
      if (e.pointerType !== 'mouse') return;
      const k = e.target.closest('.kpi2');
      if (k === encima) return;
      if (encima) salir(encima);
      encima = k;
      if (!k) return;
      clearTimeout(k.lipCierre);
      if (k.classList.contains('pop-open')) return;
      void k.offsetWidth; // reinicia la barra de progreso
      k.classList.add('k2-wait');
      espera = setTimeout(() => { if (k.isConnected && encima === k) abrirDetalle(k); }, 1000);
    });
    contenedor.addEventListener('pointerleave', () => { if (encima) salir(encima); encima = null; });
    contenedor.addEventListener('click', (e) => {
      const k = e.target.closest('.kpi2');
      if (!k) { contenedor.querySelectorAll('.kpi2.pop-open').forEach(cerrar); return; }
      e.stopPropagation();
      if (e.target.closest('.k2p-x')) { cerrar(k); return; }
      contenedor.querySelectorAll('.kpi2.pop-open').forEach((x) => x !== k && cerrar(x));
      if (e.pointerType && e.pointerType !== 'mouse' && !e.target.closest('.k2-pop')) (k.classList.contains('pop-open') ? cerrar(k) : abrirDetalle(k));
    });
    contenedor.addEventListener('keydown', (e) => {
      const k = e.target.closest && e.target.closest('.kpi2');
      if (!k) return;
      e.stopPropagation();
      if (e.key === 'Escape') { cerrar(k); return; }
      if (e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); k.classList.contains('pop-open') ? cerrar(k) : abrirDetalle(k); }
    });
  }

  // Variación de un costo: subir es desfavorable (rojo), bajar es favorable (verde), como en los tableros de hub.
  function variacionCosto(actual, anterior) {
    const d = Math.round((actual - anterior) * 1e6) / 1e6;
    if (!d) return { clase: 'flat', texto: 'Igual', chip: 'Igual' };
    return { clase: d > 0 ? 'down' : 'up', icono: d > 0 ? 'sube' : 'baja', texto: usd(Math.abs(d)), chip: `${d > 0 ? '+' : '−'}${usd(Math.abs(d))}` };
  }

  function kpisCostos(c) {
    const hoy = c.hoy;
    const ayer = c.ultimos7.length > 1 ? c.ultimos7[c.ultimos7.length - 2] : null;
    const diaHoy = c.ultimos7.length ? c.ultimos7[c.ultimos7.length - 1].dia : null;
    const varHoy = variacionCosto(hoy.costo, ayer ? ayer.costo : 0);
    const mes = c.mes;
    return el('div', { class: 'grid lip-g-4' },
      kpiTablero({
        etiqueta: 'Costo de hoy', valor: usd(hoy.costo), color: cssVar('--s-blue'), icono: 'dolar', delta: varHoy,
        lado: plural(hoy.preguntas, 'pregunta', 'preguntas'),
        detalle: {
          sub: 'Preguntas del chat y análisis diario de alertas',
          cols: [
            { tag: 'Hoy', rango: diaHoy ? fechaCortaIso(diaHoy) : '', valor: usd(hoy.costo) },
            { tag: 'Ayer', rango: ayer ? fechaCortaIso(ayer.dia) : '', valor: ayer ? usd(ayer.costo) : '—' },
          ],
          variacion: { clase: varHoy.clase, chip: varHoy.chip, texto: varHoy.clase === 'flat' ? 'Igual que ayer' : `${varHoy.clase === 'down' ? 'Subió' : 'Bajó'} frente a ayer` },
          nota: `Hoy: ${plural(hoy.preguntas, 'pregunta', 'preguntas')} y ${plural(hoy.analisis, 'análisis', 'análisis')}.`,
        },
      }),
      kpiTablero({
        etiqueta: 'Costo del mes', valor: usd(mes.costo), color: cssVar('--s-violet'), icono: 'calendario',
        lado: `Mes anterior: ${usd(c.mesAnterior.costo)}`,
        detalle: {
          sub: nombreMesIso(mes.mes),
          cols: [
            { tag: 'Este mes', rango: nombreMesIso(mes.mes), valor: usd(mes.costo) },
            { tag: 'Mes anterior', rango: nombreMesIso(c.mesAnterior.mes), valor: usd(c.mesAnterior.costo) },
          ],
          nota: 'El mes en curso todavía no termina: para compararlo con el anterior, mira la proyección.',
        },
      }),
      kpiTablero({
        etiqueta: 'Proyección del mes', valor: usd(c.proyeccionMes), color: cssVar('--s-orange'), icono: 'ventas',
        lado: c.proyeccionMes == null ? 'Aún sin consumo' : 'Al ritmo actual',
        detalle: {
          sub: 'Cuánto costaría el mes si se mantiene el ritmo',
          cols: [
            { tag: 'Proyección', valor: usd(c.proyeccionMes) },
            { tag: 'Llevas', valor: usd(mes.costo) },
          ],
          nota: 'Costo del mes ÷ días de operación ya pasados × días de operación del mes (de lunes a sábado). Es una estimación.',
        },
      }),
      kpiTablero({
        etiqueta: 'Promedio por pregunta', valor: usd(c.promedioPorPregunta), color: cssVar('--s-aqua'), icono: 'chat',
        lado: c.tokensPorPregunta != null ? `${tokensCortos(c.tokensPorPregunta)} tokens` : 'Aún sin preguntas',
        detalle: {
          sub: 'Solo preguntas del chat de este mes',
          cols: [
            { tag: 'Costo', valor: usd(c.promedioPorPregunta) },
            { tag: 'Tokens', valor: c.tokensPorPregunta != null ? num.format(c.tokensPorPregunta) : '—' },
          ],
          nota: 'No incluye el análisis diario de alertas, que se cobra aparte una vez al día.',
        },
      }));
  }

  // Consumo por día y por modelo (columnas apiladas), con la línea punteada del promedio diario.
  function tarjetaConsumoDiario(pm) {
    const c = coloresTablero();
    const colores = coloresDeModelos(pm.modelos, c);
    const orden = pm.modelos.map((m) => m.modelo);
    const hayConsumo = pm.modelos.some((m) => m.llamadas > 0);
    const nodo = el('div', { class: 'chart', role: 'img', 'aria-label': `Consumo de Gemini por día y por modelo, últimos ${pm.dias} días` });
    let medida = 'costo';
    const dibujar = () => {
      const valor = (f) => (f ? (medida === 'costo' ? f.costo : f.tokens) : 0);
      const totales = pm.serie.map((d) => orden.reduce((s, m) => s + valor(d.modelos[m]), 0));
      const conConsumo = totales.filter((t) => t > 0);
      const media = conConsumo.length ? conConsumo.reduce((s, t) => s + t, 0) / conConsumo.length : 0;
      const texto = (v) => (medida === 'costo' ? usd(v) : `${num.format(Math.round(v))} tokens`);
      const opcion = {
        textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: c.ink2 },
        animationDuration: 500,
        grid: { left: 8, right: 12, top: 26, bottom: 8, containLabel: true },
        tooltip: {
          trigger: 'axis', axisPointer: { type: 'shadow' },
          backgroundColor: c.surface, borderColor: c.hair, borderWidth: 1, padding: [8, 12], textStyle: { color: c.ink, fontSize: 12 },
          extraCssText: 'border-radius:12px;box-shadow:0 10px 30px rgba(16,24,40,.18);',
          formatter: (ps) => {
            const d = pm.serie[ps[0].dataIndex];
            const filas = orden.filter((m) => d.modelos[m]).map((m) => `<div class="r"><span><i style="background:${colores.get(m)}"></i>${escapar(m)}</span><b>${escapar(`${num.format(d.modelos[m].tokens)} tokens · ${usd(d.modelos[m].costo)}`)}</b></div>`);
            return `<div class="chart-tip"><div class="t">${escapar(fechaCortaIso(d.dia))}</div>${filas.join('') || '<div class="r"><span>Sin consumo</span></div>'}</div>`;
          },
        },
        xAxis: { type: 'category', data: pm.serie.map((d) => fechaCortaIso(d.dia)), axisTick: { show: false }, axisLine: { lineStyle: { color: c.axis } }, axisLabel: { color: c.muted, fontSize: 11.5, margin: 12, hideOverlap: true } },
        yAxis: { type: 'value', splitNumber: 4, axisLabel: { color: c.muted, fontSize: 11, formatter: medida === 'costo' ? usdEje : tokensCortos }, splitLine: { lineStyle: { color: c.grid, type: [4, 4] } } },
        series: orden.map((m, i) => ({
          name: m, type: 'bar', stack: 'consumo', barMaxWidth: 26, barCategoryGap: '34%',
          data: pm.serie.map((d) => valor(d.modelos[m])),
          itemStyle: { color: colores.get(m), borderRadius: i === orden.length - 1 ? [7, 7, 2, 2] : 0 },
          emphasis: { focus: 'series' },
          ...(i === orden.length - 1 && media > 0 ? {
            markLine: {
              silent: true, symbol: 'none', data: [{ yAxis: media }],
              lineStyle: { color: c.muted, type: [4, 4], width: 1.5 },
              label: { position: 'insideEndTop', color: c.muted, fontSize: 11, formatter: `Promedio diario ${texto(media)}` },
            },
          } : {}),
        })),
      };
      const g = window.echarts.getInstanceByDom(nodo);
      if (g) g.setOption(opcion, true); else crearGrafica(nodo, opcion);
    };
    const tarjeta = el('div', { class: 'card' },
      el('div', { class: 'card-h' },
        el('div', null, el('h3', { text: 'Consumo por día' }), el('p', { text: `Últimos ${pm.dias} días, por modelo. La línea punteada es el promedio de los días con consumo.` })),
        hayConsumo && el('div', { class: 'card-tools' }, interruptor([{ nombre: 'Costo', medida: 'costo' }, { nombre: 'Tokens', medida: 'tokens' }], 'Qué mostrar en la gráfica', (o) => { medida = o.medida; dibujar(); }))),
      orden.length > 0 && el('div', { class: 'legend' }, pm.modelos.map((m) => el('span', null, el('i', { style: { background: colores.get(m.modelo) } }), m.modelo))),
      hayConsumo ? nodo : el('div', { class: 'empty' }, el('div', null, el('b', { text: 'Sin datos' }), el('br'), `Sin consumo de Gemini en los últimos ${pm.dias} días.`)));
    if (hayConsumo) requestAnimationFrame(() => { if (nodo.isConnected && window.echarts) dibujar(); });
    return tarjeta;
  }

  function tarjetaModeloActual(pm, precios) {
    const total = pm.modelos.reduce((s, m) => ({ tokens: s.tokens + m.tokens, costo: s.costo + m.costo, llamadas: s.llamadas + m.llamadas }), { tokens: 0, costo: 0, llamadas: 0 });
    const fp = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });
    const actual = pm.modeloActual;
    const cifra = (etiqueta, valor) => el('div', null, el('dt', { text: etiqueta }), el('dd', { class: 'num', text: valor }));
    return el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('div', null,
        el('h3', { text: 'Modelo actual' }),
        el('p', { text: actual ? 'El de la última respuesta real de Gemini' : 'Aparece con la primera respuesta de Gemini real' }))),
      el('div', { class: 'lip-modelo-nombre', text: actual || 'Gemini aún no ha respondido' }),
      actual && el('p', { class: 'lip-ayuda', text: `Precio cargado: ${fp.format(precios.entrada)} entrada · ${fp.format(precios.salida)} respuesta (US$ por millón de tokens).` }),
      el('dl', { class: 'lip-cifras', 'aria-label': `Totales de los últimos ${pm.dias} días` },
        cifra('Costo', usd(total.costo)), cifra('Tokens', tokensCortos(total.tokens)), cifra('Llamadas', num.format(total.llamadas))),
      el('p', { class: 'lip-ayuda', text: `Totales de los últimos ${pm.dias} días.` }));
  }

  const tablaTablero = (columnas, filas) => el('div', { class: 'tbl-wrap' }, el('table', { class: 'tbl' },
    el('thead', null, el('tr', null, columnas.map((t, i) => el('th', { scope: 'col', class: i ? 'r' : null, text: t })))),
    el('tbody', null, filas)));
  const celda = (texto, clase) => el('td', { class: clase, text: texto });

  function tarjetaPorModelo(pm) {
    const c = coloresTablero();
    const colores = coloresDeModelos(pm.modelos, c);
    const filas = pm.modelos.slice().reverse().map((m) => el('tr', null,
      el('td', null, el('i', { class: 'sw-dot', style: { background: colores.get(m.modelo) } }), m.modelo,
        m.modelo === pm.modeloActual && el('span', { class: 'lip-pastilla lip-pastilla--acento', text: 'Actual' })),
      celda(m.primerDia === m.ultimoDia ? fechaCortaIso(m.primerDia) : `${fechaCortaIso(m.primerDia)} – ${fechaCortaIso(m.ultimoDia)}`, 'r'),
      celda(num.format(m.llamadas), 'r num'),
      celda(num.format(m.tokens), 'r num'),
      celda(usd(m.costo), 'r num'),
      celda(m.tokens > 0 ? usd((m.costo / m.tokens) * 1e6) : '—', 'r num')));
    return el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('div', null, el('h3', { text: 'Por modelo' }), el('p', { text: `Últimos ${pm.dias} días. El costo de cada día quedó con el precio vigente ese día.` }))),
      filas.length
        ? tablaTablero(['Modelo', 'Usado', 'Llamadas', 'Tokens', 'Costo', 'Costo por millón'], filas)
        : el('div', { class: 'empty' }, el('div', null, el('b', { text: 'Sin datos' }), el('br'), 'Todavía no hay consumo registrado.')));
  }

  function tarjetaUltimos7(c) {
    const filas = c.ultimos7.slice().reverse().map((d) => el('tr', null,
      celda(fechaCortaIso(d.dia)), celda(num.format(d.preguntas), 'r num'), celda(num.format(d.analisis), 'r num'),
      celda(num.format(tokensTotales(d)), 'r num'), celda(usd(d.costo), 'r num')));
    return el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('div', null, el('h3', { text: 'Últimos 7 días' }), el('p', { text: 'Preguntas del chat, análisis diario, tokens y costo por día' }))),
      tablaTablero(['Día', 'Preguntas', 'Análisis', 'Tokens', 'Costo'], filas));
  }

  function tarjetaGasto(lista) {
    const conLimite = lista.filter((l) => l.limite != null);
    const maximo = conLimite.reduce((s, l) => s + l.limite, 0);
    const sinLimite = lista.length - conLimite.length;
    const filas = lista.map((l) => el('tr', null,
      celda(l.nombre),
      celda(usd(l.cupo.gastado), `r num${l.cupo.agotado ? ' lip-rojo' : ''}`),
      celda(l.limite == null ? 'Sin límite' : usd(l.limite), 'r num'),
      el('td', { class: 'r' }, l.limite == null ? '—' : el('div', { class: 'bar-cell' },
        barraConsumo(porcentajeUsado(l.cupo), `Cupo del mes usado por ${l.nombre}`), el('span', { class: 'num', text: textoPorcentaje(porcentajeUsado(l.cupo)) })))));
    return el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('div', null, el('h3', { text: 'Gasto del mes de quienes tienen chat' }),
        el('p', { text: `Si todos los que tienen límite lo agotan, el máximo es ${usd(maximo)} al mes${sinLimite ? ` más lo que usen ${plural(sinLimite, 'cuenta sin límite', 'cuentas sin límite')}` : ''}.` }))),
      tablaTablero(['Cuenta', 'Gastado', 'Límite', 'Usado'], filas),
      el('p', { class: 'lip-ayuda', text: 'Lo preguntado desde Preview User se carga al administrador. El límite de cada líder se cambia en su tarjeta, en Lip.' }));
  }

  function tarjetaTokensYPrecios(c) {
    const mes = c.mes;
    return el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('div', null, el('h3', { text: `Tokens de ${nombreMesIso(mes.mes)}` }), el('p', { text: 'Y los precios con los que se calcula el costo' }))),
      el('dl', { class: 'lip-datos' },
        ...filaDato('Entrada', num.format(mes.entrada)), ...filaDato('Entrada en caché', num.format(mes.cache)),
        ...filaDato('Respuesta', num.format(mes.salida)), ...filaDato('Razonamiento', num.format(mes.pensamiento)),
        el('dt', { text: 'Precios' }), el('dd', null, editorPrecios(c))));
  }

  // Tablas del botón "Descargar" de la barra de Dashboard General (CSV.place de hub).
  function tablasDescarga(c) {
    const pm = c.porModelo;
    const tablas = [{
      title: 'Últimos 7 días', cols: ['Día', 'Preguntas', 'Análisis', 'Tokens', 'Costo (US$)'],
      rows: c.ultimos7.map((d) => [d.dia, d.preguntas, d.analisis, tokensTotales(d), d.costo]),
    }];
    if (pm) {
      const orden = pm.modelos.map((m) => m.modelo);
      tablas.unshift(
        { title: `Costo por día y modelo (US$), últimos ${pm.dias} días`, cols: ['Día', ...orden], rows: pm.serie.map((d) => [d.dia, ...orden.map((m) => (d.modelos[m] ? d.modelos[m].costo : 0))]) },
        { title: `Por modelo, últimos ${pm.dias} días`, cols: ['Modelo', 'Llamadas', 'Tokens', 'Costo (US$)'], rows: pm.modelos.map((m) => [m.modelo, m.llamadas, m.tokens, m.costo]) });
    }
    return tablas;
  }

  function vistaCostos(c, conChat) {
    const mes = c.mes;
    return el('div', { class: 'lip-tablero' },
      mes.estimadas > 0 && el('p', { class: 'lip-aviso', role: 'status', text: `${plural(mes.estimadas, 'llamada de este mes es estimada', 'llamadas de este mes son estimadas')}: Gemini no informó los tokens (modo simulado), así que se calcularon por el largo del texto.` }),
      kpisCostos(c),
      c.porModelo && el('div', { class: 'grid g-main-side' }, tarjetaConsumoDiario(c.porModelo), tarjetaModeloActual(c.porModelo, c.precios)),
      el('div', { class: 'grid g-2' }, conChat.length > 0 ? tarjetaGasto(conChat) : tarjetaUltimos7(c), conChat.length > 0 ? tarjetaUltimos7(c) : tarjetaTokensYPrecios(c)),
      // "Por modelo" tiene 6 columnas: en media fila se cortaba. Va ancha y "Tokens y precios" a su lado, angosta.
      el('div', { class: !c.porModelo ? 'grid g-2' : conChat.length > 0 ? 'grid g-main-side' : 'grid' },
        c.porModelo && tarjetaPorModelo(c.porModelo), conChat.length > 0 && tarjetaTokensYPrecios(c)));
  }

  function vistaRechazos(r) {
    const filas = r.recientes.map((x) => el('tr', null,
      el('td', { text: new Date(x.fecha).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }),
      el('td', { text: x.como ? `${x.quien} (como ${x.como})` : x.quien }),
      el('td', { text: x.motivo === 'marketing' ? 'Marketing (sin costo)' : x.motivo === 'construccion' ? 'Cómo está construido (sin costo)' : 'Fuera de tema' }),
      el('td', { text: x.pregunta })));
    return tarjeta(null,
      cabecera('Preguntas fuera de tema', `Hoy: ${num.format(r.hoy)} · se muestran las últimas ${num.format(r.recientes.length)}`),
      r.recientes.length === 0
        ? el('p', { class: 'lip-vacio', text: 'Nadie ha hecho preguntas fuera de tema todavía.' })
        : el('div', { class: 'lip-tabla-envoltura' }, el('table', { class: 'lip-tabla' },
          el('thead', null, el('tr', null, ['Cuándo', 'Quién', 'Motivo', 'Pregunta'].map((t) => el('th', { scope: 'col', text: t })))),
          el('tbody', null, filas))));
  }

  function vistaConstruccion(c) {
    const d = c.datos;
    const NOMBRE_CARGA = { fastgem: 'Ventas (FastGem)', ringcentral: 'Llamadas (RingCentral)', leads_fastgem: 'Leads (FastGem)' };
    const filasCargas = d.cargas ? Object.entries(NOMBRE_CARGA).flatMap(([k, nombre]) => filaDato(nombre, d.cargas[k]
      ? `Hasta el ${fechaCortaIso(d.cargas[k].hasta)} · subida ${new Date(d.cargas[k].subida).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })}`
      : 'Sin cargas en el historial de hub', d.cargas[k] ? null : 'lip-ambar')) : [];
    return [
      cabecera('Cómo está construido', 'Igual para todos los líderes'),
      el('div', { class: 'lip-rejilla-2' },
        tarjeta(null, cabecera('Datos'), el('dl', { class: 'lip-datos' },
          ...filaDato('Origen', d.origen, d.real ? 'lip-verde' : 'lip-ambar'),
          ...(d.error ? filaDato('Aviso', d.error, 'lip-rojo') : []),
          ...filaDato('Asesores', `${num.format(d.asesores)} activos${d.inactivos ? ` · ${num.format(d.inactivos)} inactivos (solo para el historial)` : ''}`),
          ...filaDato('Datos hasta', fechaCortaIso(d.diaReportado)),
          ...filasCargas,
          ...(d.diasSinLlamadas && d.diasSinLlamadas.length ? filaDato('Días sin llamadas cargadas', d.diasSinLlamadas.map(fechaCortaIso).join(', '), 'lip-ambar') : []),
          ...filaDato('Regla de venta', d.reglaVenta))),
        tarjeta(null, cabecera('Gemini'), el('dl', { class: 'lip-datos' },
          ...filaDato('Estado', MODO_GEMINI[c.gemini.modo] || c.gemini.modo, c.gemini.modo === 'n8n' ? 'lip-verde' : 'lip-ambar'),
          ...filaDato('Ruta', c.gemini.ruta),
          ...filaDato('Datos por pregunta', `${num.format(c.gemini.caracteresPorPregunta)} caracteres en una pregunta típica (≈ ${num.format(c.gemini.tokensAproxPorPregunta)} tokens)`),
          ...filaDato('Preguntas hoy', c.gemini.topeGlobal == null
            ? `${num.format(c.gemini.preguntasHoy)} entre todos`
            : `${num.format(c.gemini.preguntasHoy)} de ${num.format(c.gemini.topeGlobal)} entre todos`,
          c.gemini.topeGlobal != null && c.gemini.preguntasHoy >= c.gemini.topeGlobal ? 'lip-rojo' : null),
          el('dt', { text: 'Tope diario global' }),
          el('dd', null, editorLimite({
            valor: c.gemini.topeGlobal, predeterminado: c.gemini.topePredeterminado, personalizado: c.gemini.topePersonalizado,
            ruta: '/admin/tope', campo: 'tope', etiqueta: 'Tope diario global de preguntas', min: 1, vacio: 'Sin tope',
          })),
          ...filaDato('Análisis de alertas', c.analisis.fuente === 'gemini'
            ? `Escrito por Gemini (${c.analisis.grupos}); el último a las ${new Date(c.analisis.generado).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`
            : `Plantillas · ${c.analisis.motivo}`, c.analisis.fuente === 'gemini' ? 'lip-verde' : 'lip-ambar'),
          el('dt'),
          el('dd', null, el('button', {
            class: 'lip-boton lip-boton--sm', type: 'button',
            onclick: async () => { await api('/admin/analisis/regenerar', { method: 'POST' }); cargarAdmin(); },
          }, icono('reiniciar', true), 'Regenerar análisis'))))),
      tarjeta(null, cabecera('Reglas'),
        el('ul', { class: 'lip-reglas' }, c.reglas.map((t) => el('li', { text: t }))),
        el('details', { class: 'lip-detalles' },
          el('summary', { text: 'Ver la instrucción que recibe Gemini' }),
          el('pre', { class: 'lip-instruccion', text: c.instruccion }))),
    ];
  }

  // Apartado abierto del panel de súper admin. Se conserva al actualizar o guardar un cambio;
  // al abrir Lip se vuelve al chat (decisión del usuario, 4 dic: lo primero que ve el admin es el chat).
  let vistaAdmin = 'chat';
  let adminDatos = null;
  // Conversación del súper admin: se arma una vez por apertura de Lip y se reutiliza al cambiar de
  // pestaña o pulsar Actualizar, para no perder las preguntas ya hechas.
  let chatAdmin = null;

  // Tarjetas de resumen del súper admin (encima del Chat): Uso de Lip, Tickets por resolver y Estado de los servicios.
  // (La de Uso de Lip se llamaba "Usuarios promedio", pero su cifra grande es un total; el dato sigue en t.usuariosPromedio.)
  function tarjetasResumenAdmin(t) {
    if (!t) return null;
    const u = t.usuariosPromedio || {};
    const tk = t.ticketsPorResolver || {};
    const srv = t.servicios || {};
    const claseEstado = (s) => (!s ? '' : s.estado === 'ok' ? 'lip-verde' : 'lip-ambar');

    const tarjetaUsuarios = tarjeta({ 'aria-labelledby': 'lip-t-adm-usuarios' },
      cabecera('Uso de Lip', 'Usuarios, preguntas y gasto', 'lip-t-adm-usuarios'),
      el('div', { class: 'lip-indicador-valor', text: plural(u.activos || 0, 'usuario activo', 'usuarios activos') }),
      el('dl', { class: 'lip-datos' },
        ...filaDato('Con chat', num.format(u.conChat || 0)),
        ...filaDato('Preguntas / día', `${num.format(u.preguntasPromedioDia || 0)} prom. (7 d) · ${num.format(u.preguntasHoy || 0)} hoy`),
        ...filaDato('Gasto promedio / mes', usd(u.gastoPromedioMes || 0)),
        ...filaDato('Cupo promedio usado', `${num.format(u.cupoPromedioUsado || 0)} %`)));

    const botonTickets = typeof window.showSection === 'function' && el('button', {
      class: 'lip-boton lip-boton--enlace lip-boton--sm', type: 'button',
      onclick: () => window.showSection('tickets'),
    }, 'Abrir Tickets');
    const tarjetaTickets = tarjeta({ 'aria-labelledby': 'lip-t-adm-tickets' },
      el('div', { class: 'lip-cabecera' },
        el('h2', { class: 'lip-titulo', id: 'lip-t-adm-tickets', text: 'Tickets por resolver' }),
        botonTickets),
      tk.disponible
        ? [
            el('div', {
              class: `lip-indicador-valor${tk.urgentes > 0 ? ' lip-rojo' : tk.total > 0 ? ' lip-ambar' : ' lip-verde'}`,
              text: plural(tk.total || 0, 'ticket abierto', 'tickets abiertos'),
            }),
            el('dl', { class: 'lip-datos' },
              ...filaDato('Pendientes', num.format(tk.pendientes || 0)),
              ...filaDato('En revisión', num.format(tk.enRevision || 0)),
              ...filaDato('Urgentes', num.format(tk.urgentes || 0), tk.urgentes > 0 ? 'lip-rojo' : null),
              ...filaDato('Desde Lip', num.format(tk.deLip || 0))),
          ]
        : el('p', { class: 'lip-vacio', text: 'No se pudo consultar la bandeja de tickets.' }));

    const filaSrv = (nombre, s) => [
      el('dt', { text: nombre }),
      el('dd', null,
        el('strong', { class: claseEstado(s), text: (s && s.etiqueta) || '—' }),
        s && s.detalle && el('div', { class: 'lip-ayuda', text: s.detalle })),
    ];
    const tarjetaServicios = tarjeta({ 'aria-labelledby': 'lip-t-adm-servicios' },
      cabecera('Estado de los servicios', 'En vivo', 'lip-t-adm-servicios'),
      el('dl', { class: 'lip-datos' },
        ...filaSrv('Base de hub', srv.base),
        ...filaSrv('Gemini (n8n)', srv.gemini),
        ...filaSrv('Google / Meta Ads', srv.ads)));

    return el('div', { class: 'lip-rejilla-3' }, tarjetaUsuarios, tarjetaTickets, tarjetaServicios);
  }

  function vistaChatAdmin() {
    if (!chatAdmin) {
      chatAdmin = [
        aviso(),
        bienvenida(),
        el('div', { class: 'lip-chat', id: 'lip-chat', 'aria-live': 'polite', 'aria-label': 'Conversación con Lip' }),
        compositor(),
      ].filter(Boolean);
    }
    const resumen = tarjetasResumenAdmin(adminDatos && adminDatos.tarjetasAdmin);
    return resumen ? [resumen, ...chatAdmin] : chatAdmin;
  }

  // Trae el panel de súper admin y vuelve a pintar lo que esté abierto (Lip o Costo de Gemini).
  async function cargarAdmin() {
    const miPantalla = pantalla;
    const r = await api('/admin/resumen');
    if (miPantalla !== pantalla) return;
    if (!r.ok) { mostrarFallo(r, destino === 'lip' ? 'No se pudo cargar el panel de Lip' : 'No se pudo cargar'); return; }
    adminDatos = r.datos;
    if (destino === 'costos') pintarCostos();
    else pintarAdmin();
  }

  // Panel de súper admin dentro de Lip. Costo de Gemini tiene su propio lugar en el menú de hub.
  function pintarAdmin() {
    const a = adminDatos;
    const p = a.permisos || {};
    const c = a.construccion || {};
    const VISTAS = [
      { clave: 'chat', nombre: 'Chat', hay: Boolean(app && app.puedePreguntar), armar: vistaChatAdmin },
      { clave: 'lideres', nombre: 'Usuarios activos', hay: true, armar: () => vistaLideres(a) },
      { clave: 'rechazos', nombre: 'Fuera de tema', hay: Boolean(c.rechazos), armar: () => vistaRechazos(c.rechazos) },
      { clave: 'construccion', nombre: 'Cómo está construido', hay: Boolean(p.construccion && c.datos), armar: () => vistaConstruccion(c) },
    ].filter((v) => v.hay);
    if (!VISTAS.some((v) => v.clave === vistaAdmin)) vistaAdmin = VISTAS[0].clave;
    const cuerpo = el('div', { class: 'lip', role: 'tabpanel' });
    // El cupo y el botón de enviar se buscan dentro de raiz: se actualizan cuando el chat ya está en pantalla.
    const refrescarChat = () => { if (vistaAdmin === 'chat') { if (app.cupo) actualizarCupo(app.cupo); else actualizarCompositor(); } };
    const mostrar = (v) => {
      vistaAdmin = v.clave;
      cuerpo.replaceChildren(...[v.armar()].flat().filter(Boolean));
      refrescarChat();
    };
    const barra = el('div', { class: 'lip-barra-admin' },
      selector(VISTAS, 'Apartados de Lip', mostrar, VISTAS.findIndex((v) => v.clave === vistaAdmin)),
      el('button', { class: 'lip-boton lip-boton--sm', type: 'button', onclick: cargarAdmin }, icono('reiniciar', true), 'Actualizar'));
    mostrar(VISTAS.find((v) => v.clave === vistaAdmin));
    raiz.replaceChildren(el('div', { class: 'lip' }, barra, cuerpo));
    refrescarChat();
    medirAlto();
  }

  // Alto libre para la pestaña Chat: lo que queda bajo el inicio de Lip, menos el relleno inferior de hub
  // (cambia según el tamaño de pantalla). El CSS lo usa para dejar la barra de preguntas abajo del todo.
  function medirAlto() {
    if (!raiz || raiz.id !== 'lipRaiz' || !raiz.offsetParent) return;
    const pagina = raiz.closest('.page-content');
    const relleno = pagina ? parseFloat(getComputedStyle(pagina).paddingBottom) || 0 : 0;
    raiz.style.setProperty('--lip-resto', `${Math.round(raiz.getBoundingClientRect().top + window.scrollY + relleno)}px`);
  }
  window.addEventListener('resize', () => medirAlto());

  // "Costo de Gemini" dentro de Dashboard General.
  function pintarCostos() {
    const c = adminDatos.construccion && adminDatos.construccion.costos;
    soltarGraficas();
    if (!c) { pantallaMensaje(SIN_ACCESO.costos, 'Pídelo a un administrador en Usuarios y Accesos → Accesos (sección Lip, fila "Costo de Gemini").', false); return; }
    raiz.replaceChildren(vistaCostos(c, adminDatos.conChat || []));
    controlarDetalles(raiz);
    if (window.CSV) {
      if (typeof window.CSV.decorate === 'function') window.CSV.decorate(raiz);
      if (typeof window.CSV.place === 'function') window.CSV.place(() => tablasDescarga(c), () => `Costo de Gemini ${new Date().toISOString().slice(0, 10)}`);
    }
  }

  /* ---------- arranque ---------- */

  function prepararDestino(cual, textoCarga) {
    destino = cual;
    raiz = document.getElementById(RAICES[cual]);
    if (!raiz) return false;
    nuevaPantalla();
    raiz.replaceChildren(el('div', { class: 'lip' }, tarjeta(null, el('p', { class: 'lip-vacio', text: textoCarga }))));
    return true;
  }

  // Abre la sección: lo llama showSection('lip') de hub.
  async function abrir() {
    if (!prepararDestino('lip', 'Cargando Lip…')) return;
    const miPantalla = pantalla;
    const r = await api('/inicio');
    if (miPantalla !== pantalla) return;
    if (!r.ok) { mostrarFallo(r, 'No se pudo cargar Lip'); return; }
    app = r.datos;
    conteoDashboards = Number(app.dashboardsGuardados) || 0;
    if (app.usuario.rol === 'superadmin' && !app.resumen) {
      vistaAdmin = 'chat';
      chatAdmin = null;
      await cargarAdmin();
      return;
    }
    mostrarPanelLider();
  }

  // Lo llama hub al abrir la pestaña "Costo de Gemini" de Dashboard General (y su botón Actualizar).
  async function abrirCostos() {
    if (!prepararDestino('costos', 'Cargando el costo de Gemini…')) return;
    await cargarAdmin();
  }

  function reabrir() {
    if (destino === 'costos') return abrirCostos();
    return abrir();
  }

  // Al cambiar entre modo claro y oscuro, la gráfica de costos toma los colores nuevos.
  const seVeCostos = () => destino === 'costos' && adminDatos && raiz && raiz.isConnected && raiz.offsetParent !== null;
  new MutationObserver(() => { if (seVeCostos()) pintarCostos(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (seVeCostos()) pintarCostos(); });

  // Al iniciar sesión o abrir hub sin "#...", quien tiene acceso a Lip entra directo a Lip.
  // Si la página se abrió con una sección pedida ("#marketing", un enlace…), se respeta.
  // Hub, al arrancar sin "#", abre Dashboard Leads y escribe "#analisis/resumen": eso cuenta como "sin ruta".
  const entroSinRuta = !window.location.hash;
  let tocoElMenu = false;
  let yaSeAbrioAlEntrar = false;
  // Si la persona hace clic en el menú mientras /yo responde, no se le cambia la pantalla.
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#sidebarNavList')) tocoElMenu = true;
  }, true);

  // permHidden es la marca de hub para "oculto por permisos": sin ella, los filtros Todos / Dashboards /
  // Gestión y el buscador del menú vuelven a mostrar la opción aunque no se tenga acceso.
  const mostrarBoton = (id, visible, display = '') => {
    const b = document.getElementById(id);
    if (!b) return;
    b.dataset.permHidden = visible ? '0' : '1';
    b.style.display = visible ? display : 'none';
  };

  // Si el menú tiene un filtro o una búsqueda puestos, se vuelve a aplicar para que lo recién
  // mostrado respete el filtro (por ejemplo, que "Costo de Gemini" no salga en Gestión).
  const reaplicarFiltroMenu = () => {
    if (typeof window.onSidebarSearchInput !== 'function') return;
    const busqueda = document.getElementById('sidebarSearchInput');
    const texto = busqueda ? busqueda.value : '';
    if ((window._activeSidebarSeg || 'all') !== 'all' || texto.trim()) window.onSidebarSearchInput(texto);
  };

  // Muestra en el menú de hub solo lo que cada quien puede usar: "Lip" (quien entre a Lip),
  // y "Costo de Gemini" en Dashboard General (súper admin con esa fila en Sí en Usuarios y Accesos).
  // Al entrar sin ruta, abre Lip en lugar del Dashboard Leads de hub.
  async function revisarAcceso() {
    const boton = document.getElementById('navLip');
    if (!boton || !localStorage.getItem('crm_token')) return;
    const r = await api('/yo');
    const accesos = (r.ok && r.datos.accesos) || {};
    mostrarBoton('navLip', r.ok);
    mostrarBoton('navLipLabel', r.ok, 'flex');
    mostrarBoton('navLipCostos', accesos.costos, 'flex');
    mostrarBoton('mktTabLipCostos', accesos.costos);
    reaplicarFiltroMenu();
    if (typeof window.updateMktNavResponsive === 'function') window.updateMktNavResponsive();
    // Lip va siempre de primero y es lo primero que ve quien tenga acceso al iniciar sesión, sea cual sea su
    // rol: líder, súper admin, asesor, supervisor… (decisión del usuario, 8 dic). En el panel de asesor
    // (dashboard.html) no hay rutas con "#", así que "#lip" al recargar también abre Lip.
    if (!r.ok || !(entroSinRuta || window.location.hash === '#lip') || yaSeAbrioAlEntrar) return;
    yaSeAbrioAlEntrar = true;
    // Pantalla de inicio de cada panel: Dashboard Leads en el de administración, Leads en el de asesor.
    const inicial = document.getElementById('navAnalisis') || document.getElementById('navLeads');
    const sigueEnInicio = !tocoElMenu && (!inicial || inicial.classList.contains('active'));
    if (!sigueEnInicio || typeof window.showSection !== 'function') return;
    // Se reemplaza la dirección (no se agrega otra), para que "atrás" no regrese a Dashboard Leads.
    try { history.replaceState(null, '', '#lip'); } catch (_) { /* hub la pondrá con su propio método */ }
    window.showSection('lip');
  }

  window.Lip = { abrir, abrirCostos, revisarAcceso };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', revisarAcceso);
  else revisarAcceso();
}());
