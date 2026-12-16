// Interpretacion de la fecha de llegada de un lead.
//
// La misma fecha entra por dos caminos y con dos formatos distintos:
//
//   n8n                          ->  "2026-09-10T13:46:13.000Z"
//   reporte de Meta en Sheets    ->  "2026-09-10T08:46:13-05:00"
//
// Los dos llevan desfase explicito, asi que new Date() los resuelve bien y
// apuntan al mismo instante. El problema es el tercer caso, que aparece cuando
// Google Sheets reformatea la celda y se come el desfase:
//
//   "2026-09-10 08:46:13"  ->  new Date() lo lee como hora LOCAL del proceso, y
//                              el contenedor corre en UTC. Un lead de las 08:46
//                              de Bogota queda guardado como 08:46 UTC: cinco
//                              horas antes de lo que fue.
//
//   "10/09/2026 8:46:13"   ->  peor. new Date() aplica el formato de EE.UU. y lo
//                              lee como MM/DD: el lead se va al 9 de octubre.
//                              Un mes entero de desviacion, sin ningun error.
//
// Aqui cada caso se decide de forma explicita:
//
//   - Si la cadena trae desfase (Z o +/-HH:MM), se respeta. Es el dato bueno.
//   - Si no lo trae, se asume hora de Colombia, que es como Meta exporta los
//     reportes de esta cuenta. Nunca hora del proceso: el contenedor esta en UTC
//     y esa suposicion es la que producia el desplazamiento.
//   - Con barras y ambos numeros <= 12 el formato es genuinamente ambiguo. Se
//     asume DD/MM porque la hoja es colombiana, pero se avisa para que quien
//     importa lo vea antes de confirmar.
//   - Si no se puede leer, devuelve null. Preferimos un lead sin fecha -que las
//     graficas ya excluyen y rotulan como N/A- a un lead con fecha inventada.
//
// El valor devuelto siempre es UTC en ISO, que es lo que espera la base: las
// columnas son "without time zone" y metrics.js las convierte a Bogota al
// consultarlas. Escritor y lector tienen que seguir de acuerdo en esto.

// Colombia es UTC-5 todo el ano: no tiene horario de verano desde 1993.
const MINUTOS_BOGOTA = -300;

// Desfase explicito al final de la cadena: Z, +05:00, -0500.
//
// Exige una hora delante a proposito. Sin ese requisito, el "-10" de una fecha
// pelada como "2026-09-10" se leia como un desfase de diez horas y la fecha
// entraba por la rama equivocada, quedandose en medianoche UTC en vez de
// medianoche de Bogota.
const TIENE_DESFASE = /\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:Z|[+-]\d{2}:?\d{2})\s*$/i;

// "2026-09-10T08:46:13" o "2026-09-10 08:46", con o sin segundos.
const ISO_SIN_DESFASE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/;

// "10/09/2026 8:46:13" o "10-09-2026", con o sin hora.
const CON_SEPARADOR = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;

// Construye el instante UTC a partir de una hora de pared de Bogota.
// La hora de pared va 5 horas por detras de UTC, asi que UTC = pared + 5h.
function desdeHoraBogota(anio, mes, dia, hh = 0, mm = 0, ss = 0) {
  const ms = Date.UTC(anio, mes - 1, dia, hh, mm, ss) - MINUTOS_BOGOTA * 60000;
  const d = new Date(ms);
  // Date.UTC no valida: un 31 de febrero se desborda al 3 de marzo en silencio.
  // Se comprueba que los componentes sobrevivieron al viaje de ida y vuelta.
  const ida = new Date(ms + MINUTOS_BOGOTA * 60000);
  if (ida.getUTCFullYear() !== anio || ida.getUTCMonth() !== mes - 1 || ida.getUTCDate() !== dia) return null;
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Convierte la fecha cruda de un lead a UTC en ISO.
 *
 * @param {*} valor  Lo que venga de la hoja, de n8n o del pegado manual.
 * @returns {{ iso: string|null, formato: string, aviso: string|null }}
 *   iso     - instante en UTC, o null si no se pudo interpretar.
 *   formato - de donde salio la decision, util para diagnosticar.
 *   aviso   - texto para mostrar a quien importa, o null si no hay nada que decir.
 */
function parsearFechaLead(valor) {
  const s = String(valor ?? '').trim();
  if (!s) return { iso: null, formato: 'vacio', aviso: null };

  // 1. Trae desfase explicito. Es el camino bueno: n8n con Z y los reportes de
  //    Meta con -05:00 caen los dos aqui y coinciden en el mismo instante.
  if (TIENE_DESFASE.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return { iso: d.toISOString(), formato: 'desfase-explicito', aviso: null };
    }
  }

  // 2. Formato ISO sin desfase. Se interpreta como hora de Colombia.
  const iso = s.match(ISO_SIN_DESFASE);
  if (iso) {
    const d = desdeHoraBogota(+iso[1], +iso[2], +iso[3], +(iso[4] || 0), +(iso[5] || 0), +(iso[6] || 0));
    if (d) {
      return {
        iso: d.toISOString(),
        formato: 'sin-desfase-asumido-bogota',
        aviso: 'La fecha no trae zona horaria; se interpreta como hora de Colombia.',
      };
    }
  }

  // 3. Con barras o guiones. Hay que decidir si es DD/MM o MM/DD.
  const sep = s.match(CON_SEPARADOR);
  if (sep) {
    const a = +sep[1], b = +sep[2], anio = +sep[3];
    const hora = [+(sep[4] || 0), +(sep[5] || 0), +(sep[6] || 0)];

    // Si el primero pasa de 12 solo puede ser el dia; si el segundo pasa de 12,
    // solo puede serlo el. Cualquiera de los dos casos resuelve la ambiguedad.
    let dia = a, mes = b, ambiguo = false;
    if (a > 12 && b <= 12) { dia = a; mes = b; }
    else if (b > 12 && a <= 12) { dia = b; mes = a; }
    else if (a <= 12 && b <= 12) { ambiguo = true; }
    else return { iso: null, formato: 'ilegible', aviso: `No se pudo leer la fecha "${s}".` };

    const d = desdeHoraBogota(anio, mes, dia, ...hora);
    if (d) {
      return {
        iso: d.toISOString(),
        formato: ambiguo ? 'dd-mm-asumido' : 'dd-mm-deducido',
        aviso: ambiguo
          ? `"${s}" admite dos lecturas: se toma DD/MM (${dia}/${mes}). Si la hoja viene en formato de EE.UU., la fecha quedara cambiada.`
          : null,
      };
    }
  }

  // 4. Ultimo recurso. Si el motor la entiende, se acepta avisando: aqui ya no
  //    se controla que criterio aplico.
  const suelta = new Date(s);
  if (!Number.isNaN(suelta.getTime())) {
    return {
      iso: suelta.toISOString(),
      formato: 'interpretado-por-el-motor',
      aviso: `El formato de "${s}" no se reconocio; se acepto la lectura por defecto y puede estar desplazada.`,
    };
  }

  return { iso: null, formato: 'ilegible', aviso: `No se pudo leer la fecha "${s}".` };
}

module.exports = { parsearFechaLead, MINUTOS_BOGOTA };
