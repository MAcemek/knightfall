import { db, getKV, KEYS, setKV } from '../../shared/db.ts';
import { newMemberId, type Assignment } from './assignLogic.ts';

/** Thin Dexie helpers for club assignments. The rules live in assignLogic.ts. */

/** Newest first. */
export async function listAssignments(): Promise<Assignment[]> {
  return (await db.assignments.orderBy('createdAt').reverse().toArray()) as Assignment[];
}

export async function getAssignment(id: string): Promise<Assignment | undefined> {
  return db.assignments.get(id);
}

export async function saveAssignment(a: Assignment): Promise<void> {
  await db.assignments.put(a);
}

export async function deleteAssignment(id: string): Promise<void> {
  await db.assignments.delete(id);
}

/** This person's id on assignment results; made and stored on first use. */
export async function getMemberId(): Promise<string> {
  const existing = await getKV<string | null>(KEYS.assignMemberId, null);
  if (existing) return existing;
  const id = newMemberId();
  await setKV(KEYS.assignMemberId, id);
  return id;
}

export async function getPlayerName(): Promise<string> {
  return getKV<string>(KEYS.playerName, '');
}

export async function setPlayerName(name: string): Promise<void> {
  await setKV(KEYS.playerName, name);
}
