// The "nothing to do" marker of the AI job queue (api/ai-quiz.js), kept in Vercel's Runtime Cache so the
// Mac mini worker's frequent polls do not wake the Neon database. Anything that queues a job must call
// clearIdle(). Cache failures only cost an extra database check.

import { getCache } from '@vercel/functions';

const IDLE_TTL = 1800; // seconds the marker lives
const IDLE_KEY = 'mn-ai-jobs-idle';

export async function isMarkedIdle() {
  try { return (await getCache().get(IDLE_KEY)) === 'idle'; } catch (err) { console.warn('cache get failed:', err.message); return false; }
}
export async function markIdle() {
  try { await getCache().set(IDLE_KEY, 'idle', { ttl: IDLE_TTL }); } catch (err) { console.warn('cache set failed:', err.message); }
}
export async function clearIdle() {
  try { await getCache().delete(IDLE_KEY); } catch (err) { console.warn('cache delete failed:', err.message); }
}
