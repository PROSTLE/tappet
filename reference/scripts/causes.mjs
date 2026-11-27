// Records linked to an asset, split around the degradation onset.
// before onset -> possible causes, nearest first; after onset -> related reports (symptoms), oldest first.
// Output is a list of hypotheses with their time distance, never a verdict.
export function rankCauses(onsetMs, links, { beforeMs, afterMs }) {
  if (!Number.isFinite(onsetMs)) throw new Error('onset time missing');
  const withDelta = links.filter((l) => Number.isFinite(l.timeMs))
    .map((l) => ({ ...l, hoursBeforeOnset: Math.round(((onsetMs - l.timeMs) / 3.6e6) * 10) / 10 }));
  return {
    possibleCauses: withDelta.filter((l) => l.timeMs <= onsetMs && l.timeMs >= onsetMs - beforeMs)
      .sort((a, b) => a.hoursBeforeOnset - b.hoursBeforeOnset),
    reportedAfterOnset: withDelta.filter((l) => l.timeMs > onsetMs && l.timeMs <= onsetMs + afterMs)
      .sort((a, b) => a.timeMs - b.timeMs),
  };
}
