// The few places the screen turns a number or a key into words.

/** A rough, human phrase for a wait measured in days. */
export function dueIn(daysAhead: number): string {
  const hours = daysAhead * 24;
  if (hours < 1) return "within the hour";
  if (hours < 1.5) return "in about an hour";
  if (hours < 20) return `in about ${Math.round(hours)} hours`;
  if (daysAhead < 1.5) return "in about a day";
  if (daysAhead < 13.5) return `in about ${Math.round(daysAhead)} days`;
  if (daysAhead < 56) return `in about ${Math.round(daysAhead / 7)} weeks`;
  return `in about ${Math.round(daysAhead / 30)} months`;
}

/** The place of the option a digit key picks, from 0, among `count` options. */
export function choiceForKey(key: string, count: number): number | null {
  const index = key.length === 1 && key >= "1" && key <= "9" ? Number(key) - 1 : -1;
  return index >= 0 && index < count ? index : null;
}

export function modifierLabel(): string {
  return /mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘" : "Ctrl";
}
