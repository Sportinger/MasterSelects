// Local collaboration room for tests: the real Pages door and Durable Object in workerd, without Cloudflare.
// The person comes from the cookie `collab-test-user` (none: a guest). Usage: node scripts/collab-room-dev.mjs [port]
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const port = Number(process.argv[2] ?? 8795);
const contents = `export { CollabRoom, RelayUsage } from './workers/collab-room/src/index.ts'; import { onRequest } from './functions/api/collab/rooms/[id].ts'; import { onRequest as status } from './functions/api/collab/status.ts';
  export default { fetch(request, env) { const id = /collab-test-user=([a-z]+)/.exec(request.headers.get('Cookie') ?? '')?.[1];
    if (new URL(request.url).pathname === '/api/collab/status') return status({ request, env, data: { user: null } });
    return onRequest({ request, env, params: { id: new URL(request.url).pathname.split('/').at(-1) }, data: { user: id ? { id, email: '' } : null } }); } };`;
const { outputFiles } = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, target: 'es2022' });
const server = new Miniflare(convertV4MiniflareOptions({ modules: true, script: outputFiles[0].text, port, host: '127.0.0.1', compatibilityDate: '2026-03-18',
  durableObjects: { COLLAB_ROOM: { className: 'CollabRoom', useSQLite: true }, COLLAB_RELAY_USAGE: { className: 'RelayUsage', useSQLite: true } },
  // No outside server unless the test names one.
  bindings: { SESSION_SECRET: 'local-test-only', COLLAB_SHARING: 'on', COLLAB_FEATURES: 'review,guests,variants,assistants,picture,network,chat,show', COLLAB_CLOUD_ROOMS: 'on', STUN_URLS: '', ...JSON.parse(process.env.COLLAB_ROOM_BINDINGS ?? '{}') } }));
console.log(`Collaboration room on ${await server.ready}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void server.dispose().then(() => process.exit(0)); });
