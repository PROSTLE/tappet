"""Reference pipeline for Tappet (FD001 only). Run:
   python3 -I ref_pipeline.py <data_dir> <out_dir>
Everything printed is computed here; nothing is hard-coded except the settings below."""
import sys, json, math, hashlib
import numpy as np, pandas as pd, lightgbm as lgb

DATA, OUT = sys.argv[1], sys.argv[2]
CAP, W, ALPHA, LEAD, SEED = 125, 20, 0.10, 20, 7
COLS = ["unit", "cycle", "op1", "op2", "op3"] + [f"s{i}" for i in range(1, 22)]
P = dict(n_estimators=400, learning_rate=0.05, num_leaves=31, min_child_samples=50,
         subsample=0.8, subsample_freq=1, colsample_bytree=0.8, random_state=SEED,
         n_jobs=1, deterministic=True, force_row_wise=True, verbose=-1)

def sha(p): return hashlib.sha256(open(p, "rb").read()).hexdigest()[:16]
def load(n): return pd.read_csv(f"{DATA}/{n}", sep=r"\s+", header=None, names=COLS)

train, test = load("train_FD001.txt"), load("test_FD001.txt")
rul_true = pd.read_csv(f"{DATA}/RUL_FD001.txt", header=None)[0].to_numpy(float)
print("files", {n: sha(f"{DATA}/{n}") for n in ["train_FD001.txt", "test_FD001.txt", "RUL_FD001.txt"]})
print("rows", len(train), len(test), "units", train.unit.nunique(), test.unit.nunique())

# sensors that vary in TRAIN only (no peeking at test)
SENS = [c for c in COLS[5:] if train[c].std() > 1e-6]
print("sensors kept", len(SENS), SENS)

DECIMALS = 4; SCALE = 10 ** DECIMALS   # every reading is quantised to 4 decimals before any arithmetic

def quantize(v):
    """floor(v * 10^D + 0.5): the same IEEE operations exist in JavaScript, so both sides get the same integer."""
    return np.floor(np.asarray(v, float) * SCALE + 0.5).astype(np.int64)

def features(df):
    """Causal features per unit, for each sensor: last value, mean and least-squares slope over the last W
    cycles (fewer at the start of life). All sums are exact integer sums (readings quantised, time as integer
    offsets from the current cycle) and each feature ends in one or two IEEE divisions, so Python and
    JavaScript produce bit-identical values. A flat window gives a slope of exactly 0."""
    out = []
    for _, g in df.groupby("unit", sort=False):
        t = g["cycle"].to_numpy(np.int64); Q = quantize(g[SENS].to_numpy(float)); n = len(t)
        F = np.zeros((n, 3 * len(SENS)))
        for i in range(n):
            a = max(0, i - W + 1); x = t[a:i + 1] - t[i]; yw = Q[a:i + 1]; m = len(x)
            sy = yw.sum(0)
            mean = (sy / m) / SCALE
            if m >= 2:
                sx, sxx = int(x.sum()), int((x * x).sum()); sxy = (x[:, None] * yw).sum(0)
                num = m * sxy - sx * sy; den = m * sxx - sx * sx
                assert np.abs(num).max() < 2 ** 53 and den < 2 ** 53, "integer range exceeded"
                slope = (num / den) / SCALE
            else:
                slope = np.zeros(len(SENS))
            F[i, 0::3], F[i, 1::3], F[i, 2::3] = Q[i] / SCALE, mean, slope
        d = pd.DataFrame(F, columns=[c for s in SENS for c in (s, s + "_mean", s + "_slope")])
        d.insert(0, "cycle", g["cycle"].to_numpy()); d.insert(0, "unit", g["unit"].to_numpy())
        out.append(d)
    return pd.concat(out, ignore_index=True)

Ftr, Fte = features(train), features(test)
FEATS = [c for c in Ftr.columns if c not in ("unit", "cycle")]
life = train.groupby("unit")["cycle"].max()
Ftr["rul"] = np.minimum(Ftr["unit"].map(life).to_numpy() - Ftr["cycle"].to_numpy(), CAP).astype(float)
print("features", len(FEATS))

def fit(df, objective="regression", alpha=None):
    p = dict(P, objective=objective)
    if alpha is not None: p["alpha"] = alpha
    return lgb.LGBMRegressor(**p).fit(df[FEATS], df["rul"])

def conformal_q(scores, alpha):
    """Split-conformal quantile: the ceil((n+1)(1-alpha))-th smallest score."""
    s = np.sort(np.asarray(scores, float)); n = len(s)
    k = math.ceil((n + 1) * (1 - alpha))
    return float("inf") if k > n else float(s[k - 1])

# ---------- A. official test set, evaluated at each test unit's last cycle ----------
rng = np.random.default_rng(SEED)
units = rng.permutation(train.unit.unique())
tr_u, cal_u = units[:80], units[80:]
TR, CAL = Ftr[Ftr.unit.isin(tr_u)], Ftr[Ftr.unit.isin(cal_u)]
m_mean, m_lo, m_hi = fit(TR), fit(TR, "quantile", ALPHA / 2), fit(TR, "quantile", 1 - ALPHA / 2)

last = Fte.groupby("unit", sort=False).tail(1)
y = np.minimum(rul_true, CAP)
pm, plo, phi = (m.predict(last[FEATS]) for m in (m_mean, m_lo, m_hi))
d = pm - y
rmse = float(np.sqrt(np.mean(d ** 2)))
score = float(np.sum(np.where(d < 0, np.exp(-d / 13) - 1, np.exp(d / 10) - 1)))
print(f"A. test last-cycle: RMSE={rmse:.2f}  PHM08 score={score:.0f}  (labels capped at {CAP})")

cal_abs = np.abs(CAL["rul"].to_numpy() - m_mean.predict(CAL[FEATS]))
q_abs = conformal_q(cal_abs, ALPHA)
cal_cqr = np.maximum(m_lo.predict(CAL[FEATS]) - CAL["rul"].to_numpy(), CAL["rul"].to_numpy() - m_hi.predict(CAL[FEATS]))
q_cqr = conformal_q(cal_cqr, ALPHA)
def cov(lo, hi, mask=None):
    m = np.ones(len(y), bool) if mask is None else mask
    return float(np.mean((y[m] >= lo[m]) & (y[m] <= hi[m]))), float(np.mean((hi - lo)[m])), int(m.sum())
print("   split conformal: q=%.2f  coverage=%.3f  mean width=%.1f  n=%d" % ((q_abs,) + cov(pm - q_abs, pm + q_abs)))
print("   CQR            : Q=%.2f  coverage=%.3f  mean width=%.1f  n=%d" % ((q_cqr,) + cov(plo - q_cqr, phi + q_cqr)))
near = y <= 50
print("   near failure (true RUL<=50): split cov=%.3f width=%.1f n=%d | CQR cov=%.3f width=%.1f n=%d"
      % (cov(pm - q_abs, pm + q_abs, near) + cov(plo - q_cqr, phi + q_cqr, near)))
print("   raw quantile models without conformal: coverage=%.3f" % cov(plo, phi)[0])

# ---------- B. policy simulation, 5 folds over the 100 run-to-failure units ----------
folds = np.array_split(rng.permutation(train.unit.unique()), 5)
res = {k: [] for k in ["tappet_lower_bound", "point_no_interval", "fixed_interval", "one_sensor_threshold"]}
# pick the single sensor most correlated with RUL (training data only, per fold)
for k in range(5):
    te_u, ca_u = folds[k], folds[(k + 1) % 5]
    tr_u2 = np.concatenate([folds[j] for j in range(5) if j not in (k, (k + 1) % 5)])
    TR2, CA2, TE2 = (Ftr[Ftr.unit.isin(u)] for u in (tr_u2, ca_u, te_u))
    mm, ml, mh = fit(TR2), fit(TR2, "quantile", ALPHA / 2), fit(TR2, "quantile", 1 - ALPHA / 2)
    Q = conformal_q(np.maximum(ml.predict(CA2[FEATS]) - CA2["rul"], CA2["rul"] - mh.predict(CA2[FEATS])), ALPHA)
    lives_tr = life.loc[tr_u2].to_numpy()
    N_fixed = int(lives_tr.min()) - LEAD                      # never late on the training units
    corr = {s: abs(np.corrcoef(TR2[s + "_mean"], TR2["rul"])[0, 1]) for s in SENS}
    best = max(corr, key=corr.get)
    sign = np.sign(np.corrcoef(TR2[best + "_mean"], TR2["rul"])[0, 1])  # +1: sensor falls as RUL falls
    hv = lambda df: (-sign) * df[best + "_mean"].to_numpy()             # higher = worse
    # threshold = lowest health value seen at exactly LEAD cycles before failure on training units
    at_lead = TR2[(TR2["unit"].map(life) - TR2["cycle"]) == LEAD]
    thr = float(hv(at_lead).min())
    for u, g in TE2.groupby("unit", sort=False):
        T = int(life.loc[u]); cyc = g["cycle"].to_numpy()
        lower = ml.predict(g[FEATS]) - Q; point = mm.predict(g[FEATS]); h = hv(g)
        def first(mask):
            i = np.argmax(mask) if mask.any() else None
            return None if i is None else int(cyc[i])
        alerts = {"tappet_lower_bound": first(lower <= LEAD), "point_no_interval": first(point <= LEAD),
                  "fixed_interval": N_fixed if N_fixed <= T else None, "one_sensor_threshold": first((h >= thr) & (cyc > W))}
        for name, ta in alerts.items():
            res[name].append(None if ta is None else T - ta)   # cycles left when the alert fired

print(f"B. policy simulation on {sum(len(f) for f in folds)} held-out run-to-failure units, lead time {LEAD} cycles")
table = {}
for name, r in res.items():
    left = np.array([np.nan if v is None else v for v in r], float)
    late = np.isnan(left) | (left < LEAD)
    waste = left[~late] - LEAD
    table[name] = dict(late=int(late.sum()), units=len(left), mean_wasted=round(float(waste.mean()), 1) if len(waste) else None,
                       median_wasted=round(float(np.median(waste)), 1) if len(waste) else None)
    print(f"   {name:22s} late={table[name]['late']:3d}/{len(left)}  mean wasted life={table[name]['mean_wasted']}  median={table[name]['median_wasted']}")
print("   mean unit life:", round(float(life.mean()), 1), " min:", int(life.min()), " max:", int(life.max()))

# ---------- C. export for the JavaScript walker + parity inputs ----------
def dump(m): return m.booster_.dump_model()
model = {"feature_names": FEATS, "sensors": SENS, "sensor_columns": [COLS.index(s) for s in SENS], "cap": CAP, "window": W, "decimals": DECIMALS, "alpha": ALPHA, "cqr_Q": q_cqr,
         "trained_on_units": int(len(tr_u)), "calibrated_on_units": int(len(cal_u)),
         "data_sha256_16": {n: sha(f"{DATA}/{n}") for n in ["train_FD001.txt", "test_FD001.txt", "RUL_FD001.txt"]},
         "models": {"mean": dump(m_mean), "q_lo": dump(m_lo), "q_hi": dump(m_hi)}}
json.dump(model, open(f"{OUT}/model.json", "w"))
X = Fte[FEATS].to_numpy()
json.dump({"X": X.tolist(), "mean": m_mean.predict(Fte[FEATS]).tolist(), "q_lo": m_lo.predict(Fte[FEATS]).tolist(),
           "q_hi": m_hi.predict(Fte[FEATS]).tolist()}, open(f"{OUT}/parity.json", "w"))
cov_cqr, width_cqr, _ = cov(plo - q_cqr, phi + q_cqr)
json.dump({"rmse": rmse, "phm08": score, "q_abs": q_abs, "q_cqr": q_cqr, "coverage_cqr": cov_cqr, "width_cqr": width_cqr, "policy": table}, open(f"{OUT}/metrics.json", "w"), indent=1)
print("C. exported model.json and parity.json rows:", len(X))

# ---------- D. CUSUM test vector ----------
def cusum(z, k, h):
    s, start, path = 0.0, 0, []
    for i, v in enumerate(z):
        if s == 0.0: start = i
        s = max(0.0, s + (v - k)); path.append(round(s, 4))
        if s > h: return {"alarm_index": i, "onset_index": start, "S": path}
    return {"alarm_index": None, "onset_index": None, "S": path}
z = [0.0, 0.2, -0.1, 0.3, 1.2, 1.5, 0.9, 2.1, 1.8, 2.5]
print("D. CUSUM k=0.5 h=4 on", z, "->", cusum(z, 0.5, 4.0))
print("   conformal_q([1..10], 0.1) =", conformal_q(list(range(1, 11)), 0.1), " conformal_q([1..9],0.1) =", conformal_q(list(range(1, 10)), 0.1))
