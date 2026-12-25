import { canReloadNow } from '../pwa/updateLogic.ts';

/** When a sync runs, and when it may change this device's data (pure). */

export const CHECK_AFTER_HIDDEN_MS = 30 * 60_000;
export const UPLOAD_GAP_MS = 15 * 60_000;
export const MANUAL_GAP_MS = 10_000;

export function uploadDue(lastUploadAt: number | null, now: number): boolean {
  return lastUploadAt === null || now - lastUploadAt >= UPLOAD_GAP_MS;
}

export interface Moment {
  pathname: string;
  /** The player pressed a sync button. */
  manual: boolean;
  /** The check made as the app opens. */
  atStart: boolean;
  /** The player has clicked or typed since the app opened. */
  interacted: boolean;
  dialogOpen: boolean;
  typing: boolean;
  analysing: boolean;
  /** The page may be loaded again right away (there is a gap between two such reloads). */
  canReload: boolean;
}

/**
 * Pages keep copies of the rating, streak and settings in memory, and a stale page writing back would undo a merge.
 * So this device's data only changes where a reload costs nothing: Home, Settings, an untouched start, or on request.
 */
export function mayChangeData(m: Moment): boolean {
  if (m.analysing) return false;
  if (m.manual) return true;
  if (m.dialogOpen || m.typing || !m.canReload) return false;
  if (m.pathname === '/' || m.pathname === '/settings') return true;
  return m.atStart && !m.interacted && canReloadNow(m.pathname);
}

/** A page where something is being played: nothing is merged while any tab is on one. */
export const isPlayingPath = (pathname: string): boolean => !canReloadNow(pathname);
