import { createApiApp } from '../api-app.js';
import { registerAbemaRoutes } from '../abema-server.js';

const app = createApiApp();
app.disable('x-powered-by');
app.set('trust proxy', 1);

try {
  registerAbemaRoutes(app);
} catch (err) {
  console.error('[Vercel API] Failed to mount kaito-abema routes:', err);
}

export default app;
