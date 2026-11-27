// Every reading becomes an exact integer before any arithmetic, so JavaScript and the Python oracle agree bit for bit.
export function quantize(v, decimals) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`reading is not a finite number: ${v}`);
  if (!Number.isInteger(decimals) || decimals < 0) throw new Error(`decimals must be a non-negative integer: ${decimals}`);
  return Math.floor(v * 10 ** decimals + 0.5);
}
