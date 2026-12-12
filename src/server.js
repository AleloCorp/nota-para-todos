import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fstatic from '@fastify/static';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import authRoutes from './routes/auth.js';
import empresaRoutes from './routes/empresas.js';
import notaRoutes from './routes/notas.js';
import pixRoutes from './routes/pix.js';
import concRoutes from './routes/conciliacao.js';
import impRoutes from './routes/impostos.js';

export async function buildApp({ pool, logger = true } = {}) {
  const app = Fastify({ logger, bodyLimit: 5 * 1024 * 1024, trustProxy: true });
  if (!process.env.APP_SECRET || process.env.APP_SECRET.length < 32) throw new Error('Defina APP_SECRET com 32+ caracteres');
  app.decorate('db', pool);
  await app.register(cookie);
  await app.register(jwt, { secret: process.env.APP_SECRET, cookie: { cookieName: 'npt', signed: false } });
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024, files: 200 } });
  await app.register(rateLimit, { global: false });

  app.decorate('auth', async (req, reply) => {
    try { await req.jwtVerify(); } catch { return reply.code(401).send({ erro: 'Faça login.' }); }
  });
  app.decorate('soDono', async (req, reply) => {
    if (req.user?.perfil !== 'dono') return reply.code(403).send({ erro: 'Apenas o dono da conta.' });
  });
  app.setErrorHandler((err, req, reply) => {
    if (err.validation) return reply.code(400).send({ erro: 'Dados inválidos', detalhe: err.message });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ erro: err.message });
    req.log.error(err);
    reply.code(500).send({ erro: 'Erro interno.' });
  });

  await app.register(authRoutes, { prefix: '/api' });
  await app.register(empresaRoutes, { prefix: '/api' });
  await app.register(notaRoutes, { prefix: '/api' });
  await app.register(pixRoutes, { prefix: '/api' });
  await app.register(concRoutes, { prefix: '/api' });
  await app.register(impRoutes, { prefix: '/api' });
  app.get('/api/saude', async () => ({ ok: true }));

  await app.register(fstatic, { root: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public') });
  app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api') ? reply.code(404).send({ erro: 'Rota não encontrada' }) : reply.sendFile('index.html')));
  return app;
}
