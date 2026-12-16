'use strict';

// Fechas como texto ISO (AAAA-MM-DD) para evitar problemas de zona horaria.
const ZONA = 'America/Bogota';

function hoyColombia(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(ahora);
}

const aFecha = (iso) => new Date(`${iso}T12:00:00Z`);

function sumarDias(iso, n) {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 0 = domingo ... 6 = sábado
const diaSemana = (iso) => aFecha(iso).getUTCDay();
const mesDe = (iso) => iso.slice(0, 7);

function mesAnterior(mes) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m - 2, 15)).toISOString().slice(0, 7);
}

function finDeMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0, 12)).toISOString().slice(0, 10);
}

const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 86400000);

const fmt = (opciones) => new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', ...opciones });
const fechaLarga = (iso) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(aFecha(iso));
const fechaCorta = (iso) => fmt({ day: 'numeric', month: 'short' }).format(aFecha(iso)).replace('.', '');
const nombreMes = (mes) => fmt({ month: 'long', year: 'numeric' }).format(aFecha(`${mes}-15`));

// La operación trabaja de lunes a sábado.
const esOperativo = (iso) => diaSemana(iso) !== 0;

function operativoAnterior(iso) {
  let d = sumarDias(iso, -1);
  while (!esOperativo(d)) d = sumarDias(d, -1);
  return d;
}

function contarOperativos(desde, hasta) {
  let n = 0;
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (esOperativo(d)) n++;
  return n;
}

module.exports = {
  hoyColombia, sumarDias, diaSemana, mesDe, mesAnterior, finDeMes, diasEntre,
  fechaLarga, fechaCorta, nombreMes, esOperativo, operativoAnterior, contarOperativos,
};
