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

async function processFile(filename, tableName, processor) {
    console.log(`Starting processing for ${filename} into ${tableName}...`);
    if (!fs.existsSync(filename)) return;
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
        
        const record = processor(row);
        if (record) batch.push(record);

        if (batch.length >= 2000) {
            await insertBatch(tableName, batch);
            processed += batch.length; batch = [];
            console.log(`  Inserted ${processed} records into ${tableName}`);
        }
    }
    if (batch.length > 0) { await insertBatch(tableName, batch); processed += batch.length; console.log(`  Inserted ${processed} records into ${tableName}`); }
    console.log(`Finished ${filename} - Total: ${processed}`);
}

async function insertBatch(table, batch) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        if (table === 'analisis_marketing.google_ads') {
            const query = `INSERT INTO analisis_marketing.google_ads (fecha, cuenta, campana, impresiones, clics, costo, conversiones, extra_data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (fecha, campana) DO UPDATE SET impresiones = EXCLUDED.impresiones, clics = EXCLUDED.clics, costo = EXCLUDED.costo, conversiones = EXCLUDED.conversiones, cuenta = EXCLUDED.cuenta, extra_data = EXCLUDED.extra_data`;
            for (const r of batch) await client.query(query, [r.fecha, r.cuenta, r.campana, r.impresiones, r.clics, r.costo, r.conversiones, r.extra_data]);
        } 
        else if (table === 'analisis_marketing.fastgem') {
            const query = `INSERT INTO analisis_marketing.fastgem (cliente_id, fecha, cuenta, campana, estado, revenue, extra_data) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (cliente_id) DO UPDATE SET estado = EXCLUDED.estado, revenue = EXCLUDED.revenue, fecha = EXCLUDED.fecha, cuenta = EXCLUDED.cuenta, campana = EXCLUDED.campana, extra_data = EXCLUDED.extra_data`;
            for (const r of batch) await client.query(query, [r.cliente_id, r.fecha, r.cuenta, r.campana, r.estado, r.revenue, r.extra_data]);
        }
        else if (table === 'analisis_marketing.ring_central') {
            const query = `INSERT INTO analisis_marketing.ring_central (fecha, cuenta, llamadas_realizadas, asesor, extra_data) VALUES ($1, $2, $3, $4, $5)`;
            for (const r of batch) await client.query(query, [r.fecha, r.cuenta, r.llamadas_realizadas, r.asesor, r.extra_data]);
        }
        else if (table === 'analisis_marketing.leads_fastgem') {
            const query = `INSERT INTO analisis_marketing.leads_fastgem (first_name, last_name, email, status, campaign, rep, created_date, extra_data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;
            for (const r of batch) await client.query(query, [r.first_name, r.last_name, r.email, r.status, r.campaign, r.rep, r.created_date, r.extra_data]);
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error("Batch insert error in table", table, ":", err.message);
    } finally {
        client.release();
    }
}

const monthMap = { 'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04', 'May': '05', 'Jun': '06', 'Jul': '07', 'Aug': '08', 'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12' };

async function run() {
    
    // Google Ads
    await processFile('google_ads.csv', 'analisis_marketing.google_ads', (row) => {
        let fecha = row['Fecha'] || row['Date'] || row['Day'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split('/');
            if (parts.length === 3) {
                let m = monthMap[parts[0]] || parts[0];
                fecha = `20${parts[2].padStart(2, '0')}-${m.padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
            }
        }
        if (!fecha || fecha === 'Total' || fecha === 'Date' || fecha === 'Fecha' || !fecha.startsWith('20')) return null;
        
        let campKey = Object.keys(row).find(k => k.toLowerCase().startsWith('campa'));
        let campana = row[campKey] || row['Campaign'] || 'General';
        
        let impr = parseInt((row['Impr.'] || row['Impressions'] || '').replace(/,/g,'')) || 0;
        let clics = parseInt((row['Clics'] || row['Clicks'] || '').replace(/,/g,'')) || 0;
        let costo = parseFloat((row['Costo'] || row['Cost'] || '').replace(/[$,]/g,'')) || 0;
        
        return { fecha, cuenta: row['Cuenta'] || row['Account'] || row['Customer ID'] || 'Desconocida', campana, impresiones: impr, clics, costo, conversiones: 0, extra_data: JSON.stringify(row) };
    });
    
    // Fastgem (Sales)
    await processFile('fastgem.csv', 'analisis_marketing.fastgem', (row) => {
        let cliente_id = row['ID'] || row['Lead ID'];
        if (!cliente_id) return null;
        
        let fecha = row['Date'] || row['Sale Date'] || row['Created'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        } else {
            fecha = new Date().toISOString().split('T')[0];
        }
        
        return {
            cliente_id: cliente_id.toString(),
            fecha,
            cuenta: row['Rep'] || row['Agent'] || 'Unknown',
            campana: row['Campaign'] || row['Source'] || 'Direct',
            estado: row['Status'] || 'Unknown',
            revenue: parseFloat((row['Revenue'] || row['Amount'] || '').replace(/[$,]/g,'')) || 0,
            extra_data: JSON.stringify(row)
        };
    });
    
    // Fastgem Leads
    await processFile('leads_fastgem.csv', 'analisis_marketing.leads_fastgem', (row) => {
        let fecha = row['Date'] || row['Created'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        } else {
            fecha = new Date().toISOString().split('T')[0];
        }
        
        return {
            first_name: row['First Name'] || row['Name'] || '',
            last_name: row['Last Name'] || '',
            email: row['Email'] || '',
            status: row['Status'] || '',
            campaign: row['Campaign'] || row['Source'] || '',
            rep: row['Rep'] || row['Agent'] || '',
            created_date: fecha,
            extra_data: JSON.stringify(row)
        };
    });
    
    // RingCentral
    if (fs.existsSync('ring_central.csv')) {
        await pool.query('TRUNCATE analisis_marketing.ring_central');
    }
    
    await processFile('ring_central.csv', 'analisis_marketing.ring_central', (row) => {
        let fecha = row['Date'] || row['Start Time'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        }
        if (!fecha) return null;
        
        return {
            fecha,
            cuenta: row['From'] || row['To'] || 'Unknown',
            llamadas_realizadas: 1,
            asesor: row['Action By'] || row['Agent Name'] || row['Name'] || 'Unknown',
            extra_data: JSON.stringify(row)
        };
    });
    
    console.log("All Seed Operations Finished!");
    pool.end();
}

run();
