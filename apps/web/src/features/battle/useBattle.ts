import { useEffect } from 'react';
import type { Puzzle } from '@knightfall/core';
import type { BattleState } from './battleState.ts';
import { serverNow, wakeBattleServer } from '../../shared/battle/connection.ts';
import { initClubStore, leaveClub } from '../../shared/battle/clubStore.ts';
import {
  backToLobby, cancelSearch, claim, clearError, findOpponent, goPlaying, initBattleStore, leaveBattlePage, rematch,
  puzzleSeen, reportResult, resign, useBattleState,
} from '../../shared/battle/store.ts';

export interface BattleApi {
  state: BattleState;
  /** Current server time estimate (epoch ms). */
  serverNow: () => number;
  findOpponent: () => void;
  cancel: () => void;
  reportResult: (puzzle: Puzzle, solved: boolean) => void;
  puzzleSeen: (puzzle: Puzzle) => void;
  rematch: () => void;
  resign: () => void;
  /** Claim the win early (vs a struck-out bot while ahead). */
  claim: () => void;
  backToLobby: () => void;
  clearError: () => void;
}

const api = { serverNow, findOpponent, cancel: cancelSearch, reportResult, puzzleSeen, rematch, resign, claim, backToLobby, clearError };

/** Pages currently showing the Battle UI (more than one while React StrictMode double-mounts in dev). */
let mounted = 0;

/**
 * Thin hook over the battle store (shared/battle/store.ts), which is fed by the app-wide socket. The page owns
 * only the timers that move the UI along; leaving the page abandons a live battle, as before.
 */
export function useBattle(): BattleApi {
  const state = useBattleState();

  // Opening the Battle page makes sure the store is listening and starts waking a sleeping hosted server.
  useEffect(() => {
    initBattleStore();
    initClubStore();
    wakeBattleServer();
  }, []);

  // Countdown finished -> playing.
  const startsAt = state.match?.startsAt ?? 0;
  useEffect(() => {
    if (state.phase !== 'matched' || !startsAt) return;
    const t = setTimeout(goPlaying, Math.max(0, startsAt - serverNow()));
    return () => clearTimeout(t);
  }, [state.phase, startsAt]);

  // Leaving the page: abandoning a live battle counts as a loss; the socket itself stays open. Deferred one
  // tick so StrictMode's mount/unmount/mount cycle does not resign a battle that was waiting for this page.
  useEffect(() => {
    mounted++;
    return () => {
      mounted--;
      setTimeout(() => {
        if (mounted === 0) {
          leaveBattlePage();
          leaveClub();
        }
      }, 0);
    };
  }, []);

  return { state, ...api };
}
