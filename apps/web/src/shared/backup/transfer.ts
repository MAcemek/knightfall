import { battleHttpUrl } from '../battle/connection.ts';
import { createBackup } from './backup.ts';
import { TRANSFER_MAX_BYTES } from '@knightfall/core';
import { newTransferCode, openProgress, parseTransferCode, sealProgress, transferSecrets } from './transferLogic.ts';

/** Network side of moving progress to another device, through the battle server. The rules live in transferLogic.ts. */

/** A free-tier server may be asleep: give it time to wake before giving up. */
const TIMEOUT_MS = 90_000;
const OFFLINE = "Could not reach Knightfall's server. Check the internet connection and try again.";
const TOO_BIG = 'Your progress is too big to send this way. Use Save backup and open the file on the other device.';

export type Outcome<T> = ({ ok: true } & T) | { ok: false; error: string };

async function request(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(battleHttpUrl(path), { ...init, cache: 'no-store', signal: ctrl.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Upload this device's progress, encrypted. The code is what the user types on the other device. */
export async function sendProgress(): Promise<Outcome<{ code: string }>> {
  const text = await createBackup();
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newTransferCode();
    const { id, key } = await transferSecrets(code);
    const body = await sealProgress(text, key);
    if (body.byteLength > TRANSFER_MAX_BYTES) return { ok: false, error: TOO_BIG };
    const res = await request(`/api/transfer/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: body as BodyInit,
    });
    if (!res) return { ok: false, error: OFFLINE };
    if (res.status === 201) return { ok: true, code };
    if (res.status === 409) continue; // that id is taken: a new code
    if (res.status === 413) return { ok: false, error: TOO_BIG };
    if (res.status === 503) return { ok: false, error: 'The server is busy right now. Try again in a few minutes, or use a backup file.' };
    return { ok: false, error: "The server can't take progress right now. Try again in a minute." };
  }
  return { ok: false, error: "The server can't take progress right now. Try again in a minute." };
}

/** Download and decrypt progress sent from another device. Returns the backup's JSON text and the id to forget once restored. */
export async function receiveProgress(raw: string): Promise<Outcome<{ text: string; id: string }>> {
  const code = parseTransferCode(raw);
  if (!code) return { ok: false, error: 'A transfer code has 12 letters and digits, like ABCD-EFGH-JKMN.' };
  const { id, key } = await transferSecrets(code);
  const res = await request(`/api/transfer/${id}`);
  if (!res) return { ok: false, error: OFFLINE };
  if (res.status === 404) {
    return {
      ok: false,
      error: 'No progress is waiting under that code. A code lasts 15 minutes and stops working once the progress is received, so send again from the other device.',
    };
  }
  if (!res.ok) return { ok: false, error: "The server can't hand out progress right now. Try again in a minute." };
  try {
    return { ok: true, id, text: await openProgress(new Uint8Array(await res.arrayBuffer()), key) };
  } catch (e) {
    if (e instanceof Error && e.message === 'unsupported') return { ok: false, error: 'This browser is too old to receive progress this way. Use a backup file instead.' };
    return { ok: false, error: 'That code did not unlock the progress. Send again from the other device.' };
  }
}

/** The progress is restored on this device: the server can forget it (best effort; it expires anyway). */
export async function forgetTransfer(id: string): Promise<void> {
  await request(`/api/transfer/${id}`, { method: 'DELETE' }, 5000);
}
