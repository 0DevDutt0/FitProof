/**
 * Makes spacing and quote marks comparable. `positions[i]` is where character
 * `i` of the simplified text sits in the original.
 */
function simplify(original: string) {
  let text = "";
  const positions: number[] = [];
  for (let i = 0; i < original.length; i++) {
    let char = original.charAt(i);
    if (/\s/.test(char)) {
      if (text.endsWith(" ")) continue;
      char = " ";
    } else if (/[‘’]/.test(char)) {
      char = "'";
    } else if (/[“”]/.test(char)) {
      char = '"';
    }
    text += char;
    positions.push(i);
  }
  return { text, positions };
}

/** True when cutting `text` at `index` would split a word, number, C++ or C#. */
function splitsWord(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 2), index);
  const after = text.slice(index, index + 2);
  if (/[\p{L}\p{M}\p{N}_]$/u.test(before)) {
    if (/^(?:[\p{L}\p{M}\p{N}_#]|\+\+)/u.test(after)) return true;
  }
  // The decimal point or thousands comma in 1.5 and 10,000.
  return (
    (/\d$/.test(before) && /^[.,]\d/.test(after)) ||
    (/\d[.,]$/.test(before) && /^\d/.test(after))
  );
}

/**
 * Finds `quote` in `source` as whole words and returns the source's own text,
 * or null if it is not there. Only spacing and curly quote marks may differ.
 */
export function findQuote(source: string, quote: string): string | null {
  const wanted = simplify(quote.trim()).text;
  if (!/[\p{L}\p{N}]/u.test(wanted)) return null;

  const { text, positions } = simplify(source);
  let start = text.indexOf(wanted);
  while (start !== -1) {
    const end = start + wanted.length;
    if (!splitsWord(text, start) && !splitsWord(text, end)) {
      return source.slice(positions[start], positions[end - 1]! + 1);
    }
    start = text.indexOf(wanted, start + 1);
  }
  return null;
}
