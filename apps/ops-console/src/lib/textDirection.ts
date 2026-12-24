/**
 * The direction to show a text in, by its own language: a chat has messages in both.
 *
 * Not HTML's dir="auto", which looks only at the first letter: an Arabic answer often starts
 * with a Latin name ("PayOps هي…"). Arabic text about payments is full of Latin names, so a
 * third of Arabic letters is enough; code is left out, because it is always Latin.
 *
 * @param text Plain text or Markdown.
 * @returns undefined for a text without letters: it follows the page.
 */
export function getTextDirection(text: string): 'ltr' | 'rtl' | undefined {
  // Fenced blocks (also one still being streamed, without its end), then inline code.
  const prose = text.replace(/```[\s\S]*?(?:```|$)/g, '').replace(/`[^`\n]*`/g, '');
  const letters = prose.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) {
    return undefined;
  }
  const arabic = prose.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  return arabic / letters >= 1 / 3 ? 'rtl' : 'ltr';
}
