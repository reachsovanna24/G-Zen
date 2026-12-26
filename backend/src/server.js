require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { sequelize } = require('./models');
const seedDatabase = require('./seed/seedData');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const repairRoutes = require('./routes/repairRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const bakongRoutes = require('./routes/bakongRoutes');
const supabaseRoutes = require('./routes/supabaseRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const telegramRoutes = require('./routes/telegramRoutes');
const promoRoutes = require('./routes/promoRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const telegramService = require('./services/telegramService');
const { ensureSchema } = require('./config/ensureSchema');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware with 25MB body limit for image uploads
app.use(cors({
  origin: true,
  credentials: true,
}));
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));

// Serve static uploads directory for device product images
const isVercel = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const uploadsDir = isVercel 
  ? '/tmp/uploads' 
  : path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch (e) {}
}
app.use('/uploads', express.static(uploadsDir));

// Vercel serverless route compatibility middleware
app.use((req, res, next) => {
  const vercelPath = req.headers['x-matched-path'] || req.headers['x-forwarded-uri'];
  if (vercelPath && (vercelPath.startsWith('/api') || vercelPath.startsWith('/uploads'))) {
    req.url = vercelPath;
  } else if (!req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
    req.url = '/api' + req.url;
  }
  next();
});

// Lazy serverless database synchronization
let isInitialized = false;
let initPromise = null;

const ensureInit = async () => {
  if (isInitialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      try {
        if (sequelize && typeof sequelize.authenticate === 'function') {
          await sequelize.authenticate();
          await sequelize.sync();
          await ensureSchema();
          await seedDatabase();
          console.log('✅ SQLite Database ready and synchronized.');
        }
      } catch (err) {
        console.warn('⚠️ SQLite init warning (resilient memory fallback active):', err.message);
      } finally {
        isInitialized = true;
      }
    })();
  }
  await initPromise;
};

app.use(async (req, res, next) => {
  try {
    await ensureInit();
  } catch (e) {}
  next();
});

// Request logging in development
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Base API endpoint
app.get('/api', (req, res) => {
  res.status(200).json({
    status: 'online',
    app: 'G-Zen Phone Store API (Phnom Penh)',
    version: '1.0.0',
    time: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/repairs', repairRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/bakong', bakongRoutes);
app.use('/api/supabase', supabaseRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/telegram', telegramRoutes);
app.use('/api/promos', promoRoutes);
app.use('/api/reviews', reviewRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'online',
    app: 'G-Zen Phone Store API (Phnom Penh)',
    time: new Date().toISOString(),
    version: '1.0.0',
  });
});

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found.` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// Start Server and Sync Database
const startServer = async () => {
  try {
    await ensureInit();

    app.listen(PORT, () => {
      console.log(`🚀 G-Zen Phone Store Server running on http://localhost:${PORT}`);
      telegramService.startTelegramPolling().catch(() => {});
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

module.exports = app;
module.exports.startServer = startServer;

if (require.main === module) {
  startServer();
}
