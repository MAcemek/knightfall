import { useSyncExternalStore } from 'react';
import { DEFAULT_BATTLE_SETTINGS, normalizeCode, isValidCode, type BattleSettings, type Puzzle } from '@knightfall/core';
import { db, defaults, getKV, KEYS, type ReviewPuzzle } from '../db.ts';
import { getPlayerName } from '../profile.ts';
import { CLUB_NO_ANSWER_TEXT, CLUB_REPLY_TIMEOUT_MS, clubBlockedText, clubReducer, clubRecord, initialClubState, raceKey, tryAsFriendCode, type ClubAction, type ClubUiState } from '../../features/battle/clubLogic.ts';
import { noteResult, noteSeen, puzzlesForRecord } from '../../features/battle/reviewLogic.ts';
import * as conn from './connection.ts';
import { setSavedBattle } from './savedBattle.ts';
import { WELCOME_TIMEOUT_MS } from './connectionLogic.ts';

/**
 * Module store for the club room, fed by the shared socket (like store.ts for battles). The reducer and all
 * wording live in features/battle/clubLogic.ts; this file adds the socket sends and saving the race record.
 */

let state: ClubUiState = initialClubState;
const listeners = new Set<() => void>();
let savedRace: string | null = null;
/** The puzzles I saw in the race `key` (a raceKey); a new race starts a new log. */
let puzzleLog: { key: string; puzzles: ReviewPuzzle[] } = { key: '', puzzles: [] };
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
/** After a drop the server keeps a member's seat this long (CLUB_DISCONNECT_MS there); a little less here. */
const REJOIN_WINDOW_MS = 55_000;
let rejoinDeadline: ReturnType<typeof setTimeout> | null = null;
let rejoinAnswer: ReturnType<typeof setTimeout> | null = null;
/** The server's reason for the last `club-error`, for joinRoomOrFriend. */
let lastReason: string | null = null;

function dispatch(a: ClubAction): void {
  const next = clubReducer(state, a);
  if (next === state) return;
  state = next;
  if (pendingTimer && !state.pending) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (!state.reconnecting) stopRejoinTimers();
  listeners.forEach((fn) => fn());
}

function stopRejoinTimers(): void {
  if (rejoinDeadline) clearTimeout(rejoinDeadline);
  if (rejoinAnswer) clearTimeout(rejoinAnswer);
  rejoinDeadline = rejoinAnswer = null;
}

export const getClubState = (): ClubUiState => state;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useClub(): ClubUiState {
  return useSyncExternalStore(subscribe, getClubState, getClubState);
}

/** Save the finished race once (spectators and unfinished races give no record). */
function saveRace(): void {
  const room = state.room;
  if (!room) return;
  const key = raceKey(room);
  const puzzles = puzzleLog.key === key ? puzzlesForRecord(puzzleLog.puzzles) : undefined;
  const record = clubRecord(room, Date.now(), puzzles);
  if (!record || savedRace === key) return;
  savedRace = key;
  void db.battles.add(record).then((id) => setSavedBattle({ key, id: id as number, puzzles: puzzles ?? [] })).catch((e) => console.error('Failed to save club race', e));
}

/** The socket is back after a drop while in a room: join the same room again (the server matches me by friend code). */
async function rejoin(): Promise<void> {
  const code = state.room?.code;
  if (!code || !state.reconnecting) return;
  await whenWelcomed();
  if (!state.reconnecting || state.room?.code !== code) return;
  if (!conn.getSnapshot().serverCaps.includes('reconnect') || !conn.send({ type: 'club-join', code })) return dispatch({ type: 'rejoin-failed' });
  if (rejoinAnswer) clearTimeout(rejoinAnswer);
  rejoinAnswer = setTimeout(() => dispatch({ type: 'rejoin-failed' }), CLUB_REPLY_TIMEOUT_MS);
}

function onEvent(ev: conn.ConnEvent): void {
  if (ev.type === 'open') {
    if (state.reconnecting) void rejoin();
    return;
  }
  if (ev.type === 'closed') {
    dispatch({ type: 'connection-lost' });
    if (state.reconnecting && !rejoinDeadline) rejoinDeadline = setTimeout(() => dispatch({ type: 'rejoin-failed' }), REJOIN_WINDOW_MS);
    return;
  }
  if (ev.msg.type !== 'club-state' && ev.msg.type !== 'club-error') return;
  if (ev.msg.type === 'club-error' && state.reconnecting) return dispatch({ type: 'rejoin-failed' });
  if (ev.msg.type === 'club-error') lastReason = ev.msg.reason;
  dispatch({ type: 'server', msg: ev.msg });
  saveRace();
}

let wired = false;

/** Attach the store to the shared socket (idempotent). */
export function initClubStore(): void {
  if (wired) return;
  wired = true;
  conn.subscribe(onEvent);
}

/** The socket opens before `welcome` arrives (which carries the server's capabilities): wait for it, bounded. */
function whenWelcomed(): Promise<void> {
  return new Promise((resolve) => {
    const settled = () => conn.getSnapshot().status !== 'connecting';
    if (settled()) return resolve();
    const limit = setTimeout(done, WELCOME_TIMEOUT_MS + 1000);
    const off = conn.subscribeSnapshot(() => {
      if (settled()) done();
    });
    function done() {
      clearTimeout(limit);
      off();
      resolve();
    }
  });
}

async function request(kind: 'create' | 'join', msg: Parameters<typeof conn.send>[0]): Promise<void> {
  // Home's Battle card joins without the Battle page open, which is where the store is otherwise wired.
  initClubStore();
  if (state.room || state.pending) return;
  dispatch({ type: 'pending', kind });
  const [name, rating] = await Promise.all([getPlayerName(), getKV<number>(KEYS.battleRating, defaults.battleRating)]);
  conn.setPlayer({ name, rating });
  try {
    await conn.whenOpen();
  } catch {
    return dispatch({ type: 'fail', error: conn.OFFLINE_MESSAGE });
  }
  await whenWelcomed();
  if (state.pending !== kind) return; // cancelled meanwhile
  const snap = conn.getSnapshot();
  const blocked = clubBlockedText(snap.status, snap.serverCaps);
  if (blocked) return dispatch({ type: 'fail', error: blocked });
  if (!conn.send(msg)) return dispatch({ type: 'fail', error: conn.OFFLINE_MESSAGE });
  pendingTimer = setTimeout(() => dispatch({ type: 'fail', error: CLUB_NO_ANSWER_TEXT }), CLUB_REPLY_TIMEOUT_MS);
}

export function createClub(settings: BattleSettings = DEFAULT_BATTLE_SETTINGS): Promise<void> {
  return request('create', { type: 'club-create', settings });
}

export function joinClub(raw: string): Promise<void> {
  const code = normalizeCode(raw);
  if (!isValidCode(code)) {
    dispatch({ type: 'fail', error: "That code isn't valid. Check it and try again." });
    return Promise.resolve();
  }
  return request('join', { type: 'club-join', code });
}

/**
 * The code box's Play button: join the room with this code and wait for the answer. 'friend' means no room has the
 * code (that error is cleared again), so the caller sends it as a friend's code. 'failed' leaves the error on screen.
 */
export async function joinRoomOrFriend(raw: string): Promise<'joined' | 'friend' | 'failed'> {
  lastReason = null;
  await joinClub(raw);
  await new Promise<void>((resolve) => {
    if (!state.pending) return resolve();
    const off = subscribe(() => {
      if (state.pending) return;
      off();
      resolve();
    });
  });
  if (state.room) return 'joined';
  if (state.error && tryAsFriendCode(lastReason, conn.getSnapshot().serverCaps)) {
    dispatch({ type: 'clear-error' });
    return 'friend';
  }
  return 'failed';
}

export function leaveClub(): void {
  if (state.room || state.pending) conn.send({ type: 'club-leave' });
  dispatch({ type: 'left' });
}

export const startClubRace = (): boolean => conn.send({ type: 'club-start' });
export const newClubRace = (): boolean => conn.send({ type: 'club-new-race' });
export const dismissClubError = (): void => dispatch({ type: 'clear-error' });

/** After every puzzle: the same `progress` message a 1v1 battle uses. */
export function reportClubProgress(index: number, solved: number, strikes: number): void {
  if (state.room?.phase !== 'playing') return;
  conn.send({ type: 'progress', index, solved, strikes });
}

function updateLog(key: string, fn: (log: ReviewPuzzle[]) => ReviewPuzzle[]): void {
  puzzleLog = { key, puzzles: fn(puzzleLog.key === key ? puzzleLog.puzzles : []) };
}

/** A puzzle came up on my board in the race `key`. */
export const clubPuzzleSeen = (key: string, puzzle: Puzzle): void => updateLog(key, (l) => noteSeen(l, puzzle));

/** I finished a puzzle of the race `key`. */
export const clubPuzzleResult = (key: string, puzzle: Puzzle, solved: boolean): void => updateLog(key, (l) => noteResult(l, puzzle, solved));
