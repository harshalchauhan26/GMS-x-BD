// Reads one call in the background (the "-background" name gives it up to 15 minutes). Started by /api/agent/run.
import { getStore } from '@netlify/blobs';
import { runJob } from '../../server/hosted.mjs';

export default async (req) => {
  const { id } = await req.json().catch(() => ({}));
  await runJob(id, { keys: getStore({ name: 'bd-keys', consistency: 'strong' }), jobs: getStore({ name: 'bd-jobs', consistency: 'strong' }) });
};
