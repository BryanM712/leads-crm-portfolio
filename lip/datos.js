'use strict';

// Punto único de entrada a los datos (condición 1 de RESUMEN 8.9): el resto de Lip no sabe de dónde vienen.
// Dentro de hub se leen de su base (conexión de solo lectura, lip/base.js).
// Con LIP_DATOS=prueba se usan los datos de prueba (sintéticos), por ejemplo en un entorno de pruebas sin datos.
const sinteticos = require('./datos-sinteticos');
const reales = require('./datos-reales');

const usaBase = () => process.env.LIP_DATOS !== 'prueba';

async function obtenerDatos(hoy) {
  return usaBase() ? reales.obtenerDatos(hoy) : sinteticos.obtenerDatos(hoy);
}

// Velocidad (2 dic): lee la base apenas arranca el servidor y luego cada 5 minutos, por detrás,
// para que ningún usuario tenga que esperar la lectura (ni el primero en entrar ni después de medianoche).
const CADA_MS = 5 * 60 * 1000;
function precalentar(hoyFn) {
  if (!usaBase()) return;
  const leerYa = () => obtenerDatos(hoyFn()).catch((e) => console.error(`[lip] [base] precarga: ${e.message}`));
  leerYa();
  setInterval(leerYa, CADA_MS).unref();
}

// Grupos que hay en los datos (sugerencias para el súper admin; también puede escribir otro).
function grupos(datos) {
  const enDatos = new Set(datos.asesores.map((a) => a.grupo).filter(Boolean));
  return [...enDatos].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

// Solo los asesores de un grupo (lo que ve cada líder). Sin grupo = todos.
const memo = new WeakMap();
function deGrupo(datos, grupo) {
  if (!grupo) return datos;
  let porGrupo = memo.get(datos);
  if (!porGrupo) { porGrupo = new Map(); memo.set(datos, porGrupo); }
  if (!porGrupo.has(grupo)) {
    const asesores = datos.asesores.filter((a) => a.grupo === grupo);
    const ids = asesores.map((a) => a.id);
    const porFecha = {};
    for (const [f, dia] of Object.entries(datos.porFecha)) {
      porFecha[f] = {};
      for (const id of ids) if (dia[id]) porFecha[f][id] = dia[id];
    }
    porGrupo.set(grupo, { ...datos, grupo, asesores, porFecha });
  }
  return porGrupo.get(grupo);
}

// Solo las filas de una persona (asesor, supervisor u otro rol que no es líder: decisión del usuario, 8 dic).
// usuarioId = su id de hub. Si cambió de grupo, salen sus filas de los dos grupos (todo su historial).
// No lleva campañas ni nada de otros asesores: es lo único que ve en el panel y lo único que viaja a Gemini.
const memoAsesor = new WeakMap();
function deAsesor(datos, usuarioId) {
  const uid = Number(usuarioId);
  let porId = memoAsesor.get(datos);
  if (!porId) { porId = new Map(); memoAsesor.set(datos, porId); }
  if (!porId.has(uid)) {
    const asesores = datos.asesores.filter((a) => a.usuarioId != null && Number(a.usuarioId) === uid);
    const ids = asesores.map((a) => a.id);
    const porFecha = {};
    for (const [f, dia] of Object.entries(datos.porFecha)) {
      porFecha[f] = {};
      for (const id of ids) if (dia[id]) porFecha[f][id] = dia[id];
    }
    porId.set(uid, { ...datos, grupo: null, asesores, porFecha, campanas: undefined });
  }
  return porId.get(uid);
}

module.exports = { obtenerDatos, deGrupo, deAsesor, grupos, usaBase, precalentar };
