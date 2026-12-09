/**
 * "Report a problem": a plain-text report of the app version and the device, which the player sends to whoever helps
 * them (the app itself sends nothing). Pure, no DOM: Settings passes in what it reads from the browser.
 */

/** Chrome's user-agent client hints (navigator.userAgentData), asked for ahead of time since they come back async. */
export interface UaHints {
  platformVersion?: string;
  model?: string;
}

export interface ReportInfo {
  build: string;
  at: Date;
  userAgent: string;
  maxTouchPoints: number;
  hints?: UaHints;
  /** Opened from the home screen (display-mode: standalone). */
  installed: boolean;
  screen: { width: number; height: number };
  online: boolean;
  /** The battle connection's status ('online', 'offline', 'waking', …). */
  server: string;
}

/** iPhone, iPad, Android, Mac, Windows… with the OS version where the browser tells it. */
export function deviceLabel(ua: string, maxTouchPoints: number, hints: UaHints = {}): string {
  const ios = /iPhone OS (\d+)_(\d+)/.exec(ua);
  if (/iPhone/.test(ua)) return ios ? `iPhone (iOS ${ios[1]}.${ios[2]})` : 'iPhone';
  // iPads ask for desktop pages and say "Macintosh", but have a touch screen.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'iPad';
  const android = /Android (\d+(?:\.\d+)?)/.exec(ua);
  if (android) {
    // Chrome reports every Android phone as "Android 10; K" now: the client hints carry the real version and model.
    const version = hints.platformVersion ? hints.platformVersion.split('.')[0] : android[1];
    return hints.model ? `Android ${version} (${hints.model})` : `Android ${version}`;
  }
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Unknown device';
}

const IN_APP: [RegExp, string][] = [
  [/Instagram/, 'Instagram'],
  [/FBAN|FBAV/, 'Facebook'],
  [/Snapchat/, 'Snapchat'],
  [/TikTok|musical_ly/, 'TikTok'],
  [/\bLine\//, 'LINE'],
  [/WhatsApp/, 'WhatsApp'],
];

/** The browser, or the app whose built-in browser opened the page (those keep their own storage). */
export function browserLabel(ua: string): string {
  for (const [re, name] of IN_APP) if (re.test(ua)) return `${name} in-app browser`;
  if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
  if (/Edg(A|iOS)?\//.test(ua)) return 'Edge';
  if (/FxiOS|Firefox\//.test(ua)) return 'Firefox';
  if (/CriOS/.test(ua)) return 'Chrome';
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome) return `Chrome ${chrome[1]}`;
  if (/Safari/.test(ua)) return 'Safari';
  return 'Unknown browser';
}

const two = (n: number) => String(n).padStart(2, '0');

export function problemReport(i: ReportInfo): string {
  const time = `${i.at.getFullYear()}-${two(i.at.getMonth() + 1)}-${two(i.at.getDate())} ${two(i.at.getHours())}:${two(i.at.getMinutes())}`;
  return [
    'Knightfall problem report',
    '',
    'What happened:',
    '',
    '',
    '---',
    `Version: ${i.build}`,
    `Time: ${time}`,
    `Device: ${deviceLabel(i.userAgent, i.maxTouchPoints, i.hints)} · ${browserLabel(i.userAgent)} · ${i.installed ? 'installed app' : 'browser tab'}`,
    `Screen: ${i.screen.width}×${i.screen.height}`,
    `Internet: ${i.online ? 'online' : 'offline'} · battle server ${i.server}`,
    `Browser: ${i.userAgent}`,
  ].join('\n');
}
