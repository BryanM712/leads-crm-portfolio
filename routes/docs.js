const express = require('express');
const fs = require('fs');
const path = require('path');
const { authMiddleware, teamLeaderOrAdmin } = require('../middleware');

const router = express.Router();
const rootPath = path.join(__dirname, '../');
const docsPath = path.join(__dirname, '../docs');

// Asegurarse de que el directorio docs existe
if (!fs.existsSync(docsPath)) {
  fs.mkdirSync(docsPath);
}

// GET /api/docs
// Devuelve la lista de archivos .md disponibles en raíz y en docs/
router.get('/', authMiddleware, teamLeaderOrAdmin, (req, res) => {
  try {
    const allFiles = [];

    // 1. Archivos en la raíz
    const rootFiles = fs.readdirSync(rootPath)
      .filter(f => f.endsWith('.md'))
      .map(f => {
        const stats = fs.statSync(path.join(rootPath, f));
        return {
          name: f,
          size: stats.size,
          mtime: stats.mtime
        };
      });
    allFiles.push(...rootFiles);

    // 2. Archivos en la carpeta docs/
    if (fs.existsSync(docsPath)) {
      const docFiles = fs.readdirSync(docsPath)
        .filter(f => f.endsWith('.md'))
        .map(f => {
          const stats = fs.statSync(path.join(docsPath, f));
          return {
            name: 'docs/' + f,
            size: stats.size,
            mtime: stats.mtime
          };
        });
      allFiles.push(...docFiles);
    }

    res.json(allFiles);
  } catch (err) {
    console.error('[DOCS ERROR]', err);
    res.status(500).json({ error: 'Error al leer los directorios de documentación' });
  }
});

// GET /api/docs/*
// Devuelve el contenido de un archivo .md específico (raíz o docs/)
router.get('/*', authMiddleware, teamLeaderOrAdmin, (req, res) => {
  try {
    // req.params[0] captura todo lo que haya después de /api/docs/
    const filename = req.params[0]; 
    if (!filename || !filename.endsWith('.md') || filename.includes('..')) {
      return res.status(400).json({ error: 'Archivo no válido o no permitido' });
    }
    
    // Solo permitimos archivos en root o en docs/
    const isDocsFolder = filename.startsWith('docs/');
    const isRoot = !filename.includes('/');
    
    if (!isDocsFolder && !isRoot) {
        return res.status(403).json({ error: 'Directorio no permitido' });
    }

    const filePath = path.join(rootPath, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Archivo no encontrado' });
    }
    
    const content = fs.readFileSync(filePath, 'utf8');
    res.send(content);
  } catch (err) {
    console.error('[DOCS ERROR]', err);
    res.status(500).json({ error: 'Error al leer el archivo de documentación' });
  }
});

module.exports = router;
