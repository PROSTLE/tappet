"""Policy trade-off curve for Engine Life (oracle side). Run:
   python3 -I policy_curve.py <data_dir> <out_dir>
Runs ref_pipeline.py unchanged (same folds, same deterministic models), then sweeps one setting per policy:
  tappet_lower_bound  alert when lower bound <= LEAD + margin        (margin 0..60)
  point_no_interval   alert when point estimate <= LEAD + margin     (margin 0..60)
  fixed_interval      alert at cycle (min training life - LEAD) + shift (shift -40..60)
  one_sensor_threshold threshold = p-th percentile of the health value seen LEAD cycles before failure (p 0..100)
Setting 0 of every sweep is the policy in ref_pipeline.py; the script asserts it reproduces metrics.json exactly.
Every number written is computed here."""
import sys, os, json, runpy
import numpy as np

DATA, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = [os.path.join(HERE, "ref_pipeline.py"), DATA, OUT]
g = runpy.run_path(sys.argv[0], run_name="ref_pipeline")
Ftr, FEATS, SENS, life, folds, fit, conformal_q = (g[k] for k in ("Ftr", "FEATS", "SENS", "life", "folds", "fit", "conformal_q"))
LEAD, ALPHA, W, table = g["LEAD"], g["ALPHA"], g["W"], g["table"]

MARGINS = list(range(0, 61, 2))
SHIFTS = list(range(-40, 61, 5))
PCTS = list(range(0, 101, 5))

traces = []          # one entry per held-out unit
for k in range(5):
    te_u, ca_u = folds[k], folds[(k + 1) % 5]
    tr_u2 = np.concatenate([folds[j] for j in range(5) if j not in (k, (k + 1) % 5)])
    TR2, CA2, TE2 = (Ftr[Ftr.unit.isin(u)] for u in (tr_u2, ca_u, te_u))
    mm, ml, mh = fit(TR2), fit(TR2, "quantile", ALPHA / 2), fit(TR2, "quantile", 1 - ALPHA / 2)
    Q = conformal_q(np.maximum(ml.predict(CA2[FEATS]) - CA2["rul"], CA2["rul"] - mh.predict(CA2[FEATS])), ALPHA)
    min_life = int(life.loc[tr_u2].min())
    corr = {s: abs(np.corrcoef(TR2[s + "_mean"], TR2["rul"])[0, 1]) for s in SENS}
    best = max(corr, key=corr.get)
    sign = np.sign(np.corrcoef(TR2[best + "_mean"], TR2["rul"])[0, 1])
    hv = lambda df: (-sign) * df[best + "_mean"].to_numpy()
    at_lead = hv(TR2[(TR2["unit"].map(life) - TR2["cycle"]) == LEAD])
    thr = {p: float(np.percentile(at_lead, p)) for p in PCTS}
    assert thr[0] == float(at_lead.min())
    for u, gu in TE2.groupby("unit", sort=False):
        traces.append(dict(T=int(life.loc[u]), cyc=gu["cycle"].to_numpy(), lower=ml.predict(gu[FEATS]) - Q,
                           point=mm.predict(gu[FEATS]), h=hv(gu), thr=thr, min_life=min_life))

def first(cyc, mask):
    return int(cyc[np.argmax(mask)]) if mask.any() else None

def summarise(alert_cycles):
    left = np.array([np.nan if a is None else t["T"] - a for a, t in zip(alert_cycles, traces)], float)
    late = np.isnan(left) | (left < LEAD)
    waste = left[~late] - LEAD
    return dict(late=int(late.sum()), units=len(left),
                mean_wasted=round(float(waste.mean()), 1) if len(waste) else None,
                median_wasted=round(float(np.median(waste)), 1) if len(waste) else None)

def fixed_at(t, s):
    n = t["min_life"] - LEAD + s
    return n if n <= t["T"] else None

curve = {
    "tappet_lower_bound": [dict(margin=m, **summarise([first(t["cyc"], t["lower"] <= LEAD + m) for t in traces])) for m in MARGINS],
    "point_no_interval": [dict(margin=m, **summarise([first(t["cyc"], t["point"] <= LEAD + m) for t in traces])) for m in MARGINS],
    "fixed_interval": [dict(shift=s, **summarise([fixed_at(t, s) for t in traces])) for s in SHIFTS],
    "one_sensor_threshold": [dict(percentile=p, **summarise([first(t["cyc"], (t["h"] >= t["thr"][p]) & (t["cyc"] > W)) for t in traces])) for p in PCTS],
}

# self-check: setting 0 of each sweep must equal the published policy table
for name, rows in curve.items():
    base = next(r for r in rows if r.get("margin", r.get("shift", r.get("percentile"))) == 0)
    want = table[name]
    got = {k: base[k] for k in want}
    assert got == want, f"{name}: curve base {got} != metrics {want}"

json.dump({"lead_cycles": LEAD, "units": len(traces), "alpha": ALPHA,
           "note": "5-fold held-out run-to-failure units of NASA C-MAPSS FD001 (simulated). late = alert missing or fewer than lead_cycles left; wasted = cycles left beyond lead_cycles.",
           "curve": curve}, open(f"{OUT}/policy_curve.json", "w"), indent=1)
print("policy curve: self-check against metrics.json OK; units", len(traces))
for name, rows in curve.items():
    print(" ", name, [(r.get("margin", r.get("shift", r.get("percentile"))), r["late"], r["mean_wasted"]) for r in rows[::4]])
