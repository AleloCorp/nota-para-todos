// Controle de acesso: o usuário só enxerga empresas da sua organização; perfil "cliente" só a própria empresa.
export function httpErr(code, msg) { const e = new Error(msg); e.statusCode = code; return e; }

export async function empresasDoUsuario(db, user) {
  const { rows } = user.perfil === 'cliente'
    ? await db.query('SELECT id FROM empresas WHERE org_id=$1 AND id=$2', [user.org, user.empresa])
    : await db.query('SELECT id FROM empresas WHERE org_id=$1', [user.org]);
  return rows.map((r) => Number(r.id));
}

/** Retorna os ids de empresa permitidos, filtrando por ?empresa= se informado. */
export async function escopo(db, user, empresaId) {
  const ids = await empresasDoUsuario(db, user);
  if (empresaId) {
    if (!ids.includes(Number(empresaId))) throw httpErr(404, 'Empresa não encontrada.');
    return [Number(empresaId)];
  }
  return ids;
}

export async function empresaPermitida(db, user, empresaId) {
  const [id] = await escopo(db, user, empresaId || -1);
  const { rows } = await db.query('SELECT * FROM empresas WHERE id=$1', [id]);
  return rows[0];
}

export const audit = (db, user, acao, detalhe) =>
  db.query('INSERT INTO auditoria(org_id, usuario_id, acao, detalhe) VALUES ($1,$2,$3,$4)', [user?.org ?? null, user?.id ?? null, acao, detalhe ?? null]).catch(() => {});
