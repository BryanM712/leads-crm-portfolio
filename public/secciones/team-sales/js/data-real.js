/*
 * Datos reales extraídos de Looker Studio ("Dashboard Campañas 1.2") el 11/11/2026.
 * Período: 28 oct 2026 – 10 nov 2026, comparado contra los 14 días anteriores.
 * Cada bloque indica el estado de filtros con el que Looker mostraba esos números.
 * Duraciones en segundos. Porcentajes en puntos (9.7 = 9,7 %).
 */
(function () {
  const t = (s) => { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };

  const DAYS12 = ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-09', '2026-11-10'];
  const DAYS14 = ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10'];

  window.REAL = {
    extractedAt: '11/11/2026 16:10',
    range: { from: '2026-10-28', to: '2026-11-10' },

    cuenta: {
      signature: { leads: [] },
      kpis: {
        answered: { v: 5703, d: -344 },
        ventas: { v: 418, d: -63 },
        conv: { v: 7.3, d: -0.62 },
        aveCall: { v: t('11:27'), d: -16 },
        callsSales: { v: 18, d: 2 },
      },
      daily: {
        dates: DAYS12,
        answered: [576, 610, 434, 135, 367, 713, 552, 589, 518, 102, 594, 513],
        ventas: [51, 39, 44, 13, 12, 51, 44, 30, 32, 4, 43, 55],
        conv: [8.85, 6.39, 10.14, 9.63, 3.27, 7.15, 7.97, 5.09, 6.18, 3.92, 7.24, 10.72],
      },
      // [cuenta, clientes, answered, ventas, %conv, aveCall]
      byCuenta: [
        ['Allitech Mobile', 245, 4191, 342, 8.16, t('11:21')],
        ['ROYI Fibra', 53, 1031, 56, 5.43, t('11:28')],
        ['HERI Mobile', 8, 233, 12, 5.15, t('15:06')],
        ['NEXOTL', 8, 125, 8, 6.4, t('11:44')],
        ['Heri (Meta)', 0, 70, 0, 0, t('03:35')],
        ['Taekno Mobile', 0, 50, 0, 0, t('10:28')],
        ['HNET Mobile', 0, 2, 0, 0, t('31:01')],
        ['Soflo', 0, 1, 0, 0, t('37:19')],
      ],
      totals: { clientes: 314, answered: 5703, ventas: 418 },
    },

    grupo: {
      signature: { leads: ['G1', 'G2', 'G3', 'G4', 'G5'] },
      kpis: {
        aveCall: { v: t('00:11:39'), d: 3 },
        answered: { v: 4446, d: -293 },
        callsSales: { v: 15, d: 1 },
        clientes: { v: 293, d: -35 },
        ventas: { v: 396, d: -23 },
        convCustom: { v: 6.6, d: -0.33 },
        salesAgent: { v: 6.7, d: -0.27 },
      },
      area: {
        dates: DAYS14,
        series: {
          G1: [13, 7, 23, 12, 0, 1, 22, 14, 15, 11, 0, 0, 19, 26],
          G5: [21, 15, 9, 1, 0, 8, 18, 16, 8, 11, 0, 0, 12, 11],
          G3: [14, 14, 11, 0, 0, 3, 9, 12, 4, 9, 4, 0, 8, 15],
        },
      },
      daily: {
        dates: DAYS12,
        answered: [421, 502, 363, 114, 233, 573, 435, 460, 413, 77, 454, 401],
        ventas: [48, 36, 43, 13, 12, 49, 42, 27, 31, 4, 39, 52],
        conv: [11.4, 7.17, 11.85, 11.4, 5.15, 8.55, 9.66, 5.87, 7.51, 5.19, 8.59, 12.97],
        convCustom: [8.08, 5.38, 8.26, 7.89, 4.29, 6.28, 7.13, 5.43, 5.57, 5.19, 6.83, 8.23],
      },
      // por líder: answered, aveCall, callsAgent, clientes, ventas, callsSales, salesAgent, conv, convCustom, addItems
      byLeader: {
        G1: { answered: 1681, aveCall: t('11:14'), callsAgent: 7, callsAgentX: 7, clientes: 123, ventas: 163, callsSales: 13.7, salesAgent: 8.2, salesAgentX: 8.15, conv: 9.7, convCustom: 7.3, addItems: 24.5 },
        G3: { answered: 1103, aveCall: t('13:32'), callsAgent: 5, callsAgentX: 5.28, clientes: 79, ventas: 103, callsSales: 14.0, salesAgent: 5.4, salesAgentX: 5.42, conv: 9.3, convCustom: 7.2, addItems: 23.3 },
        G5: { answered: 1662, aveCall: t('10:48'), callsAgent: 8, callsAgentX: 7.55, clientes: 91, ventas: 130, callsSales: 18.3, salesAgent: 6.5, salesAgentX: 6.5, conv: 7.8, convCustom: 5.5, addItems: 30.0 },
      },
      total: { answered: 4446, aveCall: t('11:39'), callsAgent: 6, clientes: 293, ventas: 396, callsSales: 15.2, salesAgent: 6.7, conv: 8.9, convCustom: 6.6, addItems: 26.0 },
    },

    // Nota: en Looker esta página tenía el filtro Cuenta con 14 de 19 cuentas.
    cali: {
      signature: { reps: [] },
      leaders: {
        G1: { answered: [1681, -194], aveCall: [t('11:14'), 67], callsAgent: [7, -0.81], ventas: [163, 29], callsSales: [14, -3], salesAgent: [8, 1.45], conv: [9.7, 2.55], convCustom: [7.3, 1.45], addItems: [24.5, 6.63] },
        G2: null,
        G3: { answered: [1102, -2], aveCall: [t('13:31'), -46], callsAgent: [5, -0.01], ventas: [103, -38], callsSales: [14, 3], salesAgent: [5, -2], conv: [9.3, -3.43], convCustom: [7.2, -2.34], addItems: [23.3, -2.23] },
        G4: null,
        G5: { answered: [1662, -61], aveCall: [t('10:48'), -37], callsAgent: [8, 0.72], ventas: [130, -14], callsSales: [18, 3], salesAgent: [7, -0.36], conv: [7.8, -0.54], convCustom: [5.5, -1.08], addItems: [30.0, 8.47] },
      },
    },

    asoc: {
      signature: { reps: [] },
      cards: {
        GBS: { answered: [88, -16], aveCall: [t('12:52'), -104], callsAgent: [1, -1.68], ventas: [2, -3], callsSales: [15, 1], salesAgent: [0, -1.27], conv: [2.3, -2.53], convCustom: [2.3, -2.53], addItems: [0, 0] },
        OCR: { answered: [220, 60], aveCall: [t('09:27'), -225], callsAgent: [4, 0.76], ventas: [7, -2], callsSales: [31, 14], salesAgent: [1, -0.4], conv: [3.2, -2.44], convCustom: [3.2, -2.44], addItems: [0, 0] },
        ENLACE: { answered: [760, -92], aveCall: [t('11:20'), -82], callsAgent: [11, 0.71], ventas: [13, -35], callsSales: [63, 36], salesAgent: [2, -5], conv: [1.7, -3.92], convCustom: [1.6, -2.06], addItems: [7.7, -27.72] },
        RES_ASOC: { answered: [1068, -48], aveCall: [t('11:05'), -113], callsAgent: [5, -0.96], ventas: [22, -40], callsSales: [51, 26], salesAgent: [1, -2.84], conv: [2.1, -3.5], convCustom: [2.0, -2.07], addItems: [4.5, -22.87] },
        RES_COL: { answered: [4446, -293], aveCall: [t('11:39'), 3], callsAgent: [6, -0.3], ventas: [396, -23], callsSales: [15, 1], salesAgent: [7, -0.27], conv: [8.9, 0.07], convCustom: [6.6, -0.33], addItems: [26.0, 4.29] },
      },
    },

    personas: {
      signature: { leads: ['G1'], reps: [], weekdays: [] },
      kpis: {
        answered: { v: 1681, d: -211 },
        ventas: { v: 163, d: 29 },
        conv: { v: 9.7, d: 2.61 },
        callsSales: { v: 14, d: -4 },
        aveCall: { v: t('11:14'), d: 69 },
        aveAnswered: { v: 140, d: -17.58 },
        aveRep: { v: 16, d: -0.58 },
        callsAgent: { v: 7, d: -0.88 },
      },
      // [nombre, answered, ventas, clientes, aveCall, color original en Looker]
      reps: [
        ['YESENIA ENRIQUEZ (S1)', 53, 20, 15, t('14:35'), '#ffa800'],
        ['DAVID NARANJO (S1)', 52, 17, 14, t('13:10'), '#00b6cb'],
        ['STEVEN PATINO (S1)', 74, 24, 15, t('15:29'), '#f10096'],
        ['ESTEFANIA GONZALEZ (S1)', 90, 14, 11, t('13:29'), '#f66d00'],
        ['SEBASTIAN PEREA (S1)', 75, 10, 7, t('11:46'), '#ffa800'],
        ['CAROLINA RAMIREZ (S1)', 60, 7, 5, t('10:30'), '#7cb342'],
        ['ADRIANA LOPEZ (S1)', 85, 9, 7, t('11:05'), '#5e35b1'],
        ['YURANY MONTOYA (S1)', 95, 10, 6, t('11:06'), '#03a9f4'],
        ['JORDAN GOMEZ (S1)', 88, 9, 6, t('14:34'), '#ec407a'],
        ['LESLIE CASTILLO (S1)', 64, 6, 5, t('06:32'), '#ff7043'],
        ['SOFIA RENTERIA (S1)', 62, 5, 5, t('14:32'), '#737373'],
        ['LUZ ANDRADE (S1)', 90, 6, 6, t('11:31'), '#f15a60'],
        ['LINA ORTIZ (S1)', 109, 7, 4, t('09:12'), '#7ac36a'],
        ['GERALDIN ECHEVERRY (S1)', 74, 4, 4, t('10:45'), '#5a9bd4'],
        ['RUBI GALLEGO (S1)', 103, 5, 3, t('10:38'), '#faa75a'],
        ['ANGELA HINESTROZA (S1)', 90, 3, 3, t('10:14'), '#9e67ab'],
        ['JOHANA TABARES (S1)', 79, 2, 2, t('09:29'), '#ce7058'],
        ['VALERIA VARON (S1)', 128, 3, 3, t('08:58'), '#d77fb3'],
        ['MARIO GARCIA (S1)', 125, 2, 2, t('10:42'), '#81d4fa'],
        ['JOVANNA HENAO (S1)', 85, 0, 0, t('10:09'), '#9aa0a6'],
      ],
      daily: {
        dates: DAYS12,
        answered: [129, 174, 141, 110, 21, 249, 162, 165, 158, 11, 182, 179],
        ventas: [13, 7, 23, 12, 1, 22, 14, 15, 11, 0, 19, 26],
        conv: [10.08, 4.02, 16.31, 10.91, 4.76, 8.84, 8.64, 9.09, 6.96, 0, 10.44, 14.53],
        convCustom: [7.75, 4.02, 11.35, 7.27, 4.76, 7.23, 6.17, 7.88, 6.33, 0, 8.24, 8.38],
        callsSales: [12.9, 24.86, 8.81, 13.75, 21, 13.83, 16.2, 12.69, 15.8, 0, 12.13, 11.93],
        aveCall: ['12:30', '09:33', '09:38', '11:04', '16:04', '11:34', '11:39', '12:54', '09:19', '10:54', '11:54', '11:22'].map(t),
      },
      daily14: {
        dates: DAYS14,
        callsAgent: [6.8, 9.2, 7.4, 6.9, null, 7.0, 12.5, 8.1, 8.7, 7.9, 11.0, null, 10.1, 9.0],
        answered: [129, 174, 141, 110, null, 21, 249, 162, 165, 158, 11, null, 182, 179],
        reps: [19, 19, 19, 16, null, 3, 20, 20, 19, 20, 1, null, 18, 20],
      },
    },
  };
})();
