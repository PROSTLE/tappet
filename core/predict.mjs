// Walks the compact tree export (reference/scripts/export_compact.py). No dependencies.
function walk(trees, x) {
  let sum = 0;
  for (const tr of trees) {
    let i = 0;
    while (tr.f[i] >= 0) i = x[tr.f[i]] <= tr.t[i] ? tr.l[i] : tr.r[i];
    sum += tr.v[i];
  }
  return sum;
}

// Remaining life: point estimate plus a conformalised (CQR) 90% interval.
export function predictLife(model, x) {
  if (!model || !model.models || !Array.isArray(model.feature_names)) throw new Error('model is missing or malformed');
  const { mean, q_lo, q_hi } = model.models;
  if (!Array.isArray(mean) || !Array.isArray(q_lo) || !Array.isArray(q_hi)) throw new Error('model is missing mean/q_lo/q_hi trees');
  if (typeof model.cqr_Q !== 'number' || !Number.isFinite(model.cqr_Q)) throw new Error('model.cqr_Q missing');
  if (!Array.isArray(x) || x.length !== model.feature_names.length) throw new Error(`expected ${model.feature_names.length} features, got ${x && x.length}`);
  for (let i = 0; i < x.length; i++) {
    if (typeof x[i] !== 'number' || !Number.isFinite(x[i])) throw new Error(`feature ${i} (${model.feature_names[i]}) is not a finite number`);
  }
  return { point: walk(mean, x), lower: walk(q_lo, x) - model.cqr_Q, upper: walk(q_hi, x) + model.cqr_Q };
}
