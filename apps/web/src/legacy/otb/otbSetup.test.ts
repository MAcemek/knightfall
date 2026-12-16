import { describe, expect, it } from 'vitest';
import { clockSpeedName, sanitizeClockSpec } from '../clocks/clockLogic.ts';
import {
  addStageRow, clockFromForm, CUSTOM_PRESET, defaultClockForm, defaultPrefs, INCREMENT_PRESETS, namesFromForm, removeStageRow, sanitizeOtbPrefs,
  setStageRow, SETUP_CLOCK_OPTIONS, type ClockForm,
} from './otbSetup.ts';

const form = (patch: Partial<ClockForm> = {}): ClockForm => ({ ...defaultClockForm(), ...patch });
const spec = (kind: Parameters<typeof clockFromForm>[0], f: ClockForm = form()) => {
  const r = clockFromForm(kind, f);
  if (!('spec' in r)) throw new Error(`expected a clock, got: ${r.error}`);
  return r.spec;
};
const error = (kind: Parameters<typeof clockFromForm>[0], f: ClockForm) => {
  const r = clockFromForm(kind, f);
  return 'error' in r ? r.error : null;
};

describe('the kinds offered', () => {
  it('lists no clock first, then the seven kinds', () => {
    expect(SETUP_CLOCK_OPTIONS.map((o) => o.id)).toEqual(['none', 'sudden', 'increment', 'handicap', 'delay', 'bronstein', 'hourglass', 'stage']);
    expect(SETUP_CLOCK_OPTIONS[0].label).toBe('No clock');
  });

  it('makes every default form into a clock the saved-game reader accepts', () => {
    for (const o of SETUP_CLOCK_OPTIONS.slice(1)) {
      const s = spec(o.id);
      expect(s).not.toBeNull();
      expect(sanitizeClockSpec(JSON.parse(JSON.stringify(s)))).toEqual(s);
    }
    expect(spec('none')).toBeNull();
  });
});

describe('increment', () => {
  it('keeps the presets', () => {
    expect(INCREMENT_PRESETS.map((p) => p.id)).toEqual(['1+0', '2+1', '3+2', '5+0', '10+0', '15+10', '30+0']);
    expect(spec('increment', form({ incrementPreset: '2+1' }))).toEqual({ kind: 'increment', base: 120_000, inc: 1000 });
    expect(spec('increment', form({ incrementPreset: '15+10' }))).toEqual({ kind: 'increment', base: 900_000, inc: 10_000 });
  });

  it('names each preset by start time plus 40 increments', () => {
    const speed = Object.fromEntries(INCREMENT_PRESETS.map((p) => [p.id, clockSpeedName(spec('increment', form({ incrementPreset: p.id })) as never)]));
    expect(speed).toEqual({ '1+0': 'Bullet', '2+1': 'Bullet', '3+2': 'Blitz', '5+0': 'Blitz', '10+0': 'Rapid', '15+10': 'Rapid', '30+0': 'Classical' });
  });

  it('turns custom minutes and seconds into a clock', () => {
    const c = (m: string, s: string) => form({ incrementPreset: CUSTOM_PRESET, incrementMinutes: m, incrementSeconds: s });
    expect(spec('increment', c('4', '3'))).toEqual({ kind: 'increment', base: 240_000, inc: 3000 });
    expect(spec('increment', c(' 1 ', '0'))).toEqual({ kind: 'increment', base: 60_000, inc: 0 });
    expect(spec('increment', c('180', '180'))).toEqual({ kind: 'increment', base: 10_800_000, inc: 180_000 });
  });

  it('refuses minutes outside 1 to 180 or not whole, with the same words as before', () => {
    for (const m of ['0', '181', '', 'abc', '2.5', '-3', '1e2']) {
      expect(error('increment', form({ incrementPreset: CUSTOM_PRESET, incrementMinutes: m }))).toBe('Minutes must be a whole number from 1 to 180.');
    }
  });

  it('refuses seconds outside 0 to 180 or not whole', () => {
    for (const s of ['181', '', 'x', '1.5', '-1']) {
      expect(error('increment', form({ incrementPreset: CUSTOM_PRESET, incrementSeconds: s }))).toBe('Seconds added must be a whole number from 0 to 180.');
    }
  });

  it('does not look at the custom fields while a preset is picked', () => {
    expect(error('increment', form({ incrementPreset: '5+0', incrementMinutes: 'junk' }))).toBeNull();
  });
});

describe('the other kinds', () => {
  it('sudden death and hourglass take minutes', () => {
    expect(spec('sudden', form({ suddenMinutes: '7' }))).toEqual({ kind: 'sudden', base: 420_000 });
    expect(spec('hourglass', form({ hourglassMinutes: '2' }))).toEqual({ kind: 'hourglass', base: 120_000 });
    expect(error('sudden', form({ suddenMinutes: '0' }))).toBe('Minutes must be a whole number from 1 to 180.');
    expect(error('hourglass', form({ hourglassMinutes: '181' }))).toBe('Minutes must be a whole number from 1 to 180.');
  });

  it('handicap takes minutes and seconds for each side and names the bad one', () => {
    const f = form({ handicapWMinutes: '10', handicapWSeconds: '0', handicapBMinutes: '3', handicapBSeconds: '5' });
    expect(spec('handicap', f)).toEqual({ kind: 'handicap', w: { base: 600_000, inc: 0 }, b: { base: 180_000, inc: 5000 } });
    expect(error('handicap', { ...f, handicapWMinutes: 'x' })).toBe('White minutes must be a whole number from 1 to 180.');
    expect(error('handicap', { ...f, handicapWSeconds: '181' })).toBe('White seconds added must be a whole number from 0 to 180.');
    expect(error('handicap', { ...f, handicapBMinutes: '' })).toBe('Black minutes must be a whole number from 1 to 180.');
    expect(error('handicap', { ...f, handicapBSeconds: '-1' })).toBe('Black seconds added must be a whole number from 0 to 180.');
  });

  it('simple delay and Bronstein take minutes and delay seconds', () => {
    expect(spec('delay', form({ delayMinutes: '5', delaySeconds: '3' }))).toEqual({ kind: 'delay', base: 300_000, delay: 3000 });
    expect(spec('bronstein', form({ bronsteinMinutes: '5', bronsteinSeconds: '0' }))).toEqual({ kind: 'bronstein', base: 300_000, delay: 0 });
    expect(error('delay', form({ delaySeconds: '181' }))).toBe('Delay seconds must be a whole number from 0 to 180.');
    expect(error('bronstein', form({ bronsteinMinutes: '0' }))).toBe('Minutes must be a whole number from 1 to 180.');
  });
});

describe('stage', () => {
  it('turns the rows into stages, the last one being the rest of the game', () => {
    const f = form({ stageRows: [{ minutes: '90', moves: '40' }, { minutes: '30', moves: '20' }, { minutes: '15', moves: 'ignored' }], stageSeconds: '30' });
    expect(spec('stage', f)).toEqual({
      kind: 'stage',
      stages: [{ time: 5_400_000, moves: 40 }, { time: 1_800_000, moves: 20 }, { time: 900_000, moves: null }],
      inc: 30_000,
    });
  });

  it('names the stage and the field that is wrong', () => {
    const rows = [{ minutes: '90', moves: '40' }, { minutes: '30', moves: '20' }, { minutes: '15', moves: '' }];
    expect(error('stage', form({ stageRows: [{ ...rows[0], minutes: '0' }, rows[1], rows[2]] }))).toBe('Stage 1 minutes must be a whole number from 1 to 180.');
    expect(error('stage', form({ stageRows: [rows[0], { ...rows[1], moves: '0' }, rows[2]] }))).toBe('Stage 2 moves must be a whole number from 1 to 200.');
    expect(error('stage', form({ stageRows: [{ ...rows[0], moves: '201' }, rows[1], rows[2]] }))).toBe('Stage 1 moves must be a whole number from 1 to 200.');
    expect(error('stage', form({ stageRows: [rows[0], rows[1], { ...rows[2], minutes: 'abc' }] }))).toBe('Stage 3 minutes must be a whole number from 1 to 180.');
    expect(error('stage', form({ stageRows: rows, stageSeconds: '181' }))).toBe('Seconds added per move must be a whole number from 0 to 180.');
  });

  it('allows 2 to 5 stages', () => {
    let f = form();
    expect(f.stageRows).toHaveLength(2);
    expect(removeStageRow(f, 0)).toBe(f);
    for (let i = 0; i < 5; i++) f = addStageRow(f);
    expect(f.stageRows).toHaveLength(5);
    // The rest of the game stays last, and what was typed there is kept.
    expect(f.stageRows[4]).toEqual({ minutes: '60', moves: '' });
    expect(error('stage', form({ stageRows: f.stageRows.slice(0, 1) }))).toBe('A stage clock has 2 to 5 stages.');
    expect(clockFromForm('stage', f)).toMatchObject({ spec: { kind: 'stage' } });
    f = removeStageRow(f, 1);
    expect(f.stageRows).toHaveLength(4);
    expect(removeStageRow(f, 99)).toBe(f);
  });

  it('edits one row at a time', () => {
    const f = setStageRow(form(), 1, { minutes: '45' });
    expect(f.stageRows.map((r) => r.minutes)).toEqual(['120', '45']);
  });
});

describe('what is kept for next time', () => {
  it('gives the defaults for anything missing or wrong', () => {
    expect(sanitizeOtbPrefs(null)).toEqual(defaultPrefs());
    expect(sanitizeOtbPrefs('x')).toEqual(defaultPrefs());
    expect(sanitizeOtbPrefs({ variant: 'bughouse', kind: 'nope', board: 7, names: 4, form: [] })).toEqual(defaultPrefs());
  });

  it('round trips every choice', () => {
    const p = {
      variant: 'atomic' as const,
      kind: 'stage' as const,
      form: form({ incrementPreset: CUSTOM_PRESET, incrementMinutes: '9', stageRows: [{ minutes: '50', moves: '30' }, { minutes: '10', moves: '' }], hourglassMinutes: '4' }),
      board: 'still' as const,
      names: { w: 'Ada', b: 'Bo' },
    };
    expect(sanitizeOtbPrefs(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('keeps each board mode', () => {
    for (const board of ['turns', 'still', 'pieces'] as const) expect(sanitizeOtbPrefs({ ...defaultPrefs(), board }).board).toBe(board);
  });

  it('keeps one bad field from spoiling the rest', () => {
    const p = sanitizeOtbPrefs({ variant: 'horde', kind: 'delay', form: { suddenMinutes: 12, delayMinutes: '8', incrementPreset: 'weird', stageRows: [1, 2] }, names: { w: 'z'.repeat(60) } });
    expect(p.variant).toBe('horde');
    expect(p.kind).toBe('delay');
    expect(p.form.delayMinutes).toBe('8');
    expect(p.form.suddenMinutes).toBe(defaultClockForm().suddenMinutes);
    expect(p.form.incrementPreset).toBe(defaultClockForm().incrementPreset);
    expect(p.form.stageRows).toEqual(defaultClockForm().stageRows);
    expect(p.names.w).toHaveLength(20);
    expect(p.names.b).toBe('Black');
  });

  it('turns empty names into White and Black when starting', () => {
    expect(namesFromForm({ w: '  ', b: ' Bo ' })).toEqual({ w: 'White', b: 'Bo' });
  });
});
