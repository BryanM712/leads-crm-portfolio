require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const readline = require('readline');

// We use basic manual CSV parsing for speed, or we can use a library if installed. 
// Since we don't know what's installed, we'll try to require 'csv-parser'. If not, fallback.
const pool = new Pool({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false });

// A simple CSV parser since we can't guarantee csv-parser is installed in production dependencies
function parseCSVLine(text) {
    let ret = [];
    let state = 0;
    let val = "";
    for (let i = 0; i < text.length; i++) {
        let c = text[i];
        if (state === 0) {
            if (c === '"') { state = 1; }
            else if (c === ',') { ret.push(val); val = ""; }
            else { val += c; }
        } else if (state === 1) {
            if (c === '"') {
                if (i + 1 < text.length && text[i + 1] === '"') { val += '"'; i++; }
                else { state = 0; }
            } else { val += c; }
        }
    }
    ret.push(val);
    return ret;
}

async function processFile(filename, tableName, processor) {
    console.log(`Starting processing for ${filename} into ${tableName}...`);
    if (!fs.existsSync(filename)) {
        console.log(`File ${filename} not found, skipping.`);
        return;
    }
    
    const fileStream = fs.createReadStream(filename);
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

    let headers = [];
    let isFirst = true;
    let batch = [];
    let processed = 0;
    
    for await (const line of rl) {
        if (!line.trim()) continue;
        const columns = parseCSVLine(line);
        if (isFirst) {
            headers = columns.map(c => c.trim().replace(/^"|"$/g, ''));
            isFirst = false;
            continue;
        }
        
        const row = {};
        headers.forEach((h, i) => { row[h] = columns[i]; });
        
        const record = processor(row);
        if (record) batch.push(record);

        if (batch.length >= 2000) {
            await insertBatch(tableName, batch);
            processed += batch.length;
            batch = [];
            console.log(`  Inserted ${processed} records into ${tableName}`);
        }
    }
    
    if (batch.length > 0) {
        await insertBatch(tableName, batch);
        processed += batch.length;
        console.log(`  Inserted ${processed} records into ${tableName}`);
    }
    
    console.log(`Finished ${filename} - Total: ${processed}`);
}

async function insertBatch(table, batch) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        if (table === 'analisis_marketing.google_ads') {
            const query = `
                INSERT INTO analisis_marketing.google_ads (fecha, cuenta, campana, impresiones, clics, costo, conversiones, extra_data)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                ON CONFLICT (fecha, campana) DO UPDATE SET 
                    impresiones = EXCLUDED.impresiones, clics = EXCLUDED.clics, costo = EXCLUDED.costo, 
                    conversiones = EXCLUDED.conversiones, cuenta = EXCLUDED.cuenta, extra_data = EXCLUDED.extra_data
            `;
            for (const r of batch) {
                await client.query(query, [r.fecha, r.cuenta, r.campana, r.impresiones, r.clics, r.costo, r.conversiones, r.extra_data]);
            }
        } 
        else if (table === 'analisis_marketing.fastgem') {
            const query = `
                INSERT INTO analisis_marketing.fastgem (cliente_id, fecha, cuenta, campana, estado, revenue, extra_data)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (cliente_id) DO UPDATE SET 
                    estado = EXCLUDED.estado, revenue = EXCLUDED.revenue, fecha = EXCLUDED.fecha, 
                    cuenta = EXCLUDED.cuenta, campana = EXCLUDED.campana, extra_data = EXCLUDED.extra_data
            `;
            for (const r of batch) {
                await client.query(query, [r.cliente_id, r.fecha, r.cuenta, r.campana, r.estado, r.revenue, r.extra_data]);
            }
        }
        else if (table === 'analisis_marketing.ring_central') {
            const query = `
                INSERT INTO analisis_marketing.ring_central (fecha, cuenta, llamadas_realizadas, asesor, extra_data)
                VALUES ($1, $2, $3, $4, $5)
            `;
            for (const r of batch) {
                await client.query(query, [r.fecha, r.cuenta, r.llamadas_realizadas, r.asesor, r.extra_data]);
            }
        }
        else if (table === 'analisis_marketing.leads_fastgem' || table === 'analisis_marketing.leads') {
            // First we insert into the old table name, then we can rename if needed.
            // Let's just use whatever name exists
            const query = `
                INSERT INTO analisis_marketing.leads_fastgem (first_name, last_name, email, status, campaign, rep, created_date, extra_data)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            `;
            for (const r of batch) {
                // If the table was NOT renamed yet, we fallback
                try {
                    await client.query(query, [r.first_name, r.last_name, r.email, r.status, r.campaign, r.rep, r.created_date, r.extra_data]);
                } catch(e) {
                    if (e.message.includes('relation "analisis_marketing.leads_fastgem" does not exist')) {
                        const fallback = `
                            INSERT INTO analisis_marketing.leads (first_name, last_name, email, status, campaign, rep, created_date, extra_data)
                            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        `;
                        await client.query(fallback, [r.first_name, r.last_name, r.email, r.status, r.campaign, r.rep, r.created_date, r.extra_data]);
                    } else throw e;
                }
            }
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error("Batch insert error:", err.message);
    } finally {
        client.release();
    }
}

// Ensure the rename happened just in case
async function run() {
    try { await pool.query('ALTER TABLE analisis_marketing.leads RENAME TO leads_fastgem;'); } catch(e){}
    
    // 1. Google Ads
    await processFile('google_ads.csv', 'analisis_marketing.google_ads', (row) => {
        let fecha = row['Date'] || row['Day'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        }
        if (!fecha || fecha === 'Total') return null;
        
        let impresiones = parseInt((row['Impressions'] || '').replace(/,/g,'')) || 0;
        let clics = parseInt((row['Clicks'] || '').replace(/,/g,'')) || 0;
        let costo = parseFloat((row['Cost'] || '').replace(/[$,]/g,'')) || 0;
        let conversiones = parseFloat((row['Conversions'] || row['All conv.'] || '').replace(/,/g,'')) || 0;
        
        return {
            fecha,
            cuenta: row['Account'] || row['Customer ID'] || 'Desconocida',
            campana: row['Campaign'] || 'General',
            impresiones,
            clics,
            costo,
            conversiones,
            extra_data: JSON.stringify(row)
        };
    });
    
    // 2. Fastgem
    await processFile('fastgem.csv', 'analisis_marketing.fastgem', (row) => {
        let cliente_id = row['ID'] || row['Lead ID'];
        if (!cliente_id) return null;
        
        let fecha = row['Date'] || row['Sale Date'] || row['Created'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        } else {
            fecha = new Date().toISOString().split('T')[0]; // fallback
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
    
    // 3. Fastgem Leads (leads_fastgem)
    await processFile('leads_fastgem.csv', 'analisis_marketing.leads_fastgem', (row) => {
        let fecha = row['Date'] || row['Created'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        } else {
            fecha = new Date().toISOString().split('T')[0]; // fallback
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
    
    // 4. RingCentral
    // Clean before insert
    if (fs.existsSync('ring_central.csv')) {
        await pool.query('TRUNCATE analisis_marketing.ring_central'); // Since we are doing a full initial load
    }
    
    await processFile('ring_central.csv', 'analisis_marketing.ring_central', (row) => {
        let fecha = row['Date'] || null;
        if (fecha && fecha.includes('/')) {
            let parts = fecha.split(' ')[0].split('/');
            if (parts.length === 3) fecha = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
        }
        if (!fecha) return null;
        
        return {
            fecha,
            cuenta: row['From'] || row['To'] || 'Unknown',
            llamadas_realizadas: 1,
            asesor: row['Agent Name'] || row['Name'] || row['Action By'] || 'Unknown',
            extra_data: JSON.stringify(row)
        };
    });
    
    console.log("All Seed Operations Finished!");
    pool.end();
}

run();
