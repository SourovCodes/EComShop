// Turns stored punycode domains ("xn--mnchen-3ya.ch") back into what people
// typed ("münchen.ch") for display. Decoding follows RFC 3492.

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;
const MAX_CODE_POINT = 0x10ffff;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  delta = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  let k = 0;
  while (delta > ((BASE - T_MIN) * T_MAX) >> 1) {
    delta = Math.floor(delta / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * delta) / (delta + SKEW));
}

/** "a"-"z" → 0-25, "0"-"9" → 26-35; anything else is invalid (BASE). */
function digitOf(code: number): number {
  if (code >= 48 && code <= 57) return code - 22;
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 97;
  return BASE;
}

/** Decodes one label without its "xn--" prefix, or returns null if invalid. */
function decodeLabel(input: string): string | null {
  const output: number[] = [];
  const lastDash = input.lastIndexOf('-');
  for (let j = 0; j < lastDash; j++) {
    const code = input.charCodeAt(j);
    if (code >= 0x80) return null;
    output.push(code);
  }

  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let index = lastDash > 0 ? lastDash + 1 : 0; index < input.length;) {
    const oldI = i;
    let weight = 1;
    for (let k = BASE; ; k += BASE) {
      if (index >= input.length) return null;
      const digit = digitOf(input.charCodeAt(index++));
      if (digit >= BASE) return null;
      i += digit * weight;
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < t) break;
      weight *= BASE - t;
    }
    const length = output.length + 1;
    bias = adapt(i - oldI, length, oldI === 0);
    n += Math.floor(i / length);
    if (n > MAX_CODE_POINT) return null;
    i %= length;
    output.splice(i, 0, n);
    i++;
  }
  return String.fromCodePoint(...output);
}

/**
 * Shows a stored domain the way people write it: "xn--bcher-shop-9db.ch"
 * becomes "bücher-shop.ch". Labels that aren't valid punycode stay as is.
 */
export function displayDomain(domain: string): string;
export function displayDomain(domain: string | null): string | null;
export function displayDomain(domain: string | null): string | null {
  if (domain === null) return null;
  return domain
    .split('.')
    .map((label) =>
      label.startsWith('xn--') ? (decodeLabel(label.slice(4)) ?? label) : label,
    )
    .join('.');
}
