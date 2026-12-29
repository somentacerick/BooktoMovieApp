/** Lowercase, no accents or punctuation, no leading article. Keeps every alphabet. */
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(the|an|a) (?=.)/, '');
}

export function sameTitle(a: string, b: string): boolean {
  const left = normalize(a);
  return left !== '' && left === normalize(b);
}

/**
 * True for "J.K. Rowling" / "J. K. Rowling", "Liu Cixin" / "Cixin Liu" and
 * "Philip Dick" / "Philip K. Dick", but not for two people sharing a surname.
 */
export function sameAuthor(a: string, b: string): boolean {
  const left = nameParts(a);
  const right = nameParts(b);
  if (!left.length || !right.length) return false;
  if (left.join('') === right.join('')) return true;
  if ([...left].sort().join(' ') === [...right].sort().join(' ')) return true;
  if (left.length < 2 || right.length < 2) return false;
  if (left.at(-1) !== right.at(-1)) return false;
  const [first, second] = [left[0]!, right[0]!];
  return first === second || ((first.length === 1 || second.length === 1) && first[0] === second[0]);
}

const nameParts = (name: string) => normalize(name).split(' ').filter((part) => part && !['jr', 'sr', 'dr'].includes(part));

export function anySameAuthor(left: string[], right: string[]): boolean {
  return left.some((a) => right.some((b) => sameAuthor(a, b)));
}
