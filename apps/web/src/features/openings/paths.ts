import type { Side } from './openingLogic.ts';

export function drillPath(name: string, color: Side): string {
  return `/train/openings/drill?${new URLSearchParams({ f: name, c: color }).toString()}`;
}

/** The drill, noting on the lesson that its practice stage was done. */
export function lessonDrillPath(name: string, color: Side, lesson: string): string {
  return `${drillPath(name, color)}&lesson=${lesson}`;
}

export function lessonPath(id: string, stage?: string): string {
  return `/train/openings/learn/${id}${stage ? `?stage=${stage}` : ''}`;
}
