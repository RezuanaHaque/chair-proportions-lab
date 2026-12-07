# Chair Proportions Lab — CPS 5745 Meshes and Related Data

A Flask dashboard that puts five ModelNet40 chair meshes (Three.js viewer) beside **three related
datasets** in 20+ interactive D3 graphics:

| Source | Role in the app | Rows |
|---|---|---|
| ModelNet40 chair meshes (instructor Drive folder) | 3D geometry, measurements, seat-height estimate | 5 meshes |
| **IKEA Furniture** (Kaggle) — main Kaggle dataset | Chair sizes (cm) and prices (SAR) | 3,694 (481 chairs) |
| **ANSUR II** body measurements (U.S. Army, public) | Which seat heights and widths fit real bodies | 6,068 people |
| **Superstore** (Kaggle) | How chairs sell: sales, discounts, profit | 9,994 (617 chair lines) |

**Question:** ModelNet meshes have no physical scale. How do their *proportions* compare with real chairs,
what seat size fits real people, and how do chairs behave in the market?

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python prepare_data.py      # optional: rebuilds data/ from the original sources (needs internet)
python app.py               # http://localhost:5000
```

`data/` is already built and included, so `prepare_data.py` is only needed to reproduce it.

## The page (5 tabs, one Flask page)

- **Geometry:** mesh selector (sidebar cards with live silhouettes), Three.js viewer with Iso/Front/Side/Top
  views, bounding box coloured by axis, estimated seat plane, auto-spin; measurement table; seat-estimate
  reliability gauge; front/side/top orthographic elevations with dimension lines; five-mesh comparison
  matrix; vertex-height profile.
- **Bodies & fit (ANSUR II):** sex filter + seat-height slider; foot-reach histogram; seat-height fit curve;
  "scale this mesh to the seat height" card; hip breadth vs IKEA chair width; stature vs popliteal height scatter.
- **IKEA market:** chair-type filter, online toggle and price brush; height-vs-width scatter with the mesh's
  ratio band and the scaled mesh ◆; brushable price histogram; proportion dot plot with mesh pins;
  category price medians; data-completeness heatmap.
- **Store sales (Superstore):** region and product filters; monthly sales + profit; discount vs profit;
  furniture lines compared; region × segment heatmap; top 10 products.
- **Data & sources:** connection diagram and one data card per source (URL, version, license, checksum,
  rows, units, columns, cleaning, caveats).

Every chart has tooltips and axis labels. Deep links: `/?mesh=chair_0886&seat=42&sex=Female#bodies`.

## Routes

| Route | Returns |
|---|---|
| `/` | The dashboard |
| `/api/meshes` | Measurements of the five meshes, incl. seat estimate and vertex-height profile |
| `/api/meshes/<model_id>` | Real vertices and triangles of one mesh (404 for unknown ids) |
| `/api/furniture?category=Chairs&group=Seat&online=1` | Cleaned IKEA rows, filtered |
| `/api/categories?online=1` | IKEA median and quartile price per category |
| `/api/quality` | Share of IKEA rows per category with width/height/depth, discount, online |
| `/api/bodies?sex=Female` | ANSUR II rows (compact column + array form) |
| `/api/bodies/percentiles` | 5th/50th/95th percentiles per sex |
| `/api/sales?sub_category=Chairs&region=West` | Superstore furniture order lines |
| `/api/sources` | Data cards for all four sources |
| `/healthz` | `ok`, for the web host |

## Files

```
app.py               Flask routes (Flask + standard library only)
prepare_data.py      downloads + verifies all sources (SHA-256), exports meshes, cleans the three CSVs
data/                meshes/*.json, mesh_summary.json, ikea_clean.csv, ansur_clean.csv,
                     ansur_percentiles.json, superstore_furniture.csv, data_card.json
templates/index.html the page
static/viewer.js     Three.js 0.160 viewer
static/js/*.js       core (state, helpers), geometry, bodies, market, sales, sources, main
static/style.css     light + dark theme
Procfile, render.yaml  start command / one-click Render blueprint
screenshots/         01–06 app tabs, 07–08 notebook graphics
```

## Data documentation

### 1. ModelNet40 chair meshes
`chair_0884`, `chair_0885`, `chair_0886`, `chair_0866`, `chair_0869` from the instructor's ModelNet40 Google
Drive folder (360,641 bytes). Each file is checked against its byte size and SHA-256 before loading with
trimesh (`process=False`). **Units:** model coordinates, no physical scale; Z is up.

| model_id | vertices | triangles | X | Y | Z | surface | watertight | H/W | seat ÷ height (est.) | seat reliability |
|---|---|---|---|---|---|---|---|---|---|---|
| chair_0884 | 453 | 688 | 20.90 | 24.13 | 41.00 | 3,551 | No | 1.96 | 0.46 | high (21%) |
| chair_0885 | 1,537 | 1,448 | 20.01 | 20.30 | 42.94 | 3,269 | No | 2.15 | 0.36 | medium (10%) |
| chair_0886 | 3,062 | 2,408 | 31.75 | 36.08 | 41.05 | 7,995 | No | 1.29 | 0.51 | low (3%) |
| chair_0866 | 2,585 | 2,864 | 24.41 | 23.73 | 30.84 | 2,958 | No | 1.26 | 0.56 | high (20%) |
| chair_0869 | 1,116 | 1,374 | 21.60 | 22.92 | 29.70 | 3,888 | No | 1.37 | 0.51 | medium (10%) |

**Seat estimate:** the height band (1/40 of the chair) holding the most area of near-horizontal faces
(normal within ~25° of vertical) between 15% and 75% of the height. "Reliability" is that band's share of
the total surface: a flat seat scores high, a slatted seat (chair_0886) scores low.

### 2. IKEA Furniture (Kaggle) — the assignment's Kaggle dataset
- **URL:** https://www.kaggle.com/datasets/ahmedkallam/ikea-sa-furniture-web-scraping
- **Version:** 2 ("4/20/2020 Version", updated 2020-04-21). Downloaded 2026-12-06 (byte-identical
  TidyTuesday 2020-11-03 mirror; SHA-256 `7ae332a5…acf57`, 864,710 bytes).
- **License:** Kaggle lists "Other (specified in description)"; no open license is given, only the scraped
  source ikea.com/sa. Used for non-commercial coursework.
- **Rows / columns:** 3,694 rows × 13 columns; 481 in "Chairs" (253 seats, 152 table sets, 73 parts, 3 other).
- **Units:** price in Saudi riyals (SAR, 2020-04-20); width/height/depth in cm (overall product size).
- **Cleaning:** dropped scraper index; collapsed whitespace; `product_type` from the description;
  parsed `old_price` ("SR 1,234"), flagged multi-pack prices; `discounted` flag; replaced 142 scraped-text
  designer cells; `chair_group` from keywords; no imputation of missing sizes.

### 3. ANSUR II anthropometric survey
- **URL:** https://www.openlab.psu.edu/ansur2/ (U.S. Army Natick 2012 survey; CSVs hosted by Penn State OpenLab)
- **Files:** `ANSUR_II_MALE_Public.csv` (4,082) and `ANSUR_II_FEMALE_Public.csv` (1,986); SHA-256 recorded.
- **License:** U.S. Government work released to the public.
- **Columns kept:** sex, age, component, stature, sitting height, popliteal height, seated hip breadth,
  buttock–popliteal length, seated knee height, weight.
- **Units/cleaning:** millimetres → cm, tenths of kg → kg; dropped IDs, race and birthplace fields.
- **Assumption:** feet reach the floor when popliteal height + 2.5 cm shoe allowance ≥ seat height.
- **Caveat:** military personnel, not the general public.

### 4. Superstore (Kaggle)
- **URL:** https://www.kaggle.com/datasets/vivek468/superstore-dataset-final — version 1 (2022-02-17),
  downloaded 2026-12-06, SHA-256 `58fb59c6…7a97`.
- **License:** Kaggle lists "Other (specified in description)"; it is the Tableau sample dataset of a
  fictional U.S. retailer. Used for coursework.
- **Rows:** 9,994 order lines; kept 2,121 Furniture lines (617 Chairs). **Units:** USD per order line,
  discount 0–1, ship days.
- **Cleaning:** kept Furniture only; parsed dates; added `ship_days`; dropped customer name/ID, postal code.

**Matching.** No record is matched across datasets: there is no shared identifier, and mesh units have no
scale. The links are a unit-free ratio (H/W), percentile thresholds from ANSUR II, and a clearly labelled
*hypothetical* scaling of a mesh to a chosen seat height.

## Findings

1. **Two meshes are much taller for their width than real IKEA seats.** chair_0884 (H/W 1.96) and chair_0885
   (2.15) are taller-for-width than 83% and 89% of the 197 IKEA seats with both sizes (median 1.47).
   Scaled so its seat is 45 cm, chair_0885 would stand 124 cm tall, against an IKEA seat median of 84 cm.
2. **A 45 cm seat leaves most women's feet off the floor.** With a 2.5 cm shoe allowance, only 41% of the
   6,068 ANSUR II people (6% of women, 58% of men) reach the floor at 45 cm. To fit 95% of everyone the
   seat must be ≤ 38.9 cm (≤ 37.5 cm for 95% of women).
3. **Width is rarely the problem.** 72% of IKEA seats are wider overall than the 95th-percentile seated
   hip breadth of women (45.6 cm), and 79% are wider than men's (43.1 cm).
4. **Discounts erase chair profit.** In Superstore, chairs are the top furniture line ($328k sales, 8%
   margin). No chair line sold without a discount lost money, but 33% of lines at 20% off and 94% at 30%
   off did. The West has the highest average chair discount (20%) and the lowest margin (4%).

## AI collaboration note

AI (Claude) wrote most of the Flask, Three.js and D3 code and suggested the extra datasets. **Suggestion I
checked:** it first treated all 481 IKEA "Chairs" rows as chairs. Printing `short_description` showed table
sets, pads and covers, whose prices (median 2,165 vs 70 SAR) would distort the charts. I kept the chart code
but added `chair_group` and made "Seat" the default filter. I also checked the AI's seat-height estimate by
drawing the estimated seat line on the front and side elevations of every mesh. It sits on the seat for
chair_0884 and chair_0866, but chair_0886's slatted seat is unreliable, so the app shows a reliability gauge
and a warning. I rejected matching meshes to products by name or size because there is no shared ID or scale.
Verification: all routes return 200 (404 for unknown meshes); mesh counts match the notebook's Cell 10;
every download is checked by SHA-256.

## Deploy (CPU web host, e.g. Render free tier)

1. Push this folder to a GitHub repository (no credentials are in the code).
2. On render.com choose **New → Blueprint** and pick the repo (uses `render.yaml`), or **New → Web Service**
   with build `pip install -r requirements.txt` and start `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2`.
3. Open the public URL, check `/healthz` returns `ok`, then test the mesh selector, the slider and the filters.

Live URL: https://chair-proportions-lab.onrender.com  
Source: https://github.com/RezuanaHaque/chair-proportions-lab
