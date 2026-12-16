'use strict';

// Cifras por cuenta y campaña (lip-campanas, decisión del 4 dic): ventas de FASTGEM, leads de
// FASTGEM LEADS y de META LEADS, y llamadas de RING CENTRAL. Desde el 7 dic (noche) también costo, clics,
// impresiones y resultados de GOOGLE ADS y META ADS (tablero Marketing), solo para quien ve campañas.
//
// Las consultas COPIAN las de los tableros de hub, para que las cifras sean las mismas:
// - FASTGEM: /api/etl/fastgem-real (routes/etl.js). Todas las órdenes, también las sin asesor ("OTRO").
// - FASTGEM LEADS: /api/etl/fastgem-leads-real. Convertidos = columna "Converted" con algo.
// - META LEADS: /api/leads-meta/data (routes/leads_meta.js), tabla public.leads. Grupo = el actual del asesor asignado.
// - RING CENTRAL: /api/etl/ring-central-real. Solo contestadas, sin las internas y una por "Session Id".
// La cuenta y la campaña salen del cruce de cuentas de hub (MapFastgem, MapRing de buildMappingCtes()).
// Si hub cambia esas consultas, hay que actualizarlas aquí.
// FASTGEM y FASTGEM LEADS traen además "campana_fg": el valor original del campo Campaign de FastGem
// (decisión del 7 dic): los líderes preguntan con el nombre que ven en FastGem, y lo que el cruce
// deja en "OTRO" se puede desglosar por su campaña real. No cambia ningún total.

const MAPAS = `
  MapFastgem AS (
    SELECT sub.cuenta, sub.campana, LOWER(TRIM(sub.alias)) AS alias_clean,
           COALESCE(v.desde, DATE '1900-01-01') AS desde, COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM (
      SELECT id, cuenta, campana, jsonb_array_elements_text(alias_fastgem) AS alias
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_fastgem IS NOT NULL AND jsonb_array_length(alias_fastgem) > 0
    ) sub
    LEFT JOIN analisis_marketing.etl_alias_vigencia v
      ON v.mapeo_id = sub.id AND v.fuente = 'fastgem' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
  ),
  MapRing AS (
    SELECT sub.cuenta, sub.campana, LOWER(TRIM(sub.alias)) AS alias_clean,
           COALESCE(v.desde, DATE '1900-01-01') AS desde, COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM (
      SELECT id, cuenta, campana, jsonb_array_elements_text(alias_ring_central) AS alias
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_ring_central IS NOT NULL AND jsonb_array_length(alias_ring_central) > 0
    ) sub
    LEFT JOIN analisis_marketing.etl_alias_vigencia v
      ON v.mapeo_id = sub.id AND v.fuente = 'ringcentral' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
  )`;

// Cruces de Google Ads y Meta Ads: copia de MapGoogle y MapMeta de buildMappingCtes() (routes/etl.js).
// MapMeta usa también los alias de Google Ads (prio 2) y la vigencia de fuente 'google', igual que hub.
const MAPAS_ADS = `
  MapGoogle AS (
    SELECT sub.cuenta, sub.campana, LOWER(TRIM(sub.alias)) AS alias_clean,
           COALESCE(v.desde, DATE '1900-01-01') AS desde, COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM (
      SELECT id, cuenta, campana, jsonb_array_elements_text(alias_google_ads) AS alias
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_google_ads IS NOT NULL AND jsonb_array_length(alias_google_ads) > 0
    ) sub
    LEFT JOIN analisis_marketing.etl_alias_vigencia v
      ON v.mapeo_id = sub.id AND v.fuente = 'google' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
  ),
  MapMeta AS (
    SELECT sub.cuenta, sub.campana, LOWER(TRIM(sub.alias)) AS alias_clean, sub.prio,
           COALESCE(v.desde, DATE '1900-01-01') AS desde, COALESCE(v.hasta, DATE '2999-12-31') AS hasta
    FROM (
      SELECT id, cuenta, campana, jsonb_array_elements_text(alias_meta) AS alias, 1 AS prio
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_meta IS NOT NULL AND jsonb_array_length(alias_meta) > 0
      UNION ALL
      SELECT id, cuenta, campana, jsonb_array_elements_text(alias_google_ads) AS alias, 2 AS prio
      FROM analisis_marketing.etl_mapeo_cuentas
      WHERE alias_google_ads IS NOT NULL AND jsonb_array_length(alias_google_ads) > 0
    ) sub
    LEFT JOIN analisis_marketing.etl_alias_vigencia v
      ON v.mapeo_id = sub.id AND v.fuente = 'google' AND LOWER(TRIM(v.alias)) = LOWER(TRIM(sub.alias))
  )`;

// mapasAsesor = MAPAS de datos-reales.js (MapUserFastgem, MapUserRing, MapUserLeadRep).
function consultas(mapasAsesor) {
  const W = `WITH ${MAPAS},${mapasAsesor}`;
  return {
    fastgem: `${W},
    Ordenes AS (
      SELECT DISTINCT ON (f.id)
        f.fecha::date AS fecha,
        COALESCE(m.cuenta, 'OTRO') AS cuenta,
        COALESCE(m.campana, 'OTRO') AS campana,
        COALESCE(NULLIF(TRIM(f.campana_cruda), ''), NULLIF(TRIM(f.campana), ''), NULLIF(TRIM(f.extra_data->>'Campaign'), ''),
                 'Sin campaña') AS campana_fg,
        CASE WHEN uf.usuario_id IS NOT NULL THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), '')) END AS lead,
        COALESCE(NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Clientes', ''), '[^0-9]', '', 'g'), '')::int, 1) AS cli,
        CASE
          WHEN NULLIF(regexp_replace(COALESCE(f.extra_data->>'Cant. Productos', ''), '[^0-9]', '', 'g'), '') IS NOT NULL
            THEN regexp_replace(f.extra_data->>'Cant. Productos', '[^0-9]', '', 'g')::int
          WHEN UPPER(COALESCE(f.extra_data->>'Provider', '')) = 'AT&T WIRELESS'
               AND COALESCE(f.extra_data->>'Package', '') ~ '^[0-9]+'
            THEN COALESCE(NULLIF(regexp_replace(LEFT(f.extra_data->>'Package', 2), '[^0-9]', '', 'g'), '')::int, 1)
          ELSE 1
        END AS prod
      FROM analisis_marketing.fastgem f
      LEFT JOIN MapFastgem m ON m.alias_clean = COALESCE(
        NULLIF(LOWER(TRIM(f.campana_cruda)), ''),
        NULLIF(LOWER(TRIM(f.campana)), ''),
        LOWER(TRIM(COALESCE(f.extra_data->>'Campaign', '')))
      ) AND f.fecha::date BETWEEN m.desde AND m.hasta
      LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(f.extra_data->>'Rep'))
        AND f.fecha::date BETWEEN uf.desde AND uf.hasta
      LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
        AND f.fecha::date BETWEEN lr.desde AND lr.hasta
      WHERE f.fecha BETWEEN $1::date AND $2::date
        AND COALESCE(TRIM(f.extra_data->>'Install Date'), '') <> ''
        AND COALESCE(TRIM(f.extra_data->>'Cuenta'), '') <> 'OTRO'
        AND f.cliente_id ~ '^[0-9]+$'
      ORDER BY f.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
               (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
    )
    SELECT fecha::text AS fecha, cuenta, campana, campana_fg, lead, sum(prod)::int AS a, sum(cli)::int AS b
    FROM Ordenes GROUP BY 1, 2, 3, 4, 5`,

    fastgem_leads: `${W},
    Leads AS (
      SELECT DISTINCT ON (l.id)
        l.created_date::date AS fecha,
        COALESCE(m.cuenta, 'OTRO') AS cuenta,
        COALESCE(m.campana, 'OTRO') AS campana,
        COALESCE(NULLIF(TRIM(l.campaign), ''), 'Sin campaña') AS campana_fg,
        CASE WHEN uf.usuario_id IS NOT NULL THEN COALESCE(lr.lead_rep, NULLIF(TRIM(uf.default_lead_rep), '')) END AS lead,
        CASE WHEN COALESCE(NULLIF(TRIM(l.extra_data->>'Converted'), ''), '') != '' THEN 1 ELSE 0 END AS conv
      FROM analisis_marketing.leads_fastgem l
      LEFT JOIN MapFastgem m ON m.alias_clean = LOWER(TRIM(l.campaign))
        AND l.created_date::date BETWEEN m.desde AND m.hasta
      LEFT JOIN MapUserFastgem uf ON uf.alias_clean = LOWER(TRIM(COALESCE(NULLIF(TRIM(l.rep), ''), l.extra_data->>'Rep')))
        AND l.created_date::date BETWEEN uf.desde AND uf.hasta
      LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = uf.usuario_id
        AND l.created_date::date BETWEEN lr.desde AND lr.hasta
      WHERE l.created_date >= $1::date AND l.created_date < ($2::date + 1)
      ORDER BY l.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
               (uf.hasta - uf.desde) ASC, uf.desde DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
    )
    SELECT fecha::text AS fecha, cuenta, campana, campana_fg, lead, count(*)::int AS a, sum(conv)::int AS b
    FROM Leads GROUP BY 1, 2, 3, 4, 5`,

    meta_leads: `
    SELECT x.fecha, x.cuenta, x.campana, x.lead, count(*)::int AS a, 0 AS b
    FROM (
      SELECT
        TO_CHAR(COALESCE(l.lead_date, (l.fecha_meta || ' ' || COALESCE(l.hora_meta, '00:00:00'))::timestamp, l.created_at)
          AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS fecha,
        COALESCE(NULLIF(TRIM(l.cuenta), ''), 'Sin cuenta') AS cuenta,
        COALESCE(NULLIF(TRIM(l.campaign), ''), 'Sin campaña') AS campana,
        NULLIF(TRIM(u.lead_rep), '') AS lead
      FROM public.leads l
      LEFT JOIN public.usuarios u ON l.assigned_to = u.id
    ) x
    WHERE x.fecha BETWEEN $1 AND $2
    GROUP BY 1, 2, 3, 4`,

    ring_central: `${W},
    Contestadas AS (
      SELECT DISTINCT ON (COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text))
        COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text) AS k,
        rc.fecha, rc.queue_name, rc.campana_cruda, rc.nombre, rc.asesor
      FROM analisis_marketing.ring_central rc
      WHERE rc.fecha BETWEEN $1::date AND $2::date
        AND COALESCE(TRIM(rc.direccion), '') <> 'Internal'
        AND LOWER(COALESCE(NULLIF(TRIM(rc.resultado), ''), 'answered')) = 'answered'
      ORDER BY COALESCE(NULLIF(TRIM(rc.extra_data->>'Session Id'), ''), rc.id::text),
               COALESCE(rc.duracion_seg, 0) DESC, rc.id DESC
    ),
    Llamadas AS (
      SELECT DISTINCT ON (c.k)
        c.fecha::date AS fecha,
        COALESCE(m.cuenta, 'OTRO') AS cuenta,
        COALESCE(m.campana, 'OTRO') AS campana,
        CASE WHEN COALESCE(ur1.usuario_id, ur2.usuario_id) IS NOT NULL
             THEN COALESCE(lr.lead_rep, NULLIF(TRIM(COALESCE(ur1.default_lead_rep, ur2.default_lead_rep)), '')) END AS lead
      FROM Contestadas c
      LEFT JOIN MapRing m ON (m.alias_clean = LOWER(TRIM(c.campana_cruda))
                              OR m.alias_clean = LOWER(TRIM(COALESCE(c.queue_name, c.campana_cruda, ''))))
        AND c.fecha::date BETWEEN m.desde AND m.hasta
      LEFT JOIN MapUserRing ur1 ON ur1.alias_clean = LOWER(TRIM(c.nombre))
        AND c.fecha::date BETWEEN ur1.desde AND ur1.hasta
      LEFT JOIN MapUserRing ur2 ON ur1.usuario_id IS NULL
        AND ur2.alias_clean = LOWER(TRIM(c.asesor))
        AND c.fecha::date BETWEEN ur2.desde AND ur2.hasta
      LEFT JOIN MapUserLeadRep lr ON lr.usuario_id = COALESCE(ur1.usuario_id, ur2.usuario_id)
        AND c.fecha::date BETWEEN lr.desde AND lr.hasta
      ORDER BY c.k, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC,
               (COALESCE(ur1.hasta, ur2.hasta) - COALESCE(ur1.desde, ur2.desde)) ASC,
               COALESCE(ur1.desde, ur2.desde) DESC, (lr.hasta - lr.desde) ASC, lr.desde DESC
    )
    SELECT fecha::text AS fecha, cuenta, campana, lead, count(*)::int AS a, 0 AS b
    FROM Llamadas GROUP BY 1, 2, 3, 4`,

    // Costos (decisión del 7 dic, noche): copia de AdsData y MetaData de /api/etl/analytics (tablero Marketing).
    // Sin asesor: van como "SIN GRUPO". a = costo, b = clics, c = impresiones, d = llamadas (Google) o resultados (Meta).
    google_ads: `WITH ${MAPAS_ADS},
    Ads AS (
      SELECT DISTINCT ON (g.id)
        g.fecha::date AS fecha,
        COALESCE(m.cuenta, 'OTRO') AS cuenta,
        COALESCE(m.campana, 'OTRO') AS campana,
        g.costo, g.clics, g.impresiones,
        COALESCE(NULLIF(regexp_replace(g.extra_data->>'Llamadas telefónicas', '[^0-9]', '', 'g'), '')::int, 0) AS llamadas
      FROM analisis_marketing.google_ads g
      LEFT JOIN MapGoogle m ON m.alias_clean = COALESCE(
        NULLIF(LOWER(TRIM(g.campana)), ''),
        LOWER(TRIM(COALESCE(g.extra_data->>'Campaña', '')))
      ) AND g.fecha BETWEEN m.desde AND m.hasta
      WHERE g.fecha BETWEEN $1::date AND $2::date
      ORDER BY g.id, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC
    )
    SELECT fecha::text AS fecha, cuenta, campana, NULL::text AS lead,
      COALESCE(sum(costo), 0)::float8 AS a, COALESCE(sum(clics), 0)::float8 AS b,
      COALESCE(sum(impresiones), 0)::float8 AS c, COALESCE(sum(llamadas), 0)::float8 AS d
    FROM Ads GROUP BY 1, 2, 3`,

    meta_ads: `WITH ${MAPAS_ADS},
    Ads AS (
      SELECT DISTINCT ON (mt.id)
        mt.fecha::date AS fecha,
        COALESCE(m.cuenta, 'OTRO') AS cuenta,
        COALESCE(m.campana, 'OTRO') AS campana,
        mt.costo, mt.clics, mt.impresiones, mt.resultados
      FROM analisis_marketing.meta_ads mt
      LEFT JOIN MapMeta m ON m.alias_clean = LOWER(TRIM(mt.campaign))
        AND mt.fecha BETWEEN m.desde AND m.hasta
      WHERE mt.fecha BETWEEN $1::date AND $2::date
      ORDER BY mt.id, m.prio ASC, (m.hasta - m.desde) ASC, m.desde DESC, m.cuenta ASC
    )
    SELECT fecha::text AS fecha, cuenta, campana, NULL::text AS lead,
      COALESCE(sum(costo), 0)::float8 AS a, COALESCE(sum(clics), 0)::float8 AS b,
      COALESCE(sum(impresiones), 0)::float8 AS c, COALESCE(sum(resultados), 0)::float8 AS d
    FROM Ads GROUP BY 1, 2, 3`,
  };
}

// Qué significa cada valor de cada fuente (va en el contexto de Gemini).
const FUENTES = {
  fastgem: { nombre: 'FASTGEM', columnas: ['ventas', 'ordenes'] },
  fastgem_leads: { nombre: 'FASTGEM LEADS', columnas: ['leads', 'convertidos'] },
  meta_leads: { nombre: 'META LEADS', columnas: ['leads'] },
  ring_central: { nombre: 'RING CENTRAL', columnas: ['llamadas_contestadas'] },
  // Costos (7 dic, noche): solo para quien ve campañas (súper admin y área Marketing). Costo en dólares, como el tablero Marketing.
  google_ads: { nombre: 'GOOGLE ADS', columnas: ['costo_usd', 'clics', 'impresiones', 'llamadas_desde_anuncios'], costo: true },
  meta_ads: { nombre: 'META ADS', columnas: ['costo_usd', 'clics', 'impresiones', 'resultados'], costo: true },
};

const SIN_GRUPO = 'SIN GRUPO';

// Lee las fuentes. Devuelve { filas: [{ fecha, fuente, cuenta, campana, campanaFg, grupo, a, b, c, d }], faltanCostos }.
// campanaFg: campaña original de FastGem (solo FASTGEM y FASTGEM LEADS; '' en las demás fuentes).
// Si Google Ads o Meta Ads fallan, el resto sigue y faltanCostos lo dice.
// etiquetaGrupo: "NELSON FLOYD (GRUPO 1)" -> "GRUPO 1" (de datos-reales.js).
async function leerCampanas(db, mapasAsesor, desde, hasta, etiquetaGrupo) {
  const sql = consultas(mapasAsesor);
  const fuentes = Object.keys(FUENTES);
  const faltanCostos = [];
  const resultados = await Promise.all(fuentes.map((f) => {
    const q = db.query(sql[f], [desde, hasta]);
    return FUENTES[f].costo ? q.catch((e) => { faltanCostos.push(`${FUENTES[f].nombre}: ${e && e.message}`); return { rows: [] }; }) : q;
  }));
  const filas = [];
  fuentes.forEach((fuente, i) => {
    for (const r of resultados[i].rows) {
      filas.push({
        fecha: r.fecha, fuente, cuenta: r.cuenta, campana: r.campana, campanaFg: r.campana_fg || '',
        grupo: etiquetaGrupo(r.lead) || SIN_GRUPO,
        a: Number(r.a) || 0, b: Number(r.b) || 0, c: Number(r.c) || 0, d: Number(r.d) || 0,
      });
    }
  });
  return { filas, faltanCostos };
}

const { operativoAnterior } = require('./fechas');

// Resumen de Google Ads y Meta Ads para la tarjeta del área Marketing (7 dic).
// Agrega el día de corte frente al día operativo anterior y el acumulado del mes en curso.
function resumenAds(campanas, corte) {
  const disponible = Boolean(campanas && Array.isArray(campanas.filas));
  const filas = disponible ? campanas.filas : [];
  const mes = String(corte || '').slice(0, 7);
  const desdeMes = mes ? `${mes}-01` : '';
  const anterior = corte ? operativoAnterior(corte) : '';
  const red = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const vacio = () => ({ inversion: 0, clics: 0, impresiones: 0, resultados: 0 });
  const sumar = (acc, f) => {
    acc.inversion += Number(f.a) || 0;
    acc.clics += Number(f.b) || 0;
    acc.impresiones += Number(f.c) || 0;
    acc.resultados += Number(f.d) || 0;
  };

  const dia = { total: vacio(), google: vacio(), meta: vacio() };
  const prev = { total: vacio(), google: vacio(), meta: vacio() };
  const delMes = { total: vacio(), google: vacio(), meta: vacio() };

  for (const f of filas) {
    if (f.fuente !== 'google_ads' && f.fuente !== 'meta_ads') continue;
    const plat = f.fuente === 'google_ads' ? 'google' : 'meta';
    if (f.fecha === corte) { sumar(dia.total, f); sumar(dia[plat], f); }
    if (f.fecha === anterior) { sumar(prev.total, f); sumar(prev[plat], f); }
    if (desdeMes && f.fecha >= desdeMes && f.fecha <= corte) {
      sumar(delMes.total, f);
      sumar(delMes[plat], f);
    }
  }
  const pulir = (b) => ({
    inversion: red(b.inversion),
    clics: Math.round(b.clics),
    impresiones: Math.round(b.impresiones),
    resultados: Math.round(b.resultados),
  });
  return {
    disponible,
    dia: corte,
    anterior,
    mes,
    faltanCostos: Array.isArray(campanas?.faltanCostos) ? campanas.faltanCostos : [],
    kpis: {
      inversion: { valor: red(dia.total.inversion), anterior: red(prev.total.inversion), unidad: 'usd' },
      clics: { valor: Math.round(dia.total.clics), anterior: Math.round(prev.total.clics) },
      impresiones: { valor: Math.round(dia.total.impresiones), anterior: Math.round(prev.total.impresiones) },
      resultados: { valor: Math.round(dia.total.resultados), anterior: Math.round(prev.total.resultados) },
    },
    porPlataformaDia: { google: pulir(dia.google), meta: pulir(dia.meta) },
    mesActual: { total: pulir(delMes.total), google: pulir(delMes.google), meta: pulir(delMes.meta) },
  };
}

module.exports = { leerCampanas, resumenAds, consultas, FUENTES, SIN_GRUPO };
