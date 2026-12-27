/** "/" focuses library search and is consumed by the shortcut. Keep the
 * optional prefix for pasted commands and a search field already in focus.
 * null is ordinary search; '' opens Buddy without sending anything. */
export function parseHeySearch(input: string): string | null {
  const match = input.trim().match(/^\/?hey(?:\s+([\s\S]*))?$/i);
  return match ? (match[1] ?? '').trim() : null;
}
