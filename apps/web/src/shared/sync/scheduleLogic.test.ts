import { describe, expect, it } from 'vitest';
import { isPlayingPath, mayChangeData, uploadDue, UPLOAD_GAP_MS, type Moment } from './scheduleLogic.ts';

const moment = (m: Partial<Moment>): Moment => ({ pathname: '/', manual: false, atStart: false, interacted: true, dialogOpen: false, typing: false, analysing: false, canReload: true, ...m });

describe('when data may change', () => {
  it('only on Home, Settings, an untouched start or on request', () => {
    expect(mayChangeData(moment({}))).toBe(true);
    expect(mayChangeData(moment({ pathname: '/settings' }))).toBe(true);
    expect(mayChangeData(moment({ pathname: '/rush' }))).toBe(false);
    expect(mayChangeData(moment({ pathname: '/rush', atStart: true }))).toBe(false);
    expect(mayChangeData(moment({ pathname: '/stats', atStart: true, interacted: false }))).toBe(true);
    expect(mayChangeData(moment({ pathname: '/stats', atStart: true }))).toBe(false);
    expect(mayChangeData(moment({ dialogOpen: true }))).toBe(false);
    expect(mayChangeData(moment({ typing: true }))).toBe(false);
    expect(mayChangeData(moment({ analysing: true, manual: true }))).toBe(false);
    expect(mayChangeData(moment({ manual: true, dialogOpen: true }))).toBe(true);
    // The page could not be loaded again yet, and would write its old rating back.
    expect(mayChangeData(moment({ canReload: false }))).toBe(false);
    expect(mayChangeData(moment({ canReload: false, manual: true }))).toBe(true);
  });

  it('knows the pages something is played on', () => {
    for (const path of ['/puzzles', '/rush', '/battle', '/daily']) expect(isPlayingPath(path), path).toBe(true);
    expect(isPlayingPath('/settings')).toBe(false);
  });

  it('spaces uploads out', () => {
    expect(uploadDue(null, 0)).toBe(true);
    expect(uploadDue(0, UPLOAD_GAP_MS - 1)).toBe(false);
    expect(uploadDue(0, UPLOAD_GAP_MS)).toBe(true);
  });
});
