// Pure JavaScript walker for the compact tree format. No dependencies, so it runs inside a Forge function.
export function predictOne(trees, x) {
  let sum = 0;
  for (const tr of trees) {
    let i = 0;
    while (tr.f[i] >= 0) {
      const xv = x[tr.f[i]];
      if (typeof xv !== 'number' || Number.isNaN(xv)) throw new Error(`feature ${tr.f[i]} is missing or not a number`);
      i = xv <= tr.t[i] ? tr.l[i] : tr.r[i];
    }
    sum += tr.v[i];
  }
  return sum;
}

// Remaining useful life with a conformalised interval. Never returns a value it did not compute.
export function predictRul(model, x) {
  if (x.length !== model.feature_names.length) throw new Error(`expected ${model.feature_names.length} features, got ${x.length}`);
  const point = predictOne(model.models.mean, x);
  const lower = predictOne(model.models.q_lo, x) - model.cqr_Q;
  const upper = predictOne(model.models.q_hi, x) + model.cqr_Q;
  return { point, lower, upper };
}
