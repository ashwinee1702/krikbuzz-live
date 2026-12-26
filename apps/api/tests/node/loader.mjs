// Lets dependency-free tests import source files without node_modules.
const root = new URL('../../../../', import.meta.url);
const data = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true });
export async function resolve(spec, ctx, next) {
  if (spec === '@krikbuzz/shared') return { url: new URL('packages/shared/src/types.js', root).href, shortCircuit: true };
  if (spec === './config') return data("export const API_URL = 'http://api';");
  if (spec === '@prisma/client') return data('export const Prisma = { PrismaClientKnownRequestError: class extends Error { constructor(code) { super(code); this.code = code; } } };');
  if (spec.endsWith('/jwt.js')) return data('export const verifyAccessToken = (t) => ({ id: t, role: "FAN" }); export const tokenIdentity = (t) => ({ jti: t, expiresAt: new Date(Date.now() + 1000) });');
  if (spec === 'ws') return data('export const WebSocket = { OPEN: 1 };');
  if (spec.endsWith('/prisma.js')) return data('export const prisma = globalThis.fakePrisma;');
  if (spec.endsWith('/logger.js')) return data('export const logger = { warn() {} };');
  if (spec.endsWith('/ai.service.js')) return data('export const storeCommentary = async () => {};');
  return next(spec, ctx);
}
