/* ===== Reportar problema =====
 *
 * Botón en el panel lateral de las tres vistas. Abre un formulario mínimo
 * —texto y capturas— y lo manda al MISMO webhook del formulario de
 * solicitudes de marketing, con los campos ocultos ya rellenos:
 *
 *   categoría  → Datos            (etiqueta 📊 datos en ClickUp)
 *   asignado   → Bryan Muñoz      (id 198155756)
 *   tipo       → Solicitud Ext.   (custom_item_id 1006)
 *
 * El nombre y el correo salen de la sesión del HUB, así que quien reporta
 * no escribe ni quién es ni cómo contactarle: solo qué pasó.
 *
 * El contexto técnico (rol, versión, sección, navegador y el último error
 * real de la API) viaja oculto al final de la descripción. El usuario ve un
 * mensaje corto en pantalla; lo que sirve para diagnosticar va en la tarea.
 *
 * Además, cada reporte se guarda primero como ticket en la bandeja de hub
 * (Gestión CRM > Tickets, /api/tickets) y su número va en la tarea de ClickUp.
 * Si una de las dos vías falla, el reporte no se pierde: se avisa cuál llegó.
 */
(function () {
  'use strict';

  var WEBHOOK  = 'https://ops.allitechgroup.com/webhook/marketing-form';
  var ASIGNADO = { id: '198155756', nombre: 'Bryan Muñoz' };
  var MAX_BYTES = 10 * 1024 * 1024;   // el flujo de n8n admite 10 MB por envío

  var archivos = [];
  var abierto  = false;
  var ultimoError = null;

  /* --- Se recuerda el último fallo real de la API ------------------------
   * El usuario ve «Error del servidor» y no puede repetirlo; esto guarda el
   * detalle que sí sirve para diagnosticar. */
  if (typeof window.apiCall === 'function' && !window.apiCall.__reportWrapped) {
    var original = window.apiCall;
    var envoltura = function (method, path) {
      var args = arguments;
      return Promise.resolve()
        .then(function () { return original.apply(this, args); })
        .catch(function (err) {
          ultimoError = method + ' ' + path + ' → ' + (err && err.message ? err.message : err);
          throw err;
        });
    };
    envoltura.__reportWrapped = true;
    window.apiCall = envoltura;
  }

  /* --- Botón en el panel lateral --------------------------------------- */
  function montarBoton() {
    var footer = document.querySelector('.sidebar-footer');
    if (!footer || document.getElementById('btnReportar')) return;

    var btn = document.createElement('button');
    btn.className = 'nav-item';
    btn.id = 'btnReportar';
    btn.type = 'button';
    btn.onclick = abrirReporte;
    btn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon-svg">' +
      '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>' +
      '<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>' +
      '<span class="nav-text">Reportar problema</span>';

    var capsule = footer.querySelector('.user-profile-capsule');
    if (capsule && capsule.parentNode === footer) {
      btn.style.marginBottom = '4px';
      footer.insertBefore(btn, capsule);
    } else {
      var salir = footer.querySelector('[onclick*="logout"]');
      if (salir && salir.parentNode) salir.parentNode.insertBefore(btn, salir);
      else footer.appendChild(btn);
    }
  }

  /* --- Modal ------------------------------------------------------------ */
  function montarModal() {
    if (document.getElementById('reporteModal')) return;

    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'reporteModal';
    overlay.style.display = 'none';
    overlay.innerHTML = [
      '<div class="modal" style="max-width:560px;">',
      '  <div class="modal-header">',
      '    <h3 style="display:flex;align-items:center;gap:9px;">',
      '      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
      '        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      '      Reportar un problema</h3>',
      '    <button class="modal-close" type="button" id="reporteCerrar">✕</button>',
      '  </div>',
      '  <div class="modal-body">',
      '    <div style="font-size:13px;color:var(--text-secondary);margin-bottom:14px;">',
      '      Cuenta qué pasó y pega la captura con <strong>Ctrl+V</strong>. Tus datos y los técnicos se envían solos.',
      '    </div>',
      '    <textarea class="form-control" id="reporteTexto" rows="5" style="resize:vertical;"',
      '      placeholder="Ej.: al guardar un lead como Completado me dice error y no se guarda. Pasa desde esta mañana."></textarea>',
      '    <div id="reporteZona" tabindex="0" style="margin-top:12px;border:1.5px dashed var(--border-light);border-radius:var(--radius-sm);padding:16px;text-align:center;cursor:pointer;transition:var(--transition);">',
      '      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted);">',
      '        <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
      '      <div style="font-size:13px;color:var(--text-secondary);margin-top:6px;">Pega una captura, arrástrala o <span style="color:var(--accent);">búscala en tu equipo</span></div>',
      '      <input type="file" id="reporteFiles" accept="image/*" multiple style="display:none;">',
      '    </div>',
      '    <div id="reporteLista" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;"></div>',
      '    <label style="display:flex;align-items:center;gap:8px;margin-top:14px;font-size:13px;color:var(--text-secondary);cursor:pointer;">',
      '      <input type="checkbox" id="reporteUrgente" style="width:15px;height:15px;cursor:pointer;">',
      '      Me impide trabajar ahora mismo',
      '    </label>',
      '  </div>',
      '  <div class="modal-footer">',
      '    <button class="btn btn-ghost" type="button" id="reporteCancelar">Cancelar</button>',
      '    <button class="btn btn-primary" type="button" id="reporteEnviar">Enviar reporte</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(overlay);

    var zona  = overlay.querySelector('#reporteZona');
    var input = overlay.querySelector('#reporteFiles');

    overlay.querySelector('#reporteCerrar').onclick   = cerrarReporte;
    overlay.querySelector('#reporteCancelar').onclick = cerrarReporte;
    overlay.querySelector('#reporteEnviar').onclick   = enviarReporte;
    overlay.onclick = function (e) { if (e.target === overlay) cerrarReporte(); };

    zona.onclick = function () { input.click(); };
    input.onchange = function () { agregar(input.files); input.value = ''; };

    zona.ondragover = function (e) {
      e.preventDefault();
      zona.style.borderColor = 'var(--accent)';
    };
    zona.ondragleave = function () { zona.style.borderColor = 'var(--border-light)'; };
    zona.ondrop = function (e) {
      e.preventDefault();
      zona.style.borderColor = 'var(--border-light)';
      agregar(e.dataTransfer.files);
    };
  }

  /* --- Archivos --------------------------------------------------------- */
  function agregar(lista) {
    if (!lista || !lista.length) return;
    for (var i = 0; i < lista.length; i++) {
      var f = lista[i];
      if (pesoTotal() + f.size > MAX_BYTES) {
        aviso('La captura no cabe: el máximo son 10 MB en total', 'warning');
        break;
      }
      archivos.push(f);
    }
    pintarArchivos();
  }

  function pesoTotal() {
    return archivos.reduce(function (t, f) { return t + f.size; }, 0);
  }

  function pintarArchivos() {
    var cont = document.getElementById('reporteLista');
    if (!cont) return;
    cont.innerHTML = '';

    archivos.forEach(function (f, idx) {
      var chip = document.createElement('div');
      chip.style.cssText = 'display:flex;align-items:center;gap:7px;background:var(--bg-card-hover);' +
        'border:1px solid var(--border);border-radius:var(--radius-sm);padding:5px 9px;font-size:12px;color:var(--text-secondary);';

      if (f.type.indexOf('image/') === 0) {
        var img = document.createElement('img');
        img.src = URL.createObjectURL(f);
        img.style.cssText = 'width:28px;height:28px;object-fit:cover;border-radius:4px;';
        img.onload = function () { URL.revokeObjectURL(img.src); };
        chip.appendChild(img);
      }

      var nombre = document.createElement('span');
      nombre.textContent = f.name.length > 24 ? f.name.slice(0, 21) + '…' : f.name;
      chip.appendChild(nombre);

      var quitar = document.createElement('button');
      quitar.type = 'button';
      quitar.textContent = '✕';
      quitar.title = 'Quitar';
      quitar.style.cssText = 'background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:13px;padding:0 2px;';
      quitar.onclick = function () { archivos.splice(idx, 1); pintarArchivos(); };
      chip.appendChild(quitar);

      cont.appendChild(chip);
    });
  }

  /* --- Pegar desde el portapapeles -------------------------------------- */
  function onPaste(e) {
    if (!abierto) return;
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;

    var pegadas = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && items[i].type.indexOf('image/') === 0) {
        var blob = items[i].getAsFile();
        if (!blob) continue;
        // Una captura pegada llega sin nombre: se le pone uno legible para que
        // en Drive y en ClickUp no aparezcan todas como "image.png".
        var ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        pegadas.push(new File([blob], 'captura-' + (archivos.length + pegadas.length + 1) + '.' + ext, { type: blob.type }));
      }
    }

    if (pegadas.length) {
      e.preventDefault();
      agregar(pegadas);
      aviso(pegadas.length + ' captura(s) añadida(s)', 'success');
    }
  }

  /* --- Abrir y cerrar ---------------------------------------------------- */
  function abrirReporte() {
    montarModal();
    var overlay = document.getElementById('reporteModal');
    overlay.style.display = 'flex';
    abierto = true;
    document.addEventListener('paste', onPaste);
    setTimeout(function () {
      var t = document.getElementById('reporteTexto');
      if (t) t.focus();
    }, 60);
  }

  function cerrarReporte() {
    var overlay = document.getElementById('reporteModal');
    if (overlay) overlay.style.display = 'none';
    abierto = false;
    document.removeEventListener('paste', onPaste);
    archivos = [];
    var t = document.getElementById('reporteTexto');
    var u = document.getElementById('reporteUrgente');
    if (t) t.value = '';
    if (u) u.checked = false;
    pintarArchivos();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && abierto) cerrarReporte();
  });

  /* --- Contexto técnico -------------------------------------------------- */
  function seccionActual() {
    var activo = document.querySelector('.nav-item.active');
    if (activo) return (activo.textContent || '').trim();
    var titulo = document.getElementById('sectionTitle');
    return titulo ? titulo.textContent.trim() : '—';
  }

  function versionHub() {
    var pie = document.querySelector('.sidebar-footer');
    var texto = pie ? pie.textContent || '' : '';
    var m = texto.match(/v\d+\.\d+\.\d+/);
    return m ? m[0] : '—';
  }

  function fecha(d) {
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
           ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  /* --- Envío -------------------------------------------------------------- */
  function enviarReporte() {
    var texto = (document.getElementById('reporteTexto').value || '').trim();
    if (texto.length < 10) {
      aviso('Escribe qué pasó, aunque sea en una línea', 'warning');
      return;
    }

    var user = (typeof getUser === 'function' ? getUser() : null) || {};
    if (!user.email) {
      aviso('Tu sesión caducó. Vuelve a entrar y repórtalo de nuevo', 'error');
      return;
    }

    var urgente  = document.getElementById('reporteUrgente').checked;
    var ahora    = new Date();
    var entrega  = new Date(ahora.getTime() + (urgente ? 4 : 24) * 3600 * 1000);

    var contexto = [
      '',
      '────────────────────────',
      'Contexto técnico (automático)',
      'Usuario: ' + (user.nombre || '—') + ' <' + user.email + '>',
      'Rol: ' + (user.rol || '—') + ' · Grupo: ' + (user.lead_rep || '—'),
      'HUB: ' + versionHub() + ' · Sección: ' + seccionActual(),
      'URL: ' + location.pathname,
      'Navegador: ' + navigator.userAgent,
      'Último error de la API: ' + (ultimoError || 'ninguno registrado en esta sesión')
    ].join('\n');

    var btn = document.getElementById('reporteEnviar');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    var ticketId = null;
    guardarTicket(texto, urgente, user)
      .then(function (id) {
        ticketId = id;
        var datos = new FormData();
        datos.append('nombre',          user.nombre || user.email);
        datos.append('email',           user.email);
        datos.append('area',            'HUB ALLITECH');
        datos.append('categoria',       'Soporte y Fallas (IT)');
        datos.append('etiqueta',        'soporte');
        datos.append('prioridad',       urgente ? 'Alta' : 'Media');
        datos.append('prioridad_id',    urgente ? '2' : '3');
        datos.append('descripcion',     'REPORTE DE FALLA — HUB ALLITECH' + (id ? ' · Ticket #' + id : '') +
                                        '\n\n' + texto + '\n' + contexto);
        datos.append('fecha_entrega',   fecha(entrega));
        datos.append('fecha_recepcion', fecha(ahora));
        datos.append('asignado_id',     ASIGNADO.id);
        datos.append('asignado_nombre', ASIGNADO.nombre);
        datos.append('tipo_solicitud',  'Solicitud Ext.');
        archivos.forEach(function (f, i) { datos.append('archivo_' + i, f, f.name); });

        return fetch(WEBHOOK, { method: 'POST', body: datos })
          .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return true; })
          .catch(function (err) { console.error('[reportar]', err); return false; });
      })
      .then(function (enClickup) {
        if (ticketId) marcarClickup(ticketId, enClickup);
        if (enClickup) {
          aviso('Reporte enviado' + (ticketId ? ' (ticket #' + ticketId + ')' : '') + '. Bryan lo recibe en ClickUp', 'success');
          cerrarReporte();
        } else if (ticketId) {
          aviso('Reporte guardado como ticket #' + ticketId + ', pero no llegó a ClickUp', 'warning');
          cerrarReporte();
        } else {
          aviso('No se pudo enviar. Inténtalo de nuevo o avisa por el grupo', 'error');
        }
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = 'Enviar reporte';
      });
  }

  /* --- Bandeja de tickets de hub ----------------------------------------- */
  function cabecerasHub() {
    return { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (localStorage.getItem('crm_token') || '') };
  }

  // Devuelve el número del ticket, o null si no se pudo guardar (el envío a ClickUp sigue igual).
  function guardarTicket(texto, urgente, user) {
    return fetch('/api/tickets', {
      method: 'POST',
      headers: cabecerasHub(),
      body: JSON.stringify({
        descripcion: texto,
        urgente: urgente,
        seccion: seccionActual(),
        adjuntos: archivos.length,
        contexto: {
          rol: user.rol || '',
          grupo: user.lead_rep || '',
          version: versionHub(),
          url: location.pathname,
          navegador: navigator.userAgent,
          ultimo_error: ultimoError || ''
        }
      })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return (d && d.id) || null; })
      .catch(function (err) { console.error('[reportar] ticket', err); return null; });
  }

  function marcarClickup(id, enviado) {
    fetch('/api/tickets/' + id + '/clickup', {
      method: 'POST', headers: cabecerasHub(), body: JSON.stringify({ enviado: enviado })
    }).catch(function () { /* solo informativo */ });
  }

  function aviso(msg, tipo) {
    if (typeof showToast === 'function') showToast(msg, tipo || 'info');
    else alert(msg);
  }

  /* --- Arranque ----------------------------------------------------------- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montarBoton);
  } else {
    montarBoton();
  }
})();
