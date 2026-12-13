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

// The place of the option a key picks, from 0. Position wins over an option whose text is
// that digit, so the printed number is the contract. A one-character option still answers
// to itself, so F, G, and B do not need the number.
export function choiceForKey(key: string, options: readonly string[]): number | null {
  if (key.length !== 1) return null;
  const index = key >= "1" && key <= "9" ? Number(key) - 1 : -1;
  if (index >= 0 && index < options.length) return index;
  const letter = key.toLowerCase();
  const matches = options.flatMap((option, n) => (option.trim().toLowerCase() === letter ? [n] : []));
  return matches.length === 1 ? matches[0] : null;
}

export function modifierLabel(): string {
  return /mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘" : "Ctrl";
}
