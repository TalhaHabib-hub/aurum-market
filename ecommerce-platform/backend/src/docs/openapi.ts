import routes from './routes.generated.json';
type Op = { method: string; path: string; tag: string; sec: string };
const paths: Record<string, Record<string, unknown>> = {};
for (const o of routes as Op[]) {
  const params = [...o.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
  (paths[o.path] ??= {})[o.method] = {
    tags: [o.tag], summary: `${o.method.toUpperCase()} ${o.path.replace('/api', '')}`, parameters: params,
    ...(o.sec === 'bearer' ? { security: [{ bearerAuth: [] }] } : o.sec === 'optional' ? { security: [{}, { bearerAuth: [] }] } : {}),
    responses: { '200': { description: 'Success' }, '400': { description: 'Validation error' }, '401': { description: 'Unauthenticated' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
  };
}
export const openApiSpec = {
  openapi: '3.0.3',
  info: { title: 'Multi-vendor E-commerce API', version: '1.0.0', description: 'REST API for the customer, seller, admin, delivery and support portals. Authenticate with `Authorization: Bearer <accessToken>` from /auth/login; refresh via the httpOnly `rt` cookie at /auth/refresh. Errors use `{ error: { code, message, details? } }`. Guests may use /cart with an `X-Guest-Id` header.' },
  servers: [{ url: '/' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths,
};
