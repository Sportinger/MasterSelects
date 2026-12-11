// Local collaboration room for tests: the real Pages door and Durable Object in workerd, without Cloudflare.
// The person comes from the cookie `collab-test-user` (none: a guest). Usage: node scripts/collab-room-dev.mjs [port]
// Cloud storage (part `cloud`): an in-memory D1 with the account and cloud tables; COLLAB_ROOM_CREDITS='{"ann":1000}'
// gives test accounts credits. Media (part `cloud-media`) goes to an in-memory R2 bucket, only for rooms of CLOUD_MEDIA_ACCOUNTS.
// Turn the server flag off with COLLAB_ROOM_BINDINGS='{"COLLAB_CLOUD_ROOMS":""}'.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const port = Number(process.argv[2] ?? 8795);
const contents = `export { CollabRoom, RelayUsage } from './workers/collab-room/src/index.ts';
  import { onRequest } from './functions/api/collab/rooms/[id].ts';
  import { onRequest as status } from './functions/api/collab/status.ts';
  import { onRequest as cloud } from './functions/api/collab/rooms/[id]/cloud.ts';
  import { onRequest as media } from './functions/api/collab/rooms/[id]/media.ts';
  export default { fetch(request, env) { const id = /collab-test-user=([a-z]+)/.exec(request.headers.get('Cookie') ?? '')?.[1];
    if (new URL(request.url).pathname === '/api/collab/status') return status({ request, env, data: { user: null } });
    const user = id ? { id, email: '' } : null, parts = new URL(request.url).pathname.split('/');
    if (parts.at(-1) === 'cloud') return cloud({ request, env, params: { id: parts.at(-2) }, data: { user } });
    if (parts.at(-1) === 'media') return media({ request, env, params: { id: parts.at(-2) }, data: { user } });
    return onRequest({ request, env, params: { id: new URL(request.url).pathname.split('/').at(-1) }, data: { user: id ? { id, email: '' } : null } }); } };`;
const { outputFiles } = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022' });
const server = new Miniflare(convertV4MiniflareOptions({ modules: true, script: outputFiles[0].text, port, host: '127.0.0.1', compatibilityDate: '2026-03-18',
  d1Databases: { DB: 'collab-room-dev' }, r2Buckets: { COLLAB_MEDIA: 'collab-room-dev-media' },
  durableObjects: { COLLAB_ROOM: { className: 'CollabRoom', useSQLite: true }, COLLAB_RELAY_USAGE: { className: 'RelayUsage', useSQLite: true } },
  // No outside server unless the test names one.
  bindings: {
    SESSION_SECRET: 'local-test-only', COLLAB_SHARING: 'on', COLLAB_FEATURES: 'review,guests,variants,assistants,picture,network,chat,show,cloud',
    COLLAB_CLOUD_ROOMS: 'on', STUN_URLS: '', ...JSON.parse(process.env.COLLAB_ROOM_BINDINGS ?? '{}'),
  } }));
const url = await server.ready, db = await server.getD1Database('DB');
for (const name of ['0001_users_and_auth', '0003_credits_and_usage', '0004_credit_ledger_source_uniques', '0030_cloud_projects', '0032_cloud_enforcement', '0033_cloud_media']) {
  // D1's exec takes one statement per line.
  const sql = readFileSync(`migrations/${name}.sql`, 'utf8').replace(/--.*$/gmu, '').split(';').map(part => part.replace(/\s+/gu, ' ').trim()).filter(Boolean);
  for (const statement of sql) await db.prepare(statement).run();
}
for (const [user, credits] of Object.entries(JSON.parse(process.env.COLLAB_ROOM_CREDITS ?? '{}'))) {
  await db.prepare('INSERT OR IGNORE INTO users (id, email) VALUES (?, ?)').bind(user, `${user}@test.invalid`).run();
  await db.prepare("INSERT INTO credit_ledger (id, user_id, entry_type, amount, balance_after, source, source_id) VALUES (?, ?, 'grant', ?, 0, 'test', ?)").bind(crypto.randomUUID(), user, credits, crypto.randomUUID()).run();
}
console.log(`Collaboration room on ${url}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void server.dispose().then(() => process.exit(0)); });
