// Every number an LLM writes must exist in the data it was given. Otherwise the text is rejected, not shown.
// allowed: numbers taken from stored rows (prediction, proposal, asset attributes). tolerance covers display rounding.
export function unsupportedNumbers(text, allowed, tolerance = 0.05) {
  const found = (text.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  return found.filter((n) => !allowed.some((a) => Math.abs(a - n) <= Math.max(tolerance, Math.abs(a) * 1e-9) ||
    Math.abs(Math.round(a) - n) === 0 || Math.abs(Math.round(a * 10) / 10 - n) < 1e-9));
}
