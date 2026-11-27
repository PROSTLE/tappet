"""Convert LightGBM dump_model() JSON into flat arrays for a JavaScript tree walker.
   python3 -I export_compact.py <out_dir>
Refuses to export anything the walker does not implement."""
import sys, json
OUT = sys.argv[1]
src = json.load(open(f"{OUT}/model.json"))

def flatten(tree):
    f, t, l, r, v = [], [], [], [], []
    def add(node):
        i = len(f); f.append(-1); t.append(0.0); l.append(-1); r.append(-1); v.append(0.0)
        if "leaf_value" in node:
            v[i] = node["leaf_value"]
        else:
            if node["decision_type"] != "<=" or node["missing_type"] != "None":
                raise SystemExit(f"unsupported split: {node['decision_type']} / {node['missing_type']}")
            f[i], t[i] = node["split_feature"], node["threshold"]
            l[i] = add(node["left_child"]); r[i] = add(node["right_child"])
        return i
    add(tree)
    return {"f": f, "t": t, "l": l, "r": r, "v": v}

compact = {k: src[k] for k in ("feature_names", "sensors", "sensor_columns", "cap", "window", "decimals", "alpha", "cqr_Q", "data_sha256_16")}
compact["models"] = {}
for name, d in src["models"].items():
    if d["average_output"] or d["num_class"] != 1 or d["num_tree_per_iteration"] != 1:
        raise SystemExit("unsupported model type")
    compact["models"][name] = [flatten(t["tree_structure"]) for t in d["tree_info"]]
json.dump(compact, open(f"{OUT}/model.compact.json", "w"), separators=(",", ":"))
print("trees", {k: len(v) for k, v in compact["models"].items()})
