const fs = require('fs');
const { Pool } = require('pg');
require('dotenv').config(); // try to load local if exists

const pool = new Pool({
  connectionString: 'postgres://allitechmarketing:Bogota.0506!@2.25.144.139:5432/marketing-db'
});

async function run() {
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('Allitech2026!', 10);
  const data = fs.readFileSync('usuarios.csv', 'utf8');
  const lines = data.split('\n');
  const headers = lines[0].split(',');
  
  let added = 0;
  
  // TO NAME,REP,LEAD REP,...
  for(let i=1; i<lines.length; i++) {
    const line = lines[i].trim();
    if(!line) continue;
    const parts = line.split(',');
    
    // Simple parsing, assuming no commas in fields for now (or handle it if there is)
    // Actually standard CSV might have quotes. For safety, let's just use regex or simple split since names don't usually have commas
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '"') inQuotes = !inQuotes;
      else if (line[c] === ',' && !inQuotes) { cols.push(cur); cur = ''; }
      else cur += line[c];
    }
    cols.push(cur);
    
    const toName = cols[0];
    const rep = cols[1];
    const leadRep = cols[2];
    
    if (!toName && !rep) continue;
    
    const fgRep = rep; // Fastgem Rep
    const rcRep = toName; // RingCentral Rep
    
    // Extract name without the number/parentheses
    let name = toName.replace(/^[0-9]+\s*/, '').trim(); // remove leading numbers like "3503 "
    if (!name) name = rep.split('(')[0].trim();
    if (!name) name = 'Asesor ' + i;
    
    const email = `${name.replace(/\s+/g, '.').toLowerCase()}@asesor.local`;
    
    try {
      const ex = await pool.query('SELECT id FROM usuarios WHERE email = $1', [email]);
      if (ex.rowCount === 0) {
        const u = await pool.query(`
          INSERT INTO usuarios (nombre, email, password_hash, rol_global, activo, lead_rep, ringcentral_user, fastgem_user)
          VALUES ($1, $2, $3, 'usuario', true, $4, $5, $6)
          RETURNING id
        `, [name, email, hash, leadRep, rcRep, fgRep]);
        
        await pool.query(`
          INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema)
          VALUES ($1, 'gestion_leads', 'asesor')
        `, [u.rows[0].id]);
        added++;
      } else {
        await pool.query(`
          UPDATE usuarios 
          SET lead_rep = COALESCE($2, lead_rep), 
              ringcentral_user = COALESCE($3, ringcentral_user), 
              fastgem_user = COALESCE($4, fastgem_user)
          WHERE id = $1
        `, [ex.rows[0].id, leadRep, rcRep, fgRep]);
      }
      
      // Also insert into usuarios_hub_allitech
      await pool.query(`
        INSERT INTO analisis_marketing.usuarios_hub_allitech (ring_central_rep, fastgem_rep, lead_rep, extra_data)
        VALUES ($1, $2, $3, '{}'::jsonb)
      `, [rcRep, fgRep, leadRep]);
    } catch (e) {
      console.log('Error row', i, e.message);
    }
  }
  
  console.log(`Import completed. Added ${added} new users.`);
  process.exit();
}

run();
