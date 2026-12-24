import { describe, expect, it } from 'vitest';
import { navIndex, phoneTabIndex, viewKey, isPlayPath } from './routeView.ts';

describe('viewKey', () => {
  it('gives each section its own view', () => {
    expect(viewKey('/')).toBe('home');
    expect(viewKey('/puzzles')).toBe('puzzles');
    expect(viewKey('/rush')).not.toBe(viewKey('/battle'));
  });

  it('changes when a section opens a sub-page', () => {
    expect(viewKey('/train/woodpecker')).not.toBe(viewKey('/train'));
    expect(viewKey('/rush/play/3min')).not.toBe(viewKey('/rush'));
    expect(viewKey('/train/woodpecker/abc')).not.toBe(viewKey('/train/woodpecker'));
    expect(viewKey('/train/woodpecker/abc/play')).not.toBe(viewKey('/train/woodpecker/abc'));
    expect(viewKey('/coach/week')).not.toBe(viewKey('/coach/progress'));
    expect(viewKey('/analysis/insights')).not.toBe(viewKey('/analysis'));
    expect(viewKey('/analysis/openings')).not.toBe(viewKey('/analysis'));
  });

  it('stays the same when only a parameter changes', () => {
    expect(viewKey('/daily/2026-11-20')).toBe(viewKey('/daily'));
    expect(viewKey('/daily/2026-11-20')).toBe(viewKey('/daily/2026-11-21'));
    expect(viewKey('/analysis/lichess-abc')).toBe(viewKey('/analysis/chesscom-123'));
    expect(viewKey('/train/vision/find')).toBe(viewKey('/train/vision/name'));
    expect(viewKey('/train/woodpecker/a/play')).toBe(viewKey('/train/woodpecker/b/play'));
    expect(viewKey('/rush/play/3min')).toBe(viewKey('/rush/play/5min'));
  });

  it('ignores a trailing slash', () => {
    expect(viewKey('/train/')).toBe(viewKey('/train'));
  });
});

describe('navIndex', () => {
  const items = [{ to: '/', end: true }, { to: '/puzzles' }, { to: '/train' }, { to: '/analysis' }];

  it('matches the section and its sub-pages', () => {
    expect(navIndex('/', items)).toBe(0);
    expect(navIndex('/puzzles', items)).toBe(1);
    expect(navIndex('/train/woodpecker/abc', items)).toBe(2);
    expect(navIndex('/analysis/insights', items)).toBe(3);
    expect(navIndex('/analysis/openings', items)).toBe(3);
  });

  it('does not match on a shared prefix or for pages outside the nav', () => {
    expect(navIndex('/trainer', items)).toBe(-1);
    expect(navIndex('/coach', items)).toBe(-1);
    expect(navIndex('/settings', items)).toBe(-1);
  });
});

describe('phoneTabIndex', () => {
  it('maps the four direct tabs and their sub-pages', () => {
    expect(phoneTabIndex('/')).toBe(0);
    expect(phoneTabIndex('/puzzles')).toBe(1);
    expect(phoneTabIndex('/analysis')).toBe(2);
    expect(phoneTabIndex('/analysis/insights')).toBe(2);
    expect(phoneTabIndex('/analysis/openings')).toBe(2);
    expect(phoneTabIndex('/analysis/abc')).toBe(2);
    expect(phoneTabIndex('/battle')).toBe(3);
  });

  it('puts Train, Daily, Rush, Custom, Coach, Stats and Settings under More', () => {
    for (const p of ['/daily', '/daily/2026-11-20', '/rush', '/rush/play/3min', '/custom', '/train', '/train/woodpecker/abc', '/train/mistakes', '/coach', '/coach/abc', '/stats', '/stats/x', '/settings', '/settings/backup']) {
      expect(phoneTabIndex(p)).toBe(4);
    }
  });

  it('puts Play and the offline pages under More', () => {
    for (const p of ['/play', '/play/bot', '/legacy', '/legacy/computer', '/legacy/otb']) expect(phoneTabIndex(p)).toBe(4);
  });

  it('knows which pages belong to Play', () => {
    for (const p of ['/play', '/play/bot', '/legacy', '/legacy/otb']) expect(isPlayPath(p)).toBe(true);
    for (const p of ['/', '/puzzles', '/playx', '/legacyx', '/train/games/play']) expect(isPlayPath(p)).toBe(false);
  });

  it('replays the entrance between the Play hub and the bot page', () => {
    expect(viewKey('/play/bot')).not.toBe(viewKey('/play'));
  });

  it('has no tab for shared prefixes', () => {
    expect(phoneTabIndex('/coachx')).toBe(-1);
    expect(phoneTabIndex('/settingsx')).toBe(-1);
    expect(phoneTabIndex('/dailyx')).toBe(-1);
  });
});
