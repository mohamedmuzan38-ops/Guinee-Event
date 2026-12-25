import pg from 'pg';
import { config } from './config.js';

const { Pool, types } = pg;

// Parseurs globaux pour assurer une compatibilité propre avec JavaScript et le frontend :
// - INT8 (OID 20 : COUNT, SUM) -> entier JS (évite la concaténation de chaînes)
// - TIMESTAMPTZ (OID 1184) & TIMESTAMP (OID 1114) -> chaîne ISO UTC standard
// - NUMERIC (OID 1700) -> nombre flottant JS
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));
types.setTypeParser(1184, (val) => (val === null ? null : new Date(val).toISOString()));
types.setTypeParser(1114, (val) => (val === null ? null : new Date(val.replace(' ', 'T') + 'Z').toISOString()));

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

if (!config.databaseUrl) {
  console.warn('[FestivaX] Attention : DATABASE_URL est vide. Configurez-la dans server/.env ou dans Vercel Environment Variables.');
}

function resolveSslConfig(databaseUrl) {
  if (!databaseUrl) return undefined;
  try {
    const parsed = new URL(databaseUrl);
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) {
      return undefined;
    }
    if (parsed.searchParams.get('sslmode') === 'disable') {
      return undefined;
    }
  } catch {
    // URL non standard : conserver SSL par défaut
  }
  return { rejectUnauthorized: false };
}

export const postgresPool = new Pool({
  connectionString: config.databaseUrl || undefined,
  ssl: resolveSslConfig(config.databaseUrl),
  max: isServerless ? 3 : 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 25_000,
  keepAlive: true,
});

postgresPool.on('error', (err) => {
  console.warn('[FestivaX Pool Error]', err?.code || err?.message);
});

export async function testPostgresConnection() {
  try {
    const result = await postgresPool.query('SELECT NOW() AS now');
    console.log('Connexion Supabase réussie !');
    console.log('Heure du serveur :', result.rows[0].now);
  } catch (error) {
    console.error('Erreur de connexion Supabase :');
    console.error(error);
  }
}
