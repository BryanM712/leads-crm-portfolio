'use strict';

// Catálogo cerrado de fuentes, métricas, dimensiones y reglas RBAC para los dashboards
// generados bajo demanda en Lip (Entrega 1).
//
// Principios de seguridad:
// 1. Ningún rol puede consultar un dataset fuera de su perfil (validado siempre en servidor).
// 2. Los listados de clientes solo exponen columnas de lista blanca y se acotan al alcance del rol:
//    - Súper admin (sin vista previa), área Marketing o TL sin grupo -> empresa completa
//    - Team Leader con grupo -> solo su grupo
//    - Otros roles (ej. asesor) -> solo sus propios registros
// 3. Lista negra absoluta de campos críticos de seguridad (contraseñas, OTP, Security Answer,
//    últimos 4 dígitos, tarjetas, SSN, tokens): bloqueados para TODOS los roles sin excepción.
// 4. Ningún dato personal de clientes viaja a Gemini: este catálogo solo describe nombres de
//    datasets, métricas y columnas permitidas para que Gemini emita la especificación JSON.

const MAX_FILAS_CLIENTES_SNAPSHOT = 500;

const PATRONES_COLUMNA_BLOQUEADA = [
  /password/i,
  /passwd/i,
  /hash/i,
  /bypass_otp/i,
  /\botp\b/i,
  /token/i,
  /secret/i,
  /security[\s_-]*answer/i,
  /respuesta[\s_-]*seguridad/i,
  /\bssn\b/i,
  /social[\s_-]*security/i,
  /last[\s_-]*4/i,
  /ultimos[\s_-]*4/i,
  /credit[\s_-]*card/i,
  /tarjeta/i,
  /\bcvv\b/i,
  /\bpin\b/i,
  /dob|date[\s_-]*of[\s_-]*birth|fecha[\s_-]*nacimiento/i,
];

function esColumnaBloqueada(nombre) {
  const s = String(nombre || '').trim();
  if (!s) return true;
  return PATRONES_COLUMNA_BLOQUEADA.some((rx) => rx.test(s));
}

// Definición oficial de cada dataset habilitado en Entrega 1.
const DATASETS = {
  ventas_equipo: {
    id: 'ventas_equipo',
    nombre: 'Ventas y desempeño del equipo',
    requiereMarketing: false,
    esListadoClientes: false,
    metricas: {
      ventas: { etiqueta: 'Ventas', unidad: 'num' },
      ordenes: { etiqueta: 'Clientes / Órdenes', unidad: 'num' },
      llamadas: { etiqueta: 'Llamadas contestadas', unidad: 'num' },
      leads: { etiqueta: 'Leads FastGem', unidad: 'num' },
      metaLeads: { etiqueta: 'Meta Leads', unidad: 'num' },
      conversion: { etiqueta: 'Conversión', unidad: '%' },
    },
    dimensiones: ['asesor', 'grupo', 'fecha'],
  },
  llamadas_equipo: {
    id: 'llamadas_equipo',
    nombre: 'Llamadas del equipo (RingCentral)',
    requiereMarketing: false,
    esListadoClientes: false,
    metricas: {
      llamadas: { etiqueta: 'Llamadas contestadas', unidad: 'num' },
      noContestadas: { etiqueta: 'No contestadas', unidad: 'num' },
      total: { etiqueta: 'Total llamadas', unidad: 'num' },
      ventas: { etiqueta: 'Ventas', unidad: 'num' },
      conversion: { etiqueta: 'Conversión', unidad: '%' },
    },
    dimensiones: ['asesor', 'grupo', 'fecha'],
  },
  leads_equipo: {
    id: 'leads_equipo',
    nombre: 'Leads del equipo (FastGem y Meta Leads)',
    requiereMarketing: false,
    esListadoClientes: false,
    metricas: {
      leads: { etiqueta: 'Leads FastGem', unidad: 'num' },
      metaLeads: { etiqueta: 'Meta Leads', unidad: 'num' },
      ventas: { etiqueta: 'Ventas', unidad: 'num' },
      ordenes: { etiqueta: 'Clientes / Órdenes', unidad: 'num' },
    },
    dimensiones: ['asesor', 'grupo', 'fecha'],
  },
  campanas_rendimiento: {
    id: 'campanas_rendimiento',
    nombre: 'Rendimiento por cuenta y campaña',
    requiereMarketing: true,
    esListadoClientes: false,
    metricas: {
      ventas: { etiqueta: 'Ventas FastGem', unidad: 'num' },
      ordenes: { etiqueta: 'Órdenes FastGem', unidad: 'num' },
      leadsFastgem: { etiqueta: 'Leads FastGem', unidad: 'num' },
      leadsConvertidos: { etiqueta: 'Leads convertidos', unidad: 'num' },
      metaLeads: { etiqueta: 'Meta Leads', unidad: 'num' },
      llamadas: { etiqueta: 'Llamadas RingCentral', unidad: 'num' },
      inversion: { etiqueta: 'Inversión Ads', unidad: 'usd' },
      cpa: { etiqueta: 'Costo por venta (CPA)', unidad: 'usd' },
      cpl: { etiqueta: 'Costo por lead (CPL)', unidad: 'usd' },
    },
    dimensiones: ['cuenta', 'campana', 'campana_fg', 'grupo', 'fecha'],
  },
  ads_costos: {
    id: 'ads_costos',
    nombre: 'Costos y rendimiento Google Ads y Meta Ads',
    requiereMarketing: true,
    esListadoClientes: false,
    metricas: {
      inversion: { etiqueta: 'Inversión', unidad: 'usd' },
      clics: { etiqueta: 'Clics', unidad: 'num' },
      impresiones: { etiqueta: 'Impresiones', unidad: 'num' },
      resultados: { etiqueta: 'Resultados / Llamadas Ads', unidad: 'num' },
      cpc: { etiqueta: 'Costo por clic (CPC)', unidad: 'usd' },
      cpl: { etiqueta: 'Costo por resultado', unidad: 'usd' },
      ventas: { etiqueta: 'Ventas FastGem', unidad: 'num' },
      cpa: { etiqueta: 'Costo por venta (CPA)', unidad: 'usd' },
    },
    dimensiones: ['plataforma', 'cuenta', 'campana', 'fecha'],
  },
  clientes_fastgem: {
    id: 'clientes_fastgem',
    nombre: 'Listado de clientes / órdenes FastGem',
    requiereMarketing: false,
    esListadoClientes: true,
    columnasBase: ['cliente_id', 'cliente', 'telefono', 'fecha', 'estado', 'producto', 'asesor', 'grupo'],
    columnasMarketing: ['cuenta', 'campana'],
    etiquetasColumnas: {
      cliente_id: 'ID Cliente',
      cliente: 'Cliente',
      telefono: 'Teléfono',
      fecha: 'Fecha venta',
      estado: 'Estado',
      producto: 'Producto',
      asesor: 'Asesor',
      grupo: 'Grupo',
      cuenta: 'Cuenta',
      campana: 'Campaña',
    },
  },
  clientes_leads: {
    id: 'clientes_leads',
    nombre: 'Listado de leads FastGem',
    requiereMarketing: false,
    esListadoClientes: true,
    columnasBase: ['nombre', 'telefono', 'estado', 'fecha', 'asesor', 'grupo'],
    columnasMarketing: ['campana'],
    etiquetasColumnas: {
      nombre: 'Cliente',
      telefono: 'Teléfono',
      estado: 'Estado',
      fecha: 'Fecha',
      asesor: 'Asesor',
      grupo: 'Grupo',
      campana: 'Campaña',
    },
  },
  // --- Entrega 2: módulos adicionales activos de hub (Tickets y Brevo) ---
  // Leads CRM, Liquidaciones y Solicitudes a Marketing quedan pospuestos por decisión del usuario (7 dic).
  tickets_hub: {
    id: 'tickets_hub',
    nombre: 'Bandeja de Tickets de hub',
    requiereMarketing: false,
    requiereTickets: true,
    esListadoClientes: false,
    metricas: {
      total: { etiqueta: 'Total tickets', unidad: 'num' },
      pendientes: { etiqueta: 'Pendientes', unidad: 'num' },
      enRevision: { etiqueta: 'En revisión', unidad: 'num' },
      resueltos: { etiqueta: 'Resueltos', unidad: 'num' },
      urgentes: { etiqueta: 'Urgentes', unidad: 'num' },
      desdeLip: { etiqueta: 'Desde Lip', unidad: 'num' },
      desdeReporte: { etiqueta: 'Reportar problema', unidad: 'num' },
    },
    dimensiones: ['estado', 'origen', 'seccion', 'usuario', 'fecha'],
  },
  brevo_email: {
    id: 'brevo_email',
    nombre: 'Email Marketing (Brevo)',
    requiereMarketing: true,
    esListadoClientes: false,
    metricas: {
      campanas: { etiqueta: 'Campañas', unidad: 'num' },
      enviados: { etiqueta: 'Enviados', unidad: 'num' },
      entregados: { etiqueta: 'Entregados', unidad: 'num' },
      aperturasUnicas: { etiqueta: 'Aperturas únicas', unidad: 'num' },
      clicsUnicos: { etiqueta: 'Clics únicos', unidad: 'num' },
      rebotes: { etiqueta: 'Rebotes', unidad: 'num' },
      bajas: { etiqueta: 'Desuscripciones', unidad: 'num' },
      tasaApertura: { etiqueta: 'Tasa de apertura', unidad: '%' },
      tasaClic: { etiqueta: 'Tasa de clic', unidad: '%' },
    },
    dimensiones: ['campana', 'estado', 'fecha'],
  },
};

// Calcula el perfil efectivo de acceso para dashboards según el usuario real de Lip.
function perfilAccesoDashboard(usuario, { vistaPrevia = false, veTickets = false } = {}) {
  const esSuperadminPropio = usuario?.rol === 'superadmin' && !vistaPrevia;
  const veCampanas = esSuperadminPropio || usuario?.marketing === true;
  const veConstruccion = esSuperadminPropio;
  const accesoTickets = esSuperadminPropio || Boolean(veTickets);
  const rolHub = String(usuario?.rolHub || '').trim().toLowerCase();

  // Alcance para listados individuales de clientes (estricto según rol en hub).
  let alcanceClientes = 'propio';
  if (esSuperadminPropio || usuario?.marketing === true || (rolHub === 'team_leader' && !usuario?.grupo)) {
    alcanceClientes = 'todos';
  } else if (rolHub === 'team_leader' && usuario?.grupo) {
    alcanceClientes = 'grupo';
  } else if (rolHub === 'administrador' || rolHub === 'admin') {
    // Administrador fuera de LIP_SUPERADMINS que entró por excepción propia:
    // si tiene grupo, solo su grupo; si no, propio (nunca todos sin ser súper admin/marketing).
    alcanceClientes = usuario?.grupo ? 'grupo' : 'propio';
  }

  const datasetsPermitidos = Object.values(DATASETS)
    .filter((d) => (!d.requiereMarketing || veCampanas) && (!d.requiereTickets || accesoTickets))
    .map((d) => d.id);

  return {
    esSuperadminPropio,
    veCampanas,
    veConstruccion,
    veTickets: accesoTickets,
    alcanceClientes,
    grupo: usuario?.grupo || null,
    usuarioId: usuario?.id || null,
    usuarioNombre: usuario?.nombre || '',
    datasetsPermitidos,
  };
}

// Único acceso a DATASETS por nombre (L14): solo nombres propios del catálogo. Sin esto, los nombres que trae
// cualquier objeto de JavaScript ("constructor", "__proto__", "toString") pasaban como dataset y tumbaban la validación.
function datasetDe(datasetId) {
  return typeof datasetId === 'string' && Object.hasOwn(DATASETS, datasetId) ? DATASETS[datasetId] : null;
}

function columnasPermitidasDe(datasetId, perfil) {
  const ds = datasetDe(datasetId);
  if (!ds || !ds.esListadoClientes) return [];
  const lista = [...ds.columnasBase, ...(perfil.veCampanas ? (ds.columnasMarketing || []) : [])];
  return lista.filter((c) => !esColumnaBloqueada(c));
}

function dimensionesPermitidasDe(datasetId, perfil) {
  const ds = datasetDe(datasetId);
  if (!ds || ds.esListadoClientes) return [];
  return [...(ds.dimensiones || []), ...(perfil.veCampanas ? (ds.dimensionesMarketing || []) : [])];
}

function datasetPermitido(datasetId, perfil) {
  const ds = datasetDe(datasetId);
  if (!ds) return false;
  if (ds.requiereMarketing && !perfil.veCampanas) return false;
  if (ds.requiereTickets && !perfil.veTickets) return false;
  return true;
}

// Descripción compacta que se entrega a Gemini (NUNCA incluye datos reales ni PII).
function catalogoParaPrompt(perfil) {
  const out = {};
  for (const id of perfil.datasetsPermitidos) {
    const ds = DATASETS[id];
    if (ds.esListadoClientes) {
      out[id] = {
        tipo: 'listado_clientes',
        descripcion: ds.nombre,
        alcance: perfil.alcanceClientes,
        columnas: columnasPermitidasDe(id, perfil),
      };
    } else {
      out[id] = {
        tipo: 'agregado',
        descripcion: ds.nombre,
        metricas: Object.keys(ds.metricas),
        dimensiones: dimensionesPermitidasDe(id, perfil),
      };
    }
  }
  return out;
}

module.exports = {
  DATASETS,
  datasetDe,
  MAX_FILAS_CLIENTES_SNAPSHOT,
  esColumnaBloqueada,
  perfilAccesoDashboard,
  columnasPermitidasDe,
  dimensionesPermitidasDe,
  datasetPermitido,
  catalogoParaPrompt,
};
