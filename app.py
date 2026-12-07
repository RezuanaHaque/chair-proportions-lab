"""Chair Proportions Lab: ModelNet40 chair meshes + IKEA sizes/prices + ANSUR II bodies + Superstore sales.

Routes (all JSON except / and /healthz)
  GET /                          the dashboard page
  GET /api/meshes                measurement table for the five meshes (incl. seat estimate)
  GET /api/meshes/<model_id>     vertices + triangles of one mesh
  GET /api/furniture             IKEA rows; filters: category, group, online=1
  GET /api/categories            IKEA price median/quartiles per category; online=1
  GET /api/quality               IKEA share of rows with width/height/depth, discount, online
  GET /api/bodies                ANSUR II rows; filter: sex=Male|Female
  GET /api/bodies/percentiles    5th/50th/95th percentiles per sex and measurement
  GET /api/sales                 Superstore furniture order lines; filters: sub_category, region
  GET /api/sources               data cards for all four sources
  GET /healthz                   plain health check for the web host
"""
from __future__ import annotations

import csv
import json
import os
import statistics
from functools import lru_cache
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request

DATA = Path(__file__).resolve().parent / "data"
app = Flask(__name__)

INTS = {"item_id", "age", "quantity", "ship_days"}
FLOATS = {"price_sar", "old_price_sar", "width_cm", "depth_cm", "height_cm", "stature_cm",
          "sitting_height_cm", "popliteal_height_cm", "hip_breadth_sitting_cm", "buttock_popliteal_cm",
          "knee_height_sitting_cm", "weight_kg", "sales_usd", "discount", "profit_usd"}
BOOLEAN = {"old_price_is_pack", "discounted", "sellable_online"}


def _convert(row: dict) -> dict:
    out = {}
    for key, value in row.items():
        if key in INTS:
            out[key] = int(float(value)) if value != "" else None
        elif key in FLOATS:
            out[key] = float(value) if value != "" else None
        elif key in BOOLEAN:
            out[key] = value == "True"
        else:
            out[key] = value
    return out


@lru_cache(maxsize=None)
def table(name: str) -> list[dict]:
    with open(DATA / name, newline="", encoding="utf-8") as handle:
        return [_convert(row) for row in csv.DictReader(handle)]


@lru_cache(maxsize=None)
def json_file(name: str):
    return json.loads((DATA / name).read_text())


def _filter(rows: list[dict], **conditions) -> list[dict]:
    for key, value in conditions.items():
        if value and value != "All":
            rows = [r for r in rows if r[key] == value]
    return rows


@app.get("/")
def index():
    return render_template("index.html", meshes=json_file("mesh_summary.json"))


@app.get("/api/meshes")
def api_meshes():
    return jsonify(json_file("mesh_summary.json"))


@app.get("/api/meshes/<model_id>")
def api_mesh(model_id: str):
    if model_id not in {row["model_id"] for row in json_file("mesh_summary.json")}:
        abort(404)  # also blocks path tricks
    response = app.response_class((DATA / "meshes" / f"{model_id}.json").read_text(),
                                  mimetype="application/json")
    response.cache_control.max_age = 86400
    return response


@app.get("/api/furniture")
def api_furniture():
    rows = _filter(table("ikea_clean.csv"), category=request.args.get("category"),
                   chair_group=request.args.get("group"))
    if request.args.get("online") == "1":
        rows = [r for r in rows if r["sellable_online"]]
    return jsonify({"count": len(rows), "rows": rows})


def _quartiles(values: list[float]) -> tuple[float, float, float]:
    if len(values) < 2:
        return values[0], values[0], values[0]
    q1, q2, q3 = statistics.quantiles(values, n=4, method="inclusive")
    return q1, q2, q3


@app.get("/api/categories")
def api_categories():
    by_cat: dict[str, list[float]] = {}
    for row in table("ikea_clean.csv"):
        if request.args.get("online") == "1" and not row["sellable_online"]:
            continue
        by_cat.setdefault(row["category"], []).append(row["price_sar"])
    out = []
    for name, prices in by_cat.items():
        q1, median, q3 = _quartiles(sorted(prices))
        out.append({"category": name, "n": len(prices), "median_sar": round(median, 2),
                    "q1_sar": round(q1, 2), "q3_sar": round(q3, 2)})
    out.sort(key=lambda r: r["median_sar"], reverse=True)
    return jsonify(out)


@app.get("/api/quality")
def api_quality():
    by_cat: dict[str, list[dict]] = {}
    for row in table("ikea_clean.csv"):
        by_cat.setdefault(row["category"], []).append(row)
    out = []
    for name, rows in by_cat.items():
        n = len(rows)

        def share(test, rows=rows, n=n):
            return round(sum(1 for r in rows if test(r)) / n, 4)

        out.append({"category": name, "n": n,
                    "width": share(lambda r: r["width_cm"] is not None),
                    "height": share(lambda r: r["height_cm"] is not None),
                    "depth": share(lambda r: r["depth_cm"] is not None),
                    "discounted": share(lambda r: r["discounted"]),
                    "online": share(lambda r: r["sellable_online"])})
    out.sort(key=lambda r: r["n"], reverse=True)
    return jsonify(out)


@app.get("/api/bodies")
def api_bodies():
    """Compact form (column list + value arrays) because 6,068 row objects would be ~1.4 MB."""
    rows = _filter(table("ansur_clean.csv"), sex=request.args.get("sex"))
    columns = list(rows[0].keys()) if rows else []
    return jsonify({"count": len(rows), "columns": columns,
                    "data": [[r[c] for c in columns] for r in rows]})


@app.get("/api/bodies/percentiles")
def api_body_percentiles():
    return jsonify(json_file("ansur_percentiles.json"))


@app.get("/api/sales")
def api_sales():
    rows = _filter(table("superstore_furniture.csv"), sub_category=request.args.get("sub_category"),
                   region=request.args.get("region"))
    return jsonify({"count": len(rows), "rows": rows})


@app.get("/api/sources")
def api_sources():
    return jsonify(json_file("data_card.json"))


@app.get("/healthz")
def healthz():
    return "ok"


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
