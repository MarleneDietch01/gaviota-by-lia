/**
 * Ejecuta SQL contra la base de `DATABASE_URL` (.env.local).
 *
 *   node scripts/db-remote.mjs seed          -> carga supabase/seed/dev.sql
 *   node scripts/db-remote.mjs seed:prod     -> carga supabase/seed/prod.sql (idempotente, apto para producción)
 *   node scripts/db-remote.mjs sql "SELECT 1"
 *
 * .env.local debe apuntar a la base de pruebas (stack local en Docker). `seed` se
 * niega a correr contra un host remoto. Las pruebas pgTAP van aparte, con
 * `npm run db:test` (`supabase test db`), que solo toca el stack local.
 */
import { config } from 'dotenv';
import pg from 'pg';
import { readFile } from 'node:fs/promises';

config({ path: '.env.local' });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL en .env.local. Ejecuta antes: npm run db:setup');
  process.exit(1);
}

/** Host del destino, sin exponer usuario ni contraseña de la cadena. */
function databaseHost(connectionString) {
  try {
    return new URL(connectionString).hostname || '(desconocido)';
  } catch {
    return '(ilegible)';
  }
}

/** Solo el stack local cuenta como local. Cualquier otro host es remoto. */
function isLocalDatabase(connectionString) {
  const host = databaseHost(connectionString);
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

const mode = process.argv[2];

// Se comprueba ANTES de abrir la conexión: si el destino es el equivocado, no
// hay por qué llegar siquiera a hablar con él.
//
// dev.sql crea cuentas de administración con contraseñas que están en el
// repositorio, y el repositorio es público. Su salvaguarda interna ("aborta si
// hay pedidos") no protege una base de producción todavía vacía — que es justo
// el momento en que alguien la sembraría por error.
if (mode === 'seed' && !isLocalDatabase(url) && process.env.ALLOW_REMOTE_DEV_SEED !== '1') {
  console.error(`ABORTADO: DATABASE_URL apunta a "${databaseHost(url)}", que no es local.`);
  console.error('dev.sql crea admin@ejemplo.test y superadmin@ejemplo.test con una');
  console.error('contraseña pública. Para el catálogo real usa: npm run db:seed:prod');
  console.error('Si de verdad quieres sembrar datos de desarrollo en una base remota');
  console.error('(por ejemplo una rama de Supabase), repite con ALLOW_REMOTE_DEV_SEED=1.');
  process.exit(1);
}

// El Postgres del stack local no habla SSL; el de la nube lo exige.
const client = new pg.Client({
  connectionString: url,
  ssl: isLocalDatabase(url) ? false : { rejectUnauthorized: false },
});
await client.connect();

try {
  if (mode === 'seed') {
    const sql = await readFile('supabase/seed/dev.sql', 'utf8');
    await client.query(sql);
    console.log('✓ Seeds de desarrollo cargados');
  } else if (mode === 'seed:prod') {
    const sql = await readFile('supabase/seed/prod.sql', 'utf8');
    await client.query(sql);
    console.log('✓ Catálogo de producción cargado (o ya estaba, es idempotente)');
  } else if (mode === 'sql') {
    const result = await client.query(process.argv[3]);
    console.table(result.rows);
  } else {
    console.error('Uso: node scripts/db-remote.mjs [seed|seed:prod|sql "..."]');
    process.exitCode = 1;
  }
} finally {
  await client.end();
}
