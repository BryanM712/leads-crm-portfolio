// ===== Normalización de teléfonos =====
//
// En EE.UU. el número real son los últimos 10 dígitos. Los leads llegan
// indistintamente como +1 555 000 1234, 15550001234 o 5550001234, así que todo
// —búsqueda, deduplicación y carga— compara sobre el número nacional.
//
// Un '1' inicial siempre es código de país: en el plan de numeración
// norteamericano ningún código de área empieza por 1, así que descartarlo nunca
// puede perder un dígito válido.
function normalizarTelefono(v) {
  let d = String(v || '').replace(/[^0-9]/g, '');
  if (d.length > 1 && d.startsWith('1')) d = d.slice(1);
  if (d.length > 10) d = d.slice(-10);
  return d;
}

module.exports = { normalizarTelefono };
