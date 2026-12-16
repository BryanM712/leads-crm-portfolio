
(function () {
  'use strict';



  const WEBHOOK_URL = 'https://ops.allitechgroup.com/webhook/marketing-form';
  const USERS_WEBHOOK_URL = 'https://ops.allitechgroup.com/webhook/obtener-usuarios';
  const EQUIPO_WEBHOOK_URL = 'https://ops.allitechgroup.com/webhook/obtener-equipo-marketing';
  
  let USUARIOS = {
    'Alberto Escobar':   { email: 'alberto.escobar@allitechgroup.com',  area: 'IT' },
    'Alejandro Cerón':   { email: 'alejandro.ceron@allitechgroup.com',  area: 'Procesamiento' },
    'Andres Martinez':   { email: 'andres.martinez@allitechgroup.com',   area: 'Marketing' },
    'Andres Molina':     { email: 'andres.molina@allitechgroup.com',     area: 'DSI' },
    'Andres Nauffal':    { email: 'anauffal@allitechgroup.com',          area: 'Gerencia' },
    'Beatriz Cuellar':   { email: 'beatriz.cuellar@allitechgroup.com',   area: 'Procesamiento' },
    'Bryan Muñoz':       { email: 'bryan.munoz@allitechgroup.com',       area: 'Marketing' },
    'Camilo Osorio':     { email: 'camilo.osorio@allitechgroup.com',     area: 'Activaciones' },
    'Carlos Acosta':     { email: 'carlos.acosta@allitechgroup.com',     area: 'Gerencia' },
    'Carlos Guerra':     { email: 'carlos.guerra@allitechgroup.com',     area: 'Marketing' },
    'Carolina Bustos':   { email: 'carolina.bustos@allitechgroup.com',   area: 'DSI' },
    'Daniela Giraldo':   { email: 'daniela.giraldo@allitechgroup.com',   area: 'Ventas' },
    'Darío Escobar':     { email: 'dario.escobar@allitechgroup.com',     area: 'Gerencia' },
    'Deybis Lozano':     { email: 'deybis.lozano@allitechgroup.com',     area: 'IT' },
    'Diana Rivera':      { email: 'diana.rivera@allitechgroup.com',      area: 'Selección' },
    'Gabriela Acosta':   { email: 'gabriela.acosta@allitechgroup.com',   area: 'Ventas' },
    'Henry Angulo':      { email: 'henry.angulo@allitechgroup.com',      area: 'Ventas' },
    'Jose Perez':        { email: 'jose.perez@alltegro.com',             area: 'IT' },
    'Juan Burbano':      { email: 'juan.burbano@allitechgroup.com',      area: 'Selección' },
    'Karla Lara':        { email: 'karla.lara@allitechgroup.com',        area: 'TH' },
    'Laura Colmenares':  { email: 'laura.colmenares@allitechgroup.com',  area: 'DSI' },
    'Laura Reyes':       { email: 'laura.reyes@allitechgroup.com',       area: 'TH' },
    'Leonardo Payan':    { email: 'leonardo.payan@allitechgroup.com',    area: 'Q&A' },
    'Mayra Panesso':     { email: 'mayra.panesso@allitechgroup.com',     area: 'TH' },
    'Nelson Floyd':      { email: 'nelson.floyd@allitechgroup.com',      area: 'Ventas' },
    'Ramiro Godoy':      { email: 'ramiro.godoy@allitechgroup.com',      area: 'Ventas' },
    'Samantha Gómez':    { email: 'samantha.gomez@allitechgroup.com',    area: 'Marketing' },
    'Santiago Giraldo':  { email: 'santiago.giraldo@alltegro.com',       area: 'Marketing' },
  };

  const MARKETING_AREAS = ['Marketing'];

  // Quién atiende cada categoría. Se carga desde la base al abrir el
  // formulario; esto es solo el respaldo por si el webhook no responde.
  // Editarlo a mano ya no debería hacer falta: el relevo de una persona se
  // hace en el panel, no publicando el HTML otra vez.
  let CATEGORIA_ASIGNADO = {
    'Campaña Google Ads': { id: '101276690', nombre: 'Daniel Gallego',   etiqueta: 'campaña g. ads' },
    'Campaña Meta':       { id: '101276690', nombre: 'Daniel Gallego',   etiqueta: 'campaña meta' },
    'Contenido Web':      { id: '101276693', nombre: 'Samantha Gómez',   etiqueta: 'contenido web' },
    'Datos':              { id: '198155756', nombre: 'Bryan Muñoz',       etiqueta: 'datos' },
    'Diseño Gráfico':     { id: '101276724', nombre: 'Carlos Guerra',     etiqueta: 'diseño gráfico' },
    'Diseño Web':         { id: '101276724', nombre: 'Carlos Guerra',     etiqueta: 'diseño web' },
    'Fotografía':         { id: '101276693', nombre: 'Samantha Gómez',   etiqueta: 'fotografía' },
    'Impresión':          { id: '101276724', nombre: 'Carlos Guerra',     etiqueta: 'impresión' },
    'Redes Sociales':     { id: '101276693', nombre: 'Samantha Gómez',   etiqueta: 'rrss' },
    'Otro':               { id: '222262485', nombre: 'Andres Martinez',  etiqueta: '' },
  };

  const PRIORIDAD_MAP = { 'Baja': 4, 'Media': 3, 'Alta': 2 };

  /* ─── DOM refs ─────────────────────────────────────────────────────── */
  
  // Quill Editor Init
  let quill;
  if (document.getElementById('mkt-editor-container')) {
    quill = new Quill('#mkt-editor-container', {
      theme: 'snow',
      placeholder: 'Escriba aquí los detalles...',
      modules: {
        toolbar: [
          ['bold', 'italic', 'underline'],
          [{ 'list': 'ordered'}, { 'list': 'bullet' }],
          ['link']
        ]
      }
    });
    quill.on('text-change', function() {
      document.getElementById('mkt-descripcion').value = quill.getText().trim().length === 0 ? '' : quill.root.innerHTML;
    });
  }

  const form        = document.getElementById('mktForm');
  const fileInput   = document.getElementById('mkt-archivo');
  const fileArea    = document.getElementById('mktFileArea');
  const fileSelected= document.getElementById('mktFileSelected');
  const fileName    = document.getElementById('mktFileName');
  const fileRemove  = document.getElementById('mktFileRemove');
  const submitBtn   = document.getElementById('mktSubmit');
  const btnText     = document.getElementById('mktBtnText');
  const spinner     = document.getElementById('mktSpinner');
  const btnIcon     = document.getElementById('mktBtnIcon');
  const toast       = document.getElementById('mktToast');
  const toastTitle  = document.getElementById('mktToastTitle');
  const toastBody   = document.getElementById('mktToastBody');

  /* ─── Set min date = today ─────────────────────────────────────────── */
  document.getElementById('mkt-fecha').min = new Date().toISOString().split('T')[0];

  /* ─── File handling ────────────────────────────────────────────────── */
  let selectedFiles = [];
  const fileListContainer = document.getElementById('mktFileList');

  function renderFileList() {
    fileListContainer.innerHTML = '';
    if (selectedFiles.length === 0) {
      fileListContainer.style.display = 'none';
      return;
    }
    fileListContainer.style.display = 'flex';
    selectedFiles.forEach((f, idx) => {
      const row = document.createElement('div');
      row.className = 'mkt-file-selected';
      row.style.display = 'flex';
      row.innerHTML = `
        <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="#E87B2E" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
        </svg>
        <span>${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB)</span>
        <button type="button" class="mkt-file-remove" title="Quitar archivo" data-index="${idx}">×</button>
      `;
      row.querySelector('.mkt-file-remove').addEventListener('click', () => {
        selectedFiles.splice(idx, 1);
        renderFileList();
      });
      fileListContainer.appendChild(row);
    });
    document.getElementById('err-archivo').style.display = 'none';
  }

  function addFiles(files) {
    const newFiles = Array.from(files);
    const totalSize = [...selectedFiles, ...newFiles].reduce((acc, f) => acc + f.size, 0);
    if (totalSize > 10 * 1024 * 1024) {
      showError('err-archivo', 'El peso total de los archivos supera el límite de 10 MB.');
      return;
    }
    selectedFiles = [...selectedFiles, ...newFiles];
    fileInput.value = ''; // reset input
    renderFileList();
  }

  function clearFiles() {
    selectedFiles = [];
    fileInput.value = '';
    renderFileList();
  }

  fileInput.addEventListener('change', function () {
    if (this.files.length > 0) addFiles(this.files);
  });

  fileArea.addEventListener('dragover', function (e) { e.preventDefault(); fileArea.classList.add('dragover'); });
  fileArea.addEventListener('dragleave', function () { fileArea.classList.remove('dragover'); });
  fileArea.addEventListener('drop', function (e) {
    e.preventDefault();
    fileArea.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  });

  /* ─── Validation helpers ───────────────────────────────────────────── */
  function showError(id, msg) {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.style.display = 'block';
  }

  function clearErrors() {
    document.querySelectorAll('.mkt-error-msg').forEach(e => e.style.display = 'none');
    document.querySelectorAll('.mkt-input, .mkt-select, .mkt-textarea').forEach(e => e.classList.remove('error'));
  }

  function markError(fieldId, errId, msg) {
    document.getElementById(fieldId).classList.add('error');
    showError(errId, msg);
  }

  function validate() {
    clearErrors();
    let ok = true;

    if (!document.getElementById('mkt-categoria').value) {
      markError('mkt-categoria', 'err-categoria', 'Por favor selecciona una categoría.'); ok = false;
    }
    if (!document.getElementById('mkt-prioridad').value) {
      markError('mkt-prioridad', 'err-prioridad', 'Por favor selecciona la prioridad.'); ok = false;
    }
    if (!document.getElementById('mkt-descripcion').value.trim()) {
      markError('mkt-descripcion', 'err-descripcion', 'Por favor describe tu solicitud.'); ok = false;
    }
    if (!document.getElementById('mkt-fecha').value) {
      markError('mkt-fecha', 'err-fecha', 'Por favor selecciona una fecha de entrega.'); ok = false;
    }

    return ok;
  }

  /* ─── Load dynamic users ───────────────────────────────────────────── */
  async function loadUsuarios() {
    return; // Desactivado en versión portafolio (sin llamadas externas)
    try {
      const res = await fetch(USERS_WEBHOOK_URL);
      if (res.ok) {
        const data = await res.json();
        // Se asume que el webhook responde: [{nombre: '...', email: '...', area: '...'}, ...]
        if (Array.isArray(data) && data.length > 0) {
          USUARIOS = {}; // Reset fallbacks
          data.forEach(u => { USUARIOS[u.nombre] = { email: u.email, area: u.area }; });
        }
      }
    } catch (e) {
      console.warn('No se pudo cargar la lista dinámica de usuarios, usando respaldo.');
    }
  }
  // Reglas de asignación al día. Si el webhook falla se usa el respaldo de
  // arriba: es preferible enrutar con datos de ayer que no dejar pedir nada.
  async function loadEquipo() {
    return; // Desactivado en versión portafolio (sin llamadas externas)
    try {
      const res = await fetch(EQUIPO_WEBHOOK_URL);
      if (!res.ok) return;
      const filas = await res.json();
      if (!Array.isArray(filas) || !filas.length) return;

      const mapa = {};
      filas.forEach(f => {
        if (!f.categoria || !f.clickup_id) return;
        mapa[f.categoria] = {
          id: String(f.clickup_id),
          nombre: f.responsable || '',
          etiqueta: f.etiqueta || ''
        };
      });
      if (Object.keys(mapa).length) CATEGORIA_ASIGNADO = mapa;
    } catch (e) {
      console.warn('No se pudo cargar el equipo de marketing, usando respaldo.');
    }
  }

  // Call on load
  loadUsuarios();
  loadEquipo();

  /* » Toast helper » */
  function showToast(type, title, body) {
    toast.className = 'mkt-toast ' + type;
    toastTitle.textContent = title;
    toastBody.textContent = body;
    toast.style.display = 'flex';
    toast.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* » Loading state » */
  function setLoading(on) {
    submitBtn.disabled = on;
    btnText.textContent = on ? 'Enviando...' : 'Enviar solicitud';
    spinner.style.display = on ? 'block' : 'none';
    btnIcon.style.display = on ? 'none' : 'block';
  }

  /* » Form submit » */
  form.addEventListener('submit', async function (e) {
    e.preventDefault();

    if (!validate()) return;

    const localUser = JSON.parse(localStorage.getItem('crm_user')) || {};
    const nombre    = localUser.nombre || 'Desconocido';
    const categoria = document.getElementById('mkt-categoria').value;
    const prioridad = document.getElementById('mkt-prioridad').value;
    const descripcion = document.getElementById('mkt-descripcion').value.trim();
    const fecha     = document.getElementById('mkt-fecha').value;
    const hora      = document.getElementById('mkt-hora').value || '09:00';

    const usuario = USUARIOS[nombre] || { email: localUser.email, area: '' };
    const asignado = CATEGORIA_ASIGNADO[categoria] || CATEGORIA_ASIGNADO['Otro'];
    const tipoSolicitud = MARKETING_AREAS.includes(usuario.area) ? 'Solicitud Int.' : 'Solicitud Ext.';

    const payload = new FormData();
    payload.append('nombre',          nombre);
    payload.append('email',           usuario.email || '');
    payload.append('area',            usuario.area || '');
    payload.append('categoria',       categoria);
    payload.append('etiqueta',        asignado.etiqueta);
    payload.append('prioridad',       prioridad);
    payload.append('prioridad_id',    String(PRIORIDAD_MAP[prioridad] || 3));
    payload.append('descripcion',     descripcion);
    payload.append('fecha_entrega',   fecha + ' ' + hora + ':00');
    payload.append('asignado_id',     String(asignado.id));
    payload.append('asignado_nombre', asignado.nombre);
    payload.append('tipo_solicitud',  tipoSolicitud);
    
    // Format current date as YYYY-MM-DD HH:MM:SS (Local Time)
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const localNow = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    payload.append('fecha_recepcion', localNow);

    selectedFiles.forEach((file, index) => {
      payload.append(`archivo_${index}`, file, file.name);
    });

    setLoading(true);
    toast.style.display = 'none';

    try {
      const res = await fetch(WEBHOOK_URL, { method: 'POST', body: payload });

      if (res.ok) {
        showToast('success',
          '✅ Solicitud enviada',
          'Recibirás un correo de confirmación cuando tu solicitud sea completada.'
        );
        form.reset();
        if(quill) quill.root.innerHTML = "";
        clearFiles();
        clearErrors();
      } else {
        throw new Error('HTTP ' + res.status);
      }
    } catch (err) {
      showToast('error',
        '⚠️ Error al enviar',
        'No se pudo conectar con el servidor. Intenta de nuevo o contacta a marketing directamente.'
      );
      console.error('[mkt-form]', err);
    } finally {
      setLoading(false);
    }
  });

  /* ─── Clear error on change ─────────────────────────────────────────── */
  document.querySelectorAll('.mkt-input, .mkt-select, .mkt-textarea').forEach(el => {
    el.addEventListener('change', function () { this.classList.remove('error'); });
    el.addEventListener('input',  function () { this.classList.remove('error'); });
  });

})();
