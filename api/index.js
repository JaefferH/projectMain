// Vercel function for every /api request. The application itself lives in server/.
import app from '../server/dist/app.js';

export default app.default ?? app;
