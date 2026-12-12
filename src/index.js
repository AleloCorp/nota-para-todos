import { createPool, migrate } from './db.js';
import { buildApp } from './server.js';

const pool = createPool();
await migrate(pool);
const app = await buildApp({ pool });
await app.listen({ port: +(process.env.PORT || 3000), host: '0.0.0.0' });
