'use strict';

// Pruebas unitarias y de seguridad RBAC del generador declarativo de dashboards de Lip.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  perfilAccesoDashboard, catalogoParaPrompt, esColumnaBloqueada, columnasPermitidasDe, MAX_FILAS_CLIENTES_SNAPSHOT,
} = require('../dashboard-catalogo');
const { esPeticionDashboard, validarEspecificacion, resolverPeriodo } = require('../dashboard-spec');
const { ejecutarDashboard } = require('../dashboard-ejecutor');
const { construirPromptDashboard } = require('../gemini');
const { obtenerDatos } = require('../datos-sinteticos');

const ADMIN = { id: 1, nombre: 'Admin Uno', rol: 'superadmin', rolHub: 'administrador', grupo: null, marketing: false, cargo: 'Admin', area: 'Administración' };
const MARKETING = { id: 6, nombre: 'Santiago Giraldo', rol: 'lider', rolHub: 'team_leader', grupo: null, marketing: true, cargo: 'Aprendiz Marketing', area: 'Marketing' };
const LIDER = { id: 3, nombre: 'Nelson Floyd', rol: 'lider', rolHub: 'team_leader', grupo: 'GRUPO 1', marketing: false, cargo: 'Líder Grupo 1', area: 'Grupo 1' };
const ASESOR = { id: 4, nombre: 'Asesor Uno', rol: 'lider', rolHub: 'asesor', grupo: 'GRUPO 1', marketing: false, cargo: 'Asesor', area: 'Grupo 1' };
const HOY = '2026-12-07';

test('esPeticionDashboard: detecta pedidos explícitos y no interfiere con preguntas normales', () => {
  assert.equal(esPeticionDashboard('Hazme un dashboard de ventas de diciembre'), true);
  assert.equal(esPeticionDashboard('Ármame un tablero con llamadas por grupo'), true);
  assert.equal(esPeticionDashboard('Muéstrame en gráfica de barras el top de asesores'), true);
  assert.equal(esPeticionDashboard('¿Quién vendió más en los últimos 7 días?'), false);
  assert.equal(esPeticionDashboard('Compara este mes con el anterior'), false);
  assert.equal(esPeticionDashboard('Hola Lip'), false);
});

test('RBAC catálogo: líder y asesor nunca ven datasets de marketing; súper admin y Marketing sí', () => {
  const pAdmin = perfilAccesoDashboard(ADMIN);
  const pMkt = perfilAccesoDashboard(MARKETING);
  const pLider = perfilAccesoDashboard(LIDER);
  const pAsesor = perfilAccesoDashboard(ASESOR);
  const pAdminPreview = perfilAccesoDashboard(LIDER, { vistaPrevia: true });

  assert.equal(pAdmin.veCampanas, true);
  assert.equal(pAdmin.alcanceClientes, 'todos');
  assert.equal(pMkt.veCampanas, true);
  assert.equal(pMkt.alcanceClientes, 'todos');
  assert.equal(pLider.veCampanas, false);
  assert.equal(pLider.alcanceClientes, 'grupo');
  assert.equal(pAsesor.veCampanas, false);
  assert.equal(pAsesor.alcanceClientes, 'propio');
  assert.equal(pAdminPreview.veCampanas, false);
  assert.equal(pAdminPreview.alcanceClientes, 'grupo');

  assert.ok(pAdmin.datasetsPermitidos.includes('ads_costos'));
  assert.ok(pMkt.datasetsPermitidos.includes('campanas_rendimiento'));
  assert.ok(!pLider.datasetsPermitidos.includes('ads_costos'));
  assert.ok(!pLider.datasetsPermitidos.includes('campanas_rendimiento'));
  assert.ok(!pAsesor.datasetsPermitidos.includes('ads_costos'));
});

test('lista negra PII: bloquea contraseñas, OTP, Security Answer y últimos 4 para todos los roles', () => {
  for (const col of ['password_hash', 'bypass_otp', 'Security Answer', 'ultimos_4', 'last4', 'ssn', 'token', 'credit_card']) {
    assert.equal(esColumnaBloqueada(col), true, `${col} debe estar bloqueada`);
  }
  const pAdmin = perfilAccesoDashboard(ADMIN);
  const v = validarEspecificacion({
    titulo: 'Intento sensible',
    bloques: [{ tipo: 'table', titulo: 'Clientes', dataset: 'clientes_fastgem', columnas: ['cliente', 'Security Answer'] }],
  }, pAdmin);
  assert.equal(v.ok, false);
  assert.equal(v.bloqueadoPorRol, true);

  // Líder tampoco puede pedir columnas de marketing en listado de clientes
  const pLider = perfilAccesoDashboard(LIDER);
  const vLider = validarEspecificacion({
    titulo: 'Clientes con campaña',
    bloques: [{ tipo: 'table', titulo: 'Clientes', dataset: 'clientes_fastgem', columnas: ['cliente', 'campana'] }],
  }, pLider);
  assert.equal(vLider.ok, false);
  assert.equal(vLider.bloqueadoPorRol, true);
  assert.ok(!columnasPermitidasDe('clientes_fastgem', pLider).includes('campana'));
  assert.ok(columnasPermitidasDe('clientes_fastgem', pAdmin).includes('campana'));
});

test('validador: rechaza datasets y filtros de marketing para Team Leader y limita bloques/filas', () => {
  const pLider = perfilAccesoDashboard(LIDER);
  const rAds = validarEspecificacion({
    titulo: 'Costos',
    bloques: [{ tipo: 'kpi_row', titulo: 'Ads', dataset: 'ads_costos', metricas: ['inversion'] }],
  }, pLider);
  assert.equal(rAds.ok, false);
  assert.equal(rAds.bloqueadoPorRol, true);

  const rFiltro = validarEspecificacion({
    titulo: 'Ventas',
    filtros: { campana: 'ROYI' },
    bloques: [{ tipo: 'kpi_row', titulo: 'Ventas', dataset: 'ventas_equipo', metricas: ['ventas'] }],
  }, pLider);
  assert.equal(rFiltro.ok, false);
  assert.equal(rFiltro.bloqueadoPorRol, true);

  // Límite de filas congeladas en listado de clientes se acota a MAX_FILAS_CLIENTES_SNAPSHOT
  const pAdmin = perfilAccesoDashboard(ADMIN);
  const rLim = validarEspecificacion({
    titulo: 'Clientes',
    bloques: [{ tipo: 'table', titulo: 'Clientes', dataset: 'clientes_fastgem', columnas: ['cliente', 'telefono'], limite: 50000 }],
  }, pAdmin);
  assert.equal(rLim.ok, true);
  assert.equal(rLim.spec.bloques[0].limite, MAX_FILAS_CLIENTES_SNAPSHOT);
});

test('privacidad ante Gemini: construirPromptDashboard jamás incluye datos personales de clientes', () => {
  const pLider = perfilAccesoDashboard(LIDER);
  const cat = catalogoParaPrompt(pLider);
  const { system, prompt } = construirPromptDashboard({
    usuario: LIDER,
    hoy: HOY,
    corte: '2026-12-05',
    catalogo: cat,
    gruposDisponibles: ['GRUPO 1', 'GRUPO 3', 'GRUPO 5'],
    pregunta: 'Hazme un dashboard con listado de clientes de esta semana',
    permitirAclarar: true,
    campanas: false,
    tecnico: false,
  });
  assert.ok(!/3055550101|Carlos Mendoza|password_hash|Security Answer/i.test(system + prompt));
  assert.ok(!/ads_costos|campanas_rendimiento/.test(prompt), 'el líder no recibe datasets de marketing en el catálogo');
});

test('ejecutor: calcula cifras reales desde hub y acota listados de clientes por rol', async () => {
  const todos = obtenerDatos(HOY);
  const pAdmin = perfilAccesoDashboard(ADMIN);
  const pLider = perfilAccesoDashboard(LIDER);
  const pAsesor = perfilAccesoDashboard(ASESOR);

  // Dashboard agregado de ventas + Ads para Súper Admin
  const vAdmin = validarEspecificacion({
    titulo: 'Resumen ejecutivo',
    periodo: { tipo: 'relativo', valor: '7d' },
    bloques: [
      { tipo: 'kpi_row', titulo: 'KPIs', dataset: 'ventas_equipo', metricas: ['ventas', 'llamadas', 'conversion'] },
      { tipo: 'chart', titulo: 'Por grupo', dataset: 'ventas_equipo', chartType: 'bar', dimension: 'grupo', metricas: ['ventas'] },
      { tipo: 'table', titulo: 'Costos Ads', dataset: 'ads_costos', dimension: 'plataforma', metricas: ['inversion', 'clics', 'resultados'] },
    ],
  }, pAdmin);
  assert.equal(vAdmin.ok, true);
  const dAdmin = await ejecutarDashboard(vAdmin.spec, pAdmin, { todos, hoy: HOY });
  assert.equal(dAdmin.bloques.length, 3);
  assert.ok(dAdmin.bloques[0].items[0].valor > 0);
  assert.ok(dAdmin.bloques[1].categorias.length >= 2);
  assert.ok(dAdmin.bloques[2].filas.length >= 1);

  // Listado de clientes: líder de GRUPO 1 solo ve clientes de GRUPO 1; asesor solo los suyos
  const specCli = {
    titulo: 'Clientes',
    periodo: { tipo: 'relativo', valor: '7d' },
    bloques: [{ tipo: 'table', titulo: 'Clientes', dataset: 'clientes_fastgem', columnas: ['cliente', 'telefono', 'asesor', 'grupo'], limite: 50 }],
  };
  const dLider = await ejecutarDashboard(validarEspecificacion(specCli, pLider).spec, pLider, { todos, hoy: HOY });
  const idxGrupo = dLider.bloques[0].columnas.findIndex((c) => c.clave === 'grupo');
  assert.ok(dLider.bloques[0].filas.length > 0);
  for (const fila of dLider.bloques[0].filas) assert.equal(fila[idxGrupo], 'GRUPO 1');

  const dAsesor = await ejecutarDashboard(validarEspecificacion(specCli, pAsesor).spec, pAsesor, { todos, hoy: HOY });
  assert.ok(dAsesor.bloques[0].filas.length > 0);
  assert.ok(dAsesor.bloques[0].filas.length <= dLider.bloques[0].filas.length);
});

test('resolverPeriodo: maneja rangos invertidos y periodos relativos correctamente', () => {
  const r = resolverPeriodo({ tipo: 'rango', desde: '2026-12-05', hasta: '2026-12-01' }, HOY, '2026-12-05');
  assert.equal(r.desde, '2026-12-01');
  assert.equal(r.hasta, '2026-12-05');

  const rMes = resolverPeriodo({ tipo: 'relativo', valor: 'mes_anterior' }, HOY, '2026-12-05');
  assert.equal(rMes.desde, '2026-11-01');
  assert.equal(rMes.hasta, '2026-11-30');
});
