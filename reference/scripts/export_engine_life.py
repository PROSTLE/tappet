"""Export the FD001 test engines for the Engine Life replay (oracle side). Run:
   python3 -I export_engine_life.py <data_dir> <model.compact.json> <out.json>
Writes raw readings for the model's sensors only, exactly as they appear in the NASA text files
(the core quantises them), plus the true remaining life at each engine's last recorded cycle.
NASA C-MAPSS is a simulated benchmark; the output says so."""
import sys, json, hashlib
from decimal import Decimal

DATA, MODEL, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
model = json.load(open(MODEL))
cols = model["sensor_columns"]            # 0-based column indices in the NASA files

def sha(p): return hashlib.sha256(open(p, "rb").read()).hexdigest()[:16]
def num(tok):
    d = Decimal(tok)                      # keep the file's text value; no float round-trip surprises
    return int(d) if d == d.to_integral_value() and "." not in tok else float(tok)

units = {}
for line in open(f"{DATA}/test_FD001.txt"):
    tok = line.split()
    if not tok: continue
    u, c = int(tok[0]), int(tok[1])
    units.setdefault(u, {"unit": u, "cycles": [], "values": []})
    units[u]["cycles"].append(c)
    units[u]["values"].append([num(tok[i]) for i in cols])

rul = [int(x) for x in open(f"{DATA}/RUL_FD001.txt").read().split()]
assert len(rul) == len(units), (len(rul), len(units))
out = []
for u in sorted(units):
    e = units[u]
    assert e["cycles"] == list(range(1, len(e["cycles"]) + 1)), f"unit {u} cycles not contiguous"
    e["rul_at_last"] = rul[u - 1]
    out.append(e)

json.dump({"source": "NASA C-MAPSS FD001 test set (simulated turbofan benchmark)",
           "sha256_16": {n: sha(f"{DATA}/{n}") for n in ("test_FD001.txt", "RUL_FD001.txt")},
           "sensors": model["sensors"], "cap": model["cap"],
           "note": "values are raw readings in model.sensors order; true remaining life at cycle c = rul_at_last + (last cycle - c)",
           "units": out}, open(OUT, "w"), separators=(",", ":"))
print("engine-life data:", len(out), "units,", sum(len(e["cycles"]) for e in out), "rows ->", OUT)
