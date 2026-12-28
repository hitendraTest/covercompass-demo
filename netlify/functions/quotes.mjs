// DEMO ONLY. Stands in for the backend, like the /api/quotes block in docker/nginx.conf.
// It stores nothing.
export default (request) =>
  request.method === 'POST'
    ? Response.json({ reference: 'Q-DEMO', status: 'received' }, { status: 201 })
    : new Response(null, { status: 405, headers: { Allow: 'POST' } });

export const config = { path: '/api/quotes' };
