import { createPool, migrate } from './db.js';
const pool = createPool();
await migrate(pool);
console.log('Migrações aplicadas.');
await pool.end();
