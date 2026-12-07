"""Build every file in data/ from the original sources.

Run once before starting Flask:  python prepare_data.py

1. Downloads the five ModelNet40 chair OFF files from the instructor's public
   Google Drive folder, checks byte size + SHA-256, loads them with trimesh
   (process=False, same as the Colab notebook) and writes geometry JSON plus a
   measurement table.
2. Downloads the Kaggle "IKEA Furniture" CSV (ahmedkallam/ikea-sa-furniture-web-scraping,
   version 2). If kagglehub is unavailable or not signed in, it uses the identical
   TidyTuesday 2020-11-03 mirror. Either way the SHA-256 must match.
3. Cleans the CSV and writes data/ikea_clean.csv and data/data_card.json.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import urllib.request
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import trimesh

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
RAW = ROOT / "raw"           # downloaded originals, not shipped in the ZIP
MESH_DIR = DATA / "meshes"

MESH_SOURCES = [
    {"model_id": "chair_0884", "filename": "chair_0884.off", "drive_id": "1ZpT1uXSkNNT0UT42ylB676PQCt8kx5EY",
     "bytes": 18068, "sha256": "dc6d5168895b5e8b91e25e8e9506554856be8c43b9e87420bb62e978404380aa"},
    {"model_id": "chair_0885", "filename": "chair_0885.off", "drive_id": "1y2IEM3p5dY99LP0Gctcda2Y4Jx-oMJDf",
     "bytes": 58306, "sha256": "a5b7251805961d9dc8059b1598f09107f83fc3fb45b30de40e79313685559bc2"},
    {"model_id": "chair_0886", "filename": "chair_0886.off", "drive_id": "1x62E5DsiFvTqEmcJozQrSqJzvrB-A7Mp",
     "bytes": 131710, "sha256": "1f8e4b972088dc7579034e8f93d30c27fcfb6957e8b1494ceca439dcb3e99856"},
    {"model_id": "chair_0866", "filename": "chair_0866.off", "drive_id": "1znn9XRNgbyWYDSfMMmq8_LTaM7j-D08m",
     "bytes": 107147, "sha256": "0736d01b8e2c883d384e42e9e84bbf3d4496284a63a077e145b62d06ffce7799"},
    {"model_id": "chair_0869", "filename": "chair_0869.off", "drive_id": "1u-iLiUTV_JeLq2nqkE6Wee7o6gmcJsPK",
     "bytes": 45410, "sha256": "86f03419c765bc1d6eec5bbd65067ad3bf3b881b0badac52f57ba16c8e9b4275"},
]

KAGGLE_REF = "ahmedkallam/ikea-sa-furniture-web-scraping"
KAGGLE_URL = "https://www.kaggle.com/datasets/" + KAGGLE_REF
MIRROR_URL = ("https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/"
              "data/2020/2020-11-03/ikea.csv")
CSV_BYTES = 864710
CSV_SHA256 = "7ae332a5b8452f558df5360292327dce03ffe63ba261c3812a8c4c53d27acf57"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def download(url: str, target: Path, size: int, digest: str) -> Path:
    if target.exists() and target.stat().st_size == size and sha256(target) == digest:
        return target
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "cps5745-proportions-lab"})
    with urllib.request.urlopen(request, timeout=60) as response, open(part, "wb") as out:
        shutil.copyfileobj(response, out)
    if part.stat().st_size != size or sha256(part) != digest:
        part.unlink(missing_ok=True)
        raise ValueError(f"Download from {url} did not match the expected file")
    part.replace(target)
    return target


# ---------------------------------------------------------------- meshes
def estimate_seat(mesh: trimesh.Trimesh) -> tuple[float, float]:
    """Seat height above the lowest point, from near-horizontal faces.

    Takes faces whose normal is within ~25 degrees of vertical, between 15% and 75% of the
    height, and returns the 1/40-height band holding the most of their area, plus that band's
    share of total surface area (a rough confidence: flat seats score high, slatted ones low).
    """
    z0, z1 = mesh.bounds[0][2], mesh.bounds[1][2]
    height = z1 - z0
    centers = mesh.triangles_center[:, 2]
    flat = (np.abs(mesh.face_normals[:, 2]) > 0.9) & (centers > z0 + 0.15 * height) & (centers < z0 + 0.75 * height)
    edges = np.linspace(z0, z1, 41)
    area, _ = np.histogram(centers[flat], bins=edges, weights=mesh.area_faces[flat])
    k = int(area.argmax())
    return float((edges[k] + edges[k + 1]) / 2 - z0), float(area[k] / mesh.area)


def build_meshes() -> dict:
    MESH_DIR.mkdir(parents=True, exist_ok=True)
    rows = []
    for src in MESH_SOURCES:
        url = f"https://drive.usercontent.google.com/download?id={src['drive_id']}&export=download"
        path = download(url, RAW / src["filename"], src["bytes"], src["sha256"])
        mesh = trimesh.load_mesh(path, file_type="off", process=False)
        assert isinstance(mesh, trimesh.Trimesh) and len(mesh.faces) > 0
        assert np.isfinite(mesh.vertices).all()

        ex, ey, ez = (float(v) for v in mesh.extents)
        seat_z, seat_conf = estimate_seat(mesh)
        z_rel = mesh.vertices[:, 2] - mesh.bounds[0][2]
        profile, _ = np.histogram(z_rel, bins=20, range=(0, ez))
        rows.append({
            "model_id": src["model_id"],
            "filename": src["filename"],
            "source_url": f"https://drive.google.com/file/d/{src['drive_id']}/view",
            "bytes": src["bytes"],
            "sha256": src["sha256"],
            "vertices": int(len(mesh.vertices)),
            "triangles": int(len(mesh.faces)),
            "extent_x": round(ex, 4), "extent_y": round(ey, 4), "extent_z": round(ez, 4),
            "bounds_min": np.round(mesh.bounds[0], 4).tolist(),
            "bounds_max": np.round(mesh.bounds[1], 4).tolist(),
            "surface_area": round(float(mesh.area), 4),
            "watertight": bool(mesh.is_watertight),
            # Unit-free proportions (Z is the up axis in these files; X is taken as width).
            "height_to_width": round(ez / ex, 4),
            "height_to_depth": round(ez / ey, 4),
            "seat_height_est": round(seat_z, 3),
            "seat_ratio_est": round(seat_z / ez, 4),
            "seat_flat_area_share": round(seat_conf, 4),
            "vertex_height_profile": profile.astype(int).tolist(),  # 20 equal bands, floor to top
            "units": "ModelNet model-coordinate units; physical scale is not established",
        })
        payload = {
            "model_id": src["model_id"],
            "category": "chair",
            "vertices": np.round(mesh.vertices, 5).tolist(),
            "triangles": mesh.faces.tolist(),
            "coordinate_units": "source model units; physical scale is not established",
            "up_axis": "z",
        }
        (MESH_DIR / f"{src['model_id']}.json").write_text(json.dumps(payload, allow_nan=False))
        print(f"mesh  {src['model_id']}: {len(mesh.vertices)} vertices, {len(mesh.faces)} triangles")
    (DATA / "mesh_summary.json").write_text(json.dumps(rows, indent=2))
    return {
        "id": "meshes", "role": "3D geometry (instructor folder)",
        "title": "ModelNet40 chair meshes (5 OFF files)",
        "url": "https://drive.google.com/drive/folders/1i8I1LW76CKk8ZkmxFJRdoC1e-qOMSxCi",
        "publisher": "Princeton ModelNet40, via the CPS 5745 instructor's Google Drive folder",
        "version": "ModelNet40 train split, chair_0866/0869/0884/0885/0886",
        "license": "ModelNet is provided for academic research use.",
        "downloaded_via": "public Google Drive file links", "download_date": date.today().isoformat(),
        "file_bytes": sum(s["bytes"] for s in MESH_SOURCES),
        "sha256": {s["model_id"]: s["sha256"] for s in MESH_SOURCES},
        "raw_rows": len(rows), "clean_rows": len(rows),
        "units": {"coordinates": "model units; no physical scale"},
        "columns": ["vertices", "triangles"],
        "cleaning": ["Loaded with trimesh process=False (no vertex merging); triangles as imported.",
                     "Seat height estimated from near-horizontal faces (see seat_flat_area_share for reliability)."],
        "caveats": ["All five meshes are non-watertight, so no volume is reported.",
                    "Z is the up axis; X is treated as width and Y as depth."],
    }


# ---------------------------------------------------------------- tabular data
def fetch_csv() -> tuple[Path, str]:
    target = RAW / "ikea.csv"
    origin_file = RAW / "ikea.origin.txt"
    if target.exists() and sha256(target) == CSV_SHA256:
        return target, (origin_file.read_text().strip() if origin_file.exists()
                        else "TidyTuesday mirror (byte-identical to Kaggle v2)")
    origin = _fetch_csv_fresh(target)
    origin_file.write_text(origin)
    return target, origin


def _fetch_csv_fresh(target: Path) -> str:
    try:
        import kagglehub  # optional; needs Kaggle sign-in on some setups
        folder = Path(kagglehub.dataset_download(KAGGLE_REF + "/versions/2"))
        found = next(folder.rglob("*.csv"))
        if sha256(found) == CSV_SHA256:
            shutil.copy(found, target)
            return "Kaggle via kagglehub"
    except Exception as error:  # noqa: BLE001 - fall back to the identical mirror
        print("kagglehub not used:", type(error).__name__)
    download(MIRROR_URL, target, CSV_BYTES, CSV_SHA256)
    return "TidyTuesday mirror (byte-identical to Kaggle v2)"


CHAIR_PART = re.compile(r"cover|cushion|\bpad\b|frame|shell|underframe|pair of armrests|"
                        r"floor protector|platform|tray|foot-rest|support", re.I)
FULL_SEAT_WITH = re.compile(r"^(chair|highchair|junior/highchair|junior chair) with", re.I)


def chair_group(product_type: str) -> str:
    text = product_type.lower()
    if re.match(r"^(bar )?table (and|with)", text):
        return "Table & chair set"
    if CHAIR_PART.search(text) and not FULL_SEAT_WITH.match(text):
        return "Cushion, cover or part"
    if text.startswith(("chest", "stepladder")):
        return "Other"
    return "Seat"


def old_price_value(text: str) -> float:
    match = re.match(r"^SR ([\d,\.]+)", str(text))
    return float(match.group(1).replace(",", "")) if match else np.nan


def build_table() -> dict:
    path, origin = fetch_csv()
    raw = pd.read_csv(path)
    raw_rows = len(raw)
    df = raw.drop(columns=[raw.columns[0]])  # unnamed pandas index from the scraper

    df["short_description"] = df["short_description"].str.replace(r"\s+", " ", regex=True).str.strip()
    df["product_type"] = df["short_description"].str.split(",").str[0].str.strip()
    df["old_price_sar"] = df["old_price"].map(old_price_value)
    df["old_price_is_pack"] = df["old_price"].str.contains("pack", na=False)
    df["discounted"] = df["old_price_sar"].notna()
    # A handful of designer cells captured long product text instead of a name.
    long_designer = df["designer"].str.len() > 60
    df.loc[long_designer, "designer"] = "Unknown (scrape error)"
    df["chair_group"] = np.where(df["category"] == "Chairs", df["product_type"].map(chair_group), "")
    for col in ("width", "height", "depth"):
        df[col] = pd.to_numeric(df[col], errors="coerce")

    clean = df.rename(columns={"price": "price_sar", "width": "width_cm",
                               "height": "height_cm", "depth": "depth_cm"})[[
        "item_id", "name", "category", "product_type", "chair_group", "price_sar", "old_price_sar",
        "old_price_is_pack", "discounted", "sellable_online", "other_colors", "designer",
        "width_cm", "depth_cm", "height_cm", "link"]]
    clean = clean.dropna(subset=["price_sar"])
    clean.to_csv(DATA / "ikea_clean.csv", index=False)

    chairs = clean[clean["category"] == "Chairs"]
    card = {
        "title": "IKEA Furniture (Saudi Arabia web scrape)",
        "version": "2 (\"4/20/2020 Version\", updated 2020-04-21)",
        "license": "Kaggle lists 'Other (specified in description)'; the description gives no open "
                   "license, only the scraped source ikea.com/sa. Used here for non-commercial coursework.",
        "mirror_url": MIRROR_URL,
        "downloaded_via": origin,
        "download_date": date.today().isoformat(),
        "file_bytes": CSV_BYTES,
        "sha256": CSV_SHA256,
        "raw_rows": raw_rows,
        "clean_rows": int(len(clean)),
        "chair_rows": int(len(chairs)),
        "items_listed_in_several_categories": int(clean["item_id"].duplicated().sum()),
        "units": {"price_sar": "Saudi riyal (SAR), prices shown on 2020-04-20",
                  "old_price_sar": "SAR before discount; some are per multi-pack",
                  "width_cm/depth_cm/height_cm": "centimetres, from IKEA product pages; often missing"},
        "columns": list(clean.columns),
        "cleaning": [
            "Dropped the unnamed scraper index column.",
            "Collapsed whitespace in short_description; product_type = text before its first comma.",
            "Parsed old_price 'SR 1,234' to a number; 'No old price' -> empty; flagged '/N pack' prices.",
            "discounted = an old price exists.",
            f"Replaced {int(long_designer.sum())} designer cells longer than 60 characters "
            "(scraped description text) with 'Unknown (scrape error)'.",
            "Chairs only: chair_group = Seat / Table & chair set / Cushion, cover or part / Other "
            "from product_type keywords.",
            "Kept missing dimensions as empty (no imputation); kept items that appear in several "
            "categories because each row is a category listing.",
        ],
        "caveats": ["No shared identifier with ModelNet40, so no row is matched to a mesh; only unit-free "
                    "proportions (height / width) are compared.",
                    "Height and width are overall product dimensions, not seat dimensions."],
    }
    print(f"ikea  {raw_rows} raw rows -> {len(clean)} clean rows ({len(chairs)} chairs) via {origin}")
    return {"id": "ikea", "role": "Chair sizes and prices (Kaggle dataset for the assignment)",
            "url": KAGGLE_URL, "publisher": "Ahmed_k_Allam on Kaggle", **card}


# ---------------------------------------------------------------- ANSUR II body measurements
ANSUR_FILES = {
    "male": ("https://tools.openlab.psu.edu/publicData/ANSUR_II_MALE_Public.csv", 2000794,
             "0547aea0170e5293de519389981135e75803f02e6d40c77ace740decc0caac64"),
    "female": ("https://tools.openlab.psu.edu/publicData/ANSUR_II_FEMALE_Public.csv", 976573,
               "ed7e800aa97a4d42f8286b988be2fe1883a2e789588169db959864b707d1757a"),
}
ANSUR_MM = {  # source column (millimetres) -> clean column (centimetres)
    "stature": "stature_cm", "sittingheight": "sitting_height_cm", "poplitealheight": "popliteal_height_cm",
    "hipbreadthsitting": "hip_breadth_sitting_cm", "buttockpopliteallength": "buttock_popliteal_cm",
    "kneeheightsitting": "knee_height_sitting_cm",
}
SHOE_ALLOWANCE_CM = 2.5   # common ergonomics allowance added to bare-foot popliteal height


def build_ansur() -> dict:
    frames, raw_rows = [], 0
    for sex, (url, size, digest) in ANSUR_FILES.items():
        path = download(url, RAW / f"ansur2_{sex}.csv", size, digest)
        df = pd.read_csv(path, encoding="latin-1")
        raw_rows += len(df)
        frames.append(df)
    raw = pd.concat(frames, ignore_index=True)
    clean = pd.DataFrame({"sex": raw["Gender"], "age": raw["Age"], "component": raw["Component"]})
    for src, dst in ANSUR_MM.items():
        clean[dst] = (raw[src] / 10).round(1)
    clean["weight_kg"] = (raw["weightkg"] / 10).round(1)   # stored in tenths of a kilogram
    clean = clean.dropna()
    clean.to_csv(DATA / "ansur_clean.csv", index=False)
    pct = {sex: {col: {p: round(float(g[col].quantile(p / 100)), 1) for p in (5, 50, 95)}
                 for col in ANSUR_MM.values()} for sex, g in clean.groupby("sex")}
    (DATA / "ansur_percentiles.json").write_text(json.dumps(pct, indent=2))
    print(f"ansur {raw_rows} raw rows -> {len(clean)} clean rows")
    return {
        "id": "ansur", "role": "Body measurements that chair seats must fit",
        "title": "ANSUR II 2012 anthropometric survey (public release)",
        "url": "https://www.openlab.psu.edu/ansur2/",
        "publisher": "U.S. Army Natick Soldier RD&E Center; CSV files hosted by Penn State OpenLab",
        "version": "Public working databases, male (4,082) and female (1,986)",
        "license": "U.S. Government work released to the public; no copyright restriction stated.",
        "downloaded_via": "tools.openlab.psu.edu", "download_date": date.today().isoformat(),
        "file_bytes": sum(v[1] for v in ANSUR_FILES.values()),
        "sha256": {k: v[2] for k, v in ANSUR_FILES.items()},
        "raw_rows": raw_rows, "clean_rows": int(len(clean)),
        "units": {"*_cm": "centimetres (source millimetres / 10)", "weight_kg": "kilograms (source tenths of kg / 10)"},
        "columns": list(clean.columns),
        "cleaning": [
            "Joined the male and female files; kept sex, age, component and 6 seated/standing lengths plus weight.",
            "Converted millimetres to centimetres and tenths of a kilogram to kilograms.",
            "Dropped subject IDs, race and birthplace fields (not needed; reduces personal detail).",
            f"Seat-height fit uses popliteal height + {SHOE_ALLOWANCE_CM} cm shoe allowance (stated assumption).",
        ],
        "caveats": ["U.S. Army personnel, not a general civilian population.",
                    "IKEA lists overall chair height and width, not seat height or seat width."],
    }


# ---------------------------------------------------------------- Superstore chair sales
SUPERSTORE_URL = "https://www.kaggle.com/datasets/vivek468/superstore-dataset-final"
SUPERSTORE_DL = "https://www.kaggle.com/api/v1/datasets/download/vivek468/superstore-dataset-final"
SUPERSTORE_CSV_SHA = "58fb59c63089e564d835e4aabe19d371757de1137a5bf1888243ae386c4b7a97"


def build_superstore() -> dict:
    import zipfile
    target = RAW / "superstore.csv"
    if not (target.exists() and sha256(target) == SUPERSTORE_CSV_SHA):
        archive = RAW / "superstore.zip"
        request = urllib.request.Request(SUPERSTORE_DL, headers={"User-Agent": "cps5745-proportions-lab"})
        with urllib.request.urlopen(request, timeout=60) as response, open(archive, "wb") as out:
            shutil.copyfileobj(response, out)
        with zipfile.ZipFile(archive) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".csv"))
            target.write_bytes(z.read(name))
        if sha256(target) != SUPERSTORE_CSV_SHA:
            raise ValueError("Superstore CSV did not match the expected file")
    raw = pd.read_csv(target, encoding="latin-1")
    furn = raw[raw["Category"] == "Furniture"].copy()
    furn["order_date"] = pd.to_datetime(furn["Order Date"], format="%m/%d/%Y")
    furn["ship_days"] = (pd.to_datetime(furn["Ship Date"], format="%m/%d/%Y") - furn["order_date"]).dt.days
    clean = pd.DataFrame({
        "order_id": furn["Order ID"], "order_date": furn["order_date"].dt.date.astype(str),
        "ship_mode": furn["Ship Mode"], "ship_days": furn["ship_days"], "segment": furn["Segment"],
        "region": furn["Region"], "state": furn["State"], "sub_category": furn["Sub-Category"],
        "product_name": furn["Product Name"], "sales_usd": furn["Sales"].round(2),
        "quantity": furn["Quantity"], "discount": furn["Discount"], "profit_usd": furn["Profit"].round(2),
    })
    clean.to_csv(DATA / "superstore_furniture.csv", index=False)
    chairs = clean[clean["sub_category"] == "Chairs"]
    print(f"store {len(raw)} raw rows -> {len(clean)} furniture rows ({len(chairs)} chairs)")
    return {
        "id": "superstore", "role": "How chairs sell: sales, discounts and profit",
        "title": "Superstore Dataset (Tableau sample retail orders)", "url": SUPERSTORE_URL,
        "publisher": "Vivek Chowdhury on Kaggle", "version": "1 (updated 2022-02-17)",
        "license": "Kaggle lists 'Other (specified in description)'. It is the widely used Tableau sample "
                   "dataset of a fictional U.S. retailer; used here for coursework.",
        "downloaded_via": "Kaggle public download", "download_date": date.today().isoformat(),
        "file_bytes": int(target.stat().st_size), "sha256": SUPERSTORE_CSV_SHA,
        "raw_rows": int(len(raw)), "clean_rows": int(len(clean)), "chair_rows": int(len(chairs)),
        "units": {"sales_usd / profit_usd": "U.S. dollars per order line", "discount": "fraction 0-1",
                  "ship_days": "days from order to ship"},
        "columns": list(clean.columns),
        "cleaning": [
            "Kept only Category = Furniture (Bookcases, Chairs, Furnishings, Tables).",
            "Parsed order and ship dates; added ship_days.",
            "Dropped customer name, customer ID, postal code and row ID (not needed).",
        ],
        "caveats": ["Sample/fictional retailer data: good for patterns, not real market totals.",
                    "Order lines, not products: no chair dimensions, so it is not linked to any mesh."],
    }


if __name__ == "__main__":
    RAW.mkdir(exist_ok=True)
    DATA.mkdir(exist_ok=True)
    mesh_card = build_meshes()
    cards = [mesh_card, build_table(), build_ansur(), build_superstore()]
    (DATA / "data_card.json").write_text(json.dumps(cards, indent=2))
    print("wrote data_card.json with", len(cards), "sources")
