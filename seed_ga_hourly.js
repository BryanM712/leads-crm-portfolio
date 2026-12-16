require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const readline = require('readline');
const pool = new Pool({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false });

function parseCSVLine(text) {
    let ret = []; let state = 0; let val = "";
    for (let i = 0; i < text.length; i++) {
        let c = text[i];
        if (state === 0) {
            if (c === '"') { state = 1; } else if (c === ',') { ret.push(val); val = ""; } else { val += c; }
        } else if (state === 1) {
            if (c === '"') { if (i + 1 < text.length && text[i + 1] === '"') { val += '"'; i++; } else { state = 0; } } else { val += c; }
        }
    }
    ret.push(val); return ret;
}

const monthMap = { 'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04', 'May': '05', 'Jun': '06', 'Jul': '07', 'Aug': '08', 'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12' };

async function run() {
    const filename = 'google_ads.csv';
    const tableName = 'analisis_marketing.google_ads';
    console.log(`Starting hourly processing for ${filename}...`);
    
    await pool.query('TRUNCATE analisis_marketing.google_ads');

    const fileStream = fs.createReadStream(filename);
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });
    let headers = []; let isFirst = true; let batch = []; let processed = 0;
    
    for await (const line of rl) {
        if (!line.trim()) continue;
        const columns = parseCSVLine(line);
        if (isFirst) {
            headers = columns.map(c => c.trim().replace(/^"|"$/g, '').replace(/^\uFEFF/, ''));
            isFirst = false; continue;
        }
        const row = {};
        headers.forEach((h, i) => { row[h] = columns[i]; });
        
        let fecha = row['Fecha'] || row['Date'] || row['Day'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split('/');
            if (parts.length === 3) {
                let m = monthMap[parts[0]] || parts[0];
                fecha = `20${parts[2].padStart(2, '0')}-${m.padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
            }
        }
        if (!fecha || fecha === 'Total' || fecha === 'Date' || fecha === 'Fecha' || !fecha.startsWith('20')) continue;
        
        // **NEW: Extract Hourly Data**
        let horaStr = row['Hora del día'] || row['Hora del da'] || row['Hora (Bog)'] || '0';
        let hora = parseInt(horaStr) || 0;

        let campKey = Object.keys(row).find(k => k.toLowerCase().startsWith('campa'));
        let campana = row[campKey] || row['Campaign'] || 'General';
        
        let impr = parseInt((row['Impr.'] || row['Impressions'] || '').replace(/,/g,'')) || 0;
        let clics = parseInt((row['Clics'] || row['Clicks'] || '').replace(/,/g,'')) || 0;
        let costo = parseFloat((row['Costo'] || row['Cost'] || '').replace(/[$,]/g,'')) || 0;
        
        let cuenta = row['Cuenta'] || row['Account'] || row['Customer ID'] || 'Desconocida';
        
        batch.push({ fecha, hora, cuenta, campana, impresiones: impr, clics, costo, conversiones: 0, extra_data: JSON.stringify(row) });

        if (batch.length >= 2000) {
            await insertBatch(tableName, batch);
            processed += batch.length; batch = [];
            console.log(`  Inserted ${processed} records...`);
        }
    }
    if (batch.length > 0) { await insertBatch(tableName, batch); processed += batch.length; console.log(`  Inserted ${processed} records...`); }
    console.log(`Finished ${filename} - Total: ${processed}`);
    pool.end();
}

async function insertBatch(table, batch) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const query = `INSERT INTO analisis_marketing.google_ads (fecha, hora, cuenta, campana, impresiones, clics, costo, conversiones, extra_data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (fecha, hora, campana) DO UPDATE SET impresiones = EXCLUDED.impresiones, clics = EXCLUDED.clics, costo = EXCLUDED.costo, conversiones = EXCLUDED.conversiones, cuenta = EXCLUDED.cuenta, extra_data = EXCLUDED.extra_data`;
        for (const r of batch) await client.query(query, [r.fecha, r.hora, r.cuenta, r.campana, r.impresiones, r.clics, r.costo, r.conversiones, r.extra_data]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error("Batch insert error:", err.message);
    } finally {
        client.release();
    }
}

run();
