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
    const filename = 'ring_central.csv';
    const tableName = 'analisis_marketing.ring_central';
    console.log(`Starting processing for ${filename} into ${tableName}...`);
    if (!fs.existsSync(filename)) return;
    
    await pool.query('TRUNCATE analisis_marketing.ring_central');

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
        
        let fecha = row['Call Start Time'] || row['Fecha'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) {
                if (parts[2].length === 4) {
                    // MM/DD/YYYY
                    fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
                } else if (parts[2].length === 2) {
                    // DD/MMM/YYYY or similar... wait, 2/May/2026 is what is in 'Fecha'
                    if (isNaN(parts[1])) {
                        let m = monthMap[parts[1]] || parts[1];
                        fecha = `${parts[2]}-${m.padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                    }
                }
            }
        }
        if (!fecha) continue;

        let cuenta = row['Queue'] || row['To Name'] || 'Unknown';
        let llamadas = 1;
        let asesor = row['Rep'] || row['From Name'] || 'Unknown';
        
        batch.push({ fecha, cuenta, llamadas_realizadas: llamadas, asesor, extra_data: JSON.stringify(row) });

        if (batch.length >= 2000) {
            await insertBatch(tableName, batch);
            processed += batch.length; batch = [];
            console.log(`  Inserted ${processed} records into ${tableName}`);
        }
    }
    if (batch.length > 0) { await insertBatch(tableName, batch); processed += batch.length; console.log(`  Inserted ${processed} records into ${tableName}`); }
    console.log(`Finished ${filename} - Total: ${processed}`);
    pool.end();
}

async function insertBatch(table, batch) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const query = `INSERT INTO analisis_marketing.ring_central (fecha, cuenta, llamadas_realizadas, asesor, extra_data) VALUES ($1, $2, $3, $4, $5)`;
        for (const r of batch) await client.query(query, [r.fecha, r.cuenta, r.llamadas_realizadas, r.asesor, r.extra_data]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error("Batch insert error:", err.message);
    } finally {
        client.release();
    }
}

run();
