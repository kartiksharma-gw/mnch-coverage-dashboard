# Child Health Coverage Explorer

An interactive browser dashboard over the **UNICEF Child Health Coverage Database (November 2025)**. Built for exploratory research on maternal, newborn, and child health commodity access; does not represent a decision or recommendation by any organization.

The database covers household-survey indicators for diarrhoea, pneumonia (careseeking only), and malaria across ~134 LMIC countries, 2000–2024, disaggregated by sex, urban/rural, wealth quintile, and maternal education.

## Running it

It's a static site — three files plus two JSON data files. No build step.

**Locally:**

```sh
cd dashboard
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly via `file://` will fail because the page uses `fetch()` to load the JSON files.

**On GitHub Pages:** serve the contents of this folder from the repo root (or `docs/`). No configuration required.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page shell and filter controls |
| `style.css` | Styles |
| `app.js` | Filter state, Chart.js rendering, CSV export |
| `data.json` | Long-form coverage data (33,714 rows, ~4 MB uncompressed) |
| `indicators.json` | Indicator definitions from the source Index sheet |

## Regenerating `data.json`

If a new version of the UNICEF xlsx is released, replace `sources/external-reports/Child-Health-Coverage-Database-November-2025.xlsx` (in the parent scoping repo) and re-run the export Python snippet from the commit that introduced `data.json`.

Columns kept in the export: `iso`, `country`, `reportingRegion`, `programmeRegion`, `incomeGroup`, `year` (latest year of the survey), `source` (short source label), `indicator`, `stratifier`, `level`, `value`. Columns dropped: `Long Source`, `Sample Size Notes`, `Notes`, `Source Notes`.

## Indicators

From the UNICEF Index sheet:

- **Diarrhoea:** DIARCARE, ORS, ORTCF, ORSZINC, ZINC
- **Pneumonia:** PNEUCARE (careseeking for ARI — no antibiotic-specific indicator in this database)
- **Malaria:** IPTP, ITN, ITN2, ITNOWN, ITNPREG, MLRCARE, MLRDIAG, MLRACT

## Caveats

- Values are survey point estimates. Sample-size and comparability notes from the original database are **not** shown in the UI — consult the source xlsx before citing.
- The line chart overlays individual country trajectories. It does **not** compute weighted regional aggregates; those live in the database's "Global and Regional Aggregates" / "Aggregate Trends" sheets (not included here).
- DHS survey values in the source can differ from DHS published reports — UNICEF re-downloads from Statcompiler.

## Source

UNICEF Data, Child Health: <https://data.unicef.org/topic/child-health/>
