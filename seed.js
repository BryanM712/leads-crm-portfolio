const { query, initDB } = require('./db');
const bcrypt = require('bcryptjs');

async function seed() {
  await initDB();
  console.log('[SEED] Insertando usuarios y leads de prueba...');

  const passAdmin = bcrypt.hashSync('admin123', 10);
  const passLider = bcrypt.hashSync('lider123', 10);
  const passAsesor = bcrypt.hashSync('asesor123', 10);

  const testUsers = [
    { nombre: 'Administrador General', email: 'admin@allitechgroup.com', pass: passAdmin, area: 'IT', rol_global: 'admin', rol_sistema: 'administrador' },
    { nombre: 'Líder de Equipo (Team Leader)', email: 'lider@allitechgroup.com', pass: passLider, area: 'Ventas', rol_global: 'user', rol_sistema: 'team_leader' },
    { nombre: 'Asesor 1 - Carlos Pérez', email: 'asesor1@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor' },
    { nombre: 'Asesor 2 - María Rodríguez', email: 'asesor2@allitechgroup.com', pass: passAsesor, area: 'Ventas', rol_global: 'user', rol_sistema: 'asesor' }
  ];

  for (const u of testUsers) {
    try {
      const uRes = await query(
        'INSERT INTO usuarios (nombre, email, password_hash, area, rol_global) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [u.nombre, u.email, u.pass, u.area, u.rol_global]
      );
      const userId = uRes.rows[0].id;
      await query(
        'INSERT INTO usuario_permisos_sistemas (usuario_id, sistema_slug, rol_sistema) VALUES ($1, $2, $3)',
        [userId, 'gestion_leads', u.rol_sistema]
      );
    } catch (e) {
      // Ignorar duplicados en re-seed
    }
  }

  // Sample leads
  const mockLeads = [
    { name: 'Juan Manuel Torres', phone: '+57 300 123 4567', email: 'juan.torres@gmail.com', city: 'Bogotá', campaign: 'Meta_Campana_Julio_2026', form: 'Interesado en Plan Fibra 300M' },
    { name: 'Carolina Gómez', phone: '+57 311 987 6543', email: 'caro.gomez@hotmail.com', city: 'Medellín', campaign: 'Instagram_Stories_Promo', form: 'Consulta por portabilidad' },
    { name: 'Andrés Felipe Restrepo', phone: '+57 320 555 1234', email: 'andres.f@yahoo.com', city: 'Cali', campaign: 'Facebook_Lead_Gen', form: 'Solicita llamada en la tarde' },
    { name: 'Diana Marcela Silva', phone: '+57 315 444 8899', email: 'diana.silva@outlook.com', city: 'Barranquilla', campaign: 'Meta_Campana_Julio_2026', form: 'Pregunta por promociones de dúo' },
    { name: 'Roberto Carlos Mendoza', phone: '+57 301 777 2211', email: 'roberto.mendoza@gmail.com', city: 'Bucaramanga', campaign: 'Instagram_Stories_Promo', form: 'Negocio de internet dedicado' }
  ];

  for (let idx = 0; idx < mockLeads.length; idx++) {
    const l = mockLeads[idx];
    const rowId = `mock_lead_${idx + 1}_${Date.now()}`;
    await query(
      `INSERT INTO leads (sheets_row_id, full_name, phone, email, city, campaign, form_responses, lead_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP - ($8 || ' minutes')::INTERVAL)`,
      [rowId, l.name, l.phone, l.email, l.city, l.campaign, l.form, (idx + 1) * 15]
    );
  }

  console.log('\n--- CREDENCIALES DE PRUEBA CREADAS ---');
  console.log('Login Unificado: http://localhost:3000/leads');
  console.log('Admin:        admin@allitechgroup.com  / admin123  (Redirige a /leads-admin)');
  console.log('Team Leader:  lider@allitechgroup.com  / lider123  (Redirige a /leads-group)');
  console.log('Asesor 1:     asesor1@allitechgroup.com / asesor123 (Redirige a /leads-user)');
  console.log('Asesor 2:     asesor2@allitechgroup.com / asesor123 (Redirige a /leads-user)');
  console.log('-------------------------------------\n');
}

seed();
