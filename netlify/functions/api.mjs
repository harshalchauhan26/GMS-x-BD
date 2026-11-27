// Every /api request on the hosted app. The logic lives in server/hosted.mjs (shared with its check).
import { getStore } from '@netlify/blobs';
import { handle } from '../../server/hosted.mjs';
import { AgentError } from '../../server/agent.mjs';

export default (req) => handle(req, {
  keys: getStore({ name: 'bd-keys', consistency: 'strong' }),
  jobs: getStore({ name: 'bd-jobs', consistency: 'strong' }),
  // a background function answers 202 at once and keeps running for up to 15 minutes
  startJob: async (id) => {
    const r = await fetch(new URL('/.netlify/functions/agent-background', req.url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    if (r.status !== 202 && !r.ok) throw new AgentError(`Could not start the read (${r.status}).`);
  },
});

export const config = { path: '/api/*' };
