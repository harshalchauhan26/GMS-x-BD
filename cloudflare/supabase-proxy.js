// Cloudflare Worker: forwards the dashboard's Supabase traffic to the project from an address that is not blocked
// (India's ISPs block *.supabase.co since Feb 2026). It only relays Supabase's own APIs: sign-in, data, live updates and
// storage. It holds no secrets: the browser sends the same publishable key and sign-in tokens it would send to Supabase.
//
// Deploy (dashboard): Cloudflare → Workers & Pages → Create → Worker → name it → Deploy → Edit code → paste this file
// over the example → Deploy. Its address looks like https://<name>.<your-account>.workers.dev
const SUPABASE = 'https://gjnahsfgmqszmynfhffv.supabase.co';
const ALLOWED = /^\/(auth|rest|realtime|storage)\/v1(\/|$)/;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!ALLOWED.test(url.pathname)) return new Response('Not found', { status: 404 });
    const target = new URL(url.pathname + url.search, SUPABASE);
    // same method, headers and body; WebSocket upgrades (live updates) are relayed as well
    return fetch(new Request(target, request), { redirect: 'manual' });
  },
};
