// Fireflies' GraphQL API, shared by the local intake server (proxy.mjs) and the hosted one (server/hosted.mjs).
// duration is in minutes per Fireflies' docs; participants are email addresses
export const LIST = 'query($limit:Int,$skip:Int){ transcripts(limit:$limit,skip:$skip){ id title date duration participants organizer_email } }';
export const WHO = 'query{ user{ name } }';
export const ONE = 'query($id:String!){ transcript(id:$id){ id title date participants sentences{ speaker_name text } summary{ overview action_items } } }';
export const KEY_SHAPE = /^[\w.:-]{16,256}$/;

/** One query. Errors carry upstream: true when Fireflies itself answered (its message is safe to show). */
export async function ffQuery(endpoint, key, query, variables) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors?.length) throw Object.assign(new Error(body.errors?.[0]?.message || `Fireflies answered ${res.status}.`), { upstream: true });
  return body.data;
}
