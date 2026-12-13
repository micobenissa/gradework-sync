// Exchanges Google OAuth codes and refresh tokens so the client secret never ships in the extension.
// Deploy with: supabase functions deploy google-oauth-bridge --no-verify-jwt
// Secrets:     supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=...

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const { grant_type, code, redirect_uri, refresh_token } = await req.json().catch(() => ({}));
  const params = new URLSearchParams({
    client_id: Deno.env.get('GOOGLE_CLIENT_ID') ?? '',
    client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '',
    grant_type: grant_type ?? '',
  });

  if (grant_type === 'authorization_code' && code && redirect_uri) {
    params.set('code', code);
    params.set('redirect_uri', redirect_uri);
  } else if (grant_type === 'refresh_token' && refresh_token) {
    params.set('refresh_token', refresh_token);
  } else {
    return json({ error: 'invalid_request' }, 400);
  }

  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: params });
  return json(await res.json(), res.status);
});
