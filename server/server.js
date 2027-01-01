require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDb } = require('./initDb');

const authRoutes = require('./routes/authRoutes');
const laptopRoutes = require('./routes/laptopRoutes');
const salesRoutes = require('./routes/salesRoutes');
const commissionRoutes = require('./routes/commissionRoutes');
const reportRoutes = require('./routes/reportRoutes');
const publicRoutes = require('./routes/publicRoutes');
const liquidationRoutes = require('./routes/liquidationRoutes');
const advisorRoutes = require('./routes/advisorRoutes');
const blockRoutes = require('./routes/blockRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors());
app.use(express.json());

// Toda la API exige sesión (token JWT), salvo el login y la ruta de salud.
// Va montado en '/api' para que Express compare las rutas igual que en los
// routers de abajo (sin distinguir mayúsculas).
const { authMiddleware, requireRole, ocultarCostos } = require('./middleware/authMiddleware');
const RUTAS_PUBLICAS = new Set(['/auth/login', '/health']);
app.use('/api', (req, res, next) =>
  (RUTAS_PUBLICAS.has(req.path.toLowerCase()) || req.path.toLowerCase().startsWith('/public')) ? next() : authMiddleware(req, res, next)
);

// El vendedor nunca recibe costos ni ganancias del negocio
app.use('/api', ocultarCostos);

// Acciones solo del Administrador (el vendedor solo consulta; sus pantallas
// no usan estas rutas). Las demás rutas de admin ya lo comprueban dentro.
const soloAdmin = requireRole('admin');
app.post('/api/auth/register', soloAdmin);
app.put('/api/auth/users/:id', soloAdmin);
app.post('/api/auth/vendors', soloAdmin);
app.put('/api/auth/vendors/:id', soloAdmin);
app.patch('/api/auth/vendors/:id/toggle-status', soloAdmin);
app.post('/api/laptops', soloAdmin);
app.patch('/api/laptops/bulk-vendor-visibility', soloAdmin);
app.patch('/api/laptops/:id/toggle-public', soloAdmin);
app.patch('/api/laptops/:id/toggle-vendor-visibility', soloAdmin);
app.delete('/api/laptops/:id', soloAdmin);
app.put('/api/sales/:id/status', soloAdmin);
app.patch('/api/sales/:id/status', soloAdmin);
app.delete('/api/sales/:id', soloAdmin);
app.post('/api/commissions/rules', soloAdmin);
app.post('/api/commissions/close-period', soloAdmin);
app.get(['/api/reports/dashboard', '/api/reports/profitability', '/api/reports/monthly',
  '/api/reports/expenses', '/api/reports/audit'], soloAdmin);
app.post('/api/reports/expenses', soloAdmin);

// API Routes
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/laptops', laptopRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/commissions', commissionRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/liquidations', soloAdmin, liquidationRoutes);
app.use('/api/blocks', soloAdmin, blockRoutes);
app.use('/api/advisor', advisorRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    sistema: 'Sistema de Gestión Comercial de Laptops',
    moneda: 'PEN (Soles S/)',
    timestamp: new Date().toISOString()
  });
});

// Servir archivos estáticos subidos (Fotografías de laptops)
const fs = require('fs');
const uploadsPath = path.join(__dirname, 'uploads');
const laptopUploadsPath = path.join(uploadsPath, 'laptops');
if (!fs.existsSync(laptopUploadsPath)) {
  fs.mkdirSync(laptopUploadsPath, { recursive: true });
}
app.use('/uploads', express.static(uploadsPath));

// Servir frontend compilado en producción
const clientDistPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientDistPath));

// Fallback para SPA en cualquier ruta no API
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Endpoint no encontrado' });
  }
  res.sendFile(path.join(clientDistPath, 'index.html'), (err) => {
    if (err) {
      res.status(200).send(`
        <!DOCTYPE html>
        <html>
        <head><title>Sistema Comercial de Laptops</title><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; text-align: center; padding: 50px;">
          <h2>API del Sistema Comercial de Laptops Operativa</h2>
          <p>Base de datos PostgreSQL en Docker conectada.</p>
          <p>Compilando frontend...</p>
        </body>
        </html>
      `);
    }
  });
});

// Inicialización
async function startServer() {
  try {
    await initDb();

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`\n======================================================`);
      console.log(`🚀 SISTEMA COMERCIAL DE LAPTOPS OPERATIVO`);
      console.log(`📡 URL Local:      http://localhost:${PORT}`);
      console.log(`📡 URL Red:        http://0.0.0.0:${PORT}`);
      console.log(`💾 Base de Datos:  PostgreSQL 16 en Docker (Puerto 5432)`);
      console.log(`🇵🇪 Moneda:        Soles Peruanos (S/)`);
      console.log(`======================================================\n`);
    });
  } catch (err) {
    console.error('Error fatal al iniciar servidor:', err);
    process.exit(1);
  }
}

startServer();
