import bcrypt from 'bcryptjs';
import { httpErr, audit } from '../scope.js';

const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 12 };
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '');

export default async function (app) {
  const db = app.db;
  const sign = (u) => app.jwt.sign({ id: Number(u.id), org: Number(u.org_id), perfil: u.perfil, empresa: u.empresa_id ? Number(u.empresa_id) : null, nome: u.nome }, { expiresIn: '12h' });
  const rl = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.post('/auth/registrar', rl, async (req, reply) => {
    const { orgNome, tipo = 'escritorio', nome, email, senha } = req.body || {};
    if (!orgNome || !nome || !emailOk(email) || !senha || senha.length < 8) throw httpErr(400, 'Preencha nome, e-mail válido e senha com 8+ caracteres.');
    if (!['escritorio', 'empresa', 'autonomo'].includes(tipo)) throw httpErr(400, 'Tipo de conta inválido.');
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      const { rows: [o] } = await c.query('INSERT INTO orgs(nome, tipo) VALUES ($1,$2) RETURNING id', [orgNome, tipo]);
      const { rows: [u] } = await c.query('INSERT INTO usuarios(org_id, nome, email, senha_hash, perfil) VALUES ($1,$2,lower($3),$4,\'dono\') RETURNING *', [o.id, nome, email, await bcrypt.hash(senha, 10)]);
      await c.query('COMMIT');
      reply.setCookie('npt', sign(u), cookieOpts);
      return { ok: true, usuario: { nome: u.nome, perfil: u.perfil } };
    } catch (e) {
      await c.query('ROLLBACK');
      if (e.code === '23505') throw httpErr(409, 'E-mail já cadastrado.');
      throw e;
    } finally { c.release(); }
  });

  app.post('/auth/login', rl, async (req, reply) => {
    const { email, senha } = req.body || {};
    const { rows: [u] } = await db.query('SELECT * FROM usuarios WHERE email=lower($1)', [email || '']);
    if (!u || !(await bcrypt.compare(senha || '', u.senha_hash))) throw httpErr(401, 'E-mail ou senha incorretos.');
    reply.setCookie('npt', sign(u), cookieOpts);
    audit(db, { org: u.org_id, id: u.id }, 'login');
    return { ok: true, usuario: { nome: u.nome, perfil: u.perfil } };
  });

  app.post('/auth/sair', async (req, reply) => { reply.clearCookie('npt', { path: '/' }); return { ok: true }; });

  app.get('/auth/eu', { preHandler: app.auth }, async (req) => {
    const { rows: [o] } = await db.query('SELECT nome, tipo FROM orgs WHERE id=$1', [req.user.org]);
    return { usuario: req.user, org: o };
  });

  app.get('/usuarios', { preHandler: [app.auth, app.soDono] }, async (req) =>
    (await db.query('SELECT id, nome, email, perfil, empresa_id FROM usuarios WHERE org_id=$1 ORDER BY nome', [req.user.org])).rows);

  app.post('/usuarios', { preHandler: [app.auth, app.soDono] }, async (req) => {
    const { nome, email, senha, perfil = 'equipe', empresaId } = req.body || {};
    if (!nome || !emailOk(email) || !senha || senha.length < 8) throw httpErr(400, 'Preencha nome, e-mail válido e senha com 8+ caracteres.');
    if (!['equipe', 'cliente'].includes(perfil)) throw httpErr(400, 'Perfil inválido.');
    if (perfil === 'cliente') {
      const { rowCount } = await db.query('SELECT 1 FROM empresas WHERE id=$1 AND org_id=$2', [empresaId, req.user.org]);
      if (!rowCount) throw httpErr(400, 'Escolha a empresa do cliente.');
    }
    try {
      const { rows: [u] } = await db.query('INSERT INTO usuarios(org_id, empresa_id, nome, email, senha_hash, perfil) VALUES ($1,$2,$3,lower($4),$5,$6) RETURNING id, nome, email, perfil, empresa_id',
        [req.user.org, perfil === 'cliente' ? empresaId : null, nome, email, await bcrypt.hash(senha, 10), perfil]);
      return u;
    } catch (e) { if (e.code === '23505') throw httpErr(409, 'E-mail já cadastrado.'); throw e; }
  });
}
