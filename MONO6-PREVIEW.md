# MONO 6 — preview workspace

Open /intelligence.html from the existing MONO sidebar. This branch preserves the original 5.1 application, routes, model, privacy and service worker. It is an incremental redesign, not a production replacement.

- Intelligence: current best-match model estimates and deterministic 48h threshold summary.
- Evolution: GFS Previous Runs at matching valid times; missing runs are not fabricated.
- Championship: existing /api/history ERA5 holdout results, minimum sample coverage. Live temperature uses existing trained model only if validation MAE improves over the mean and all training model inputs are present. No claim of measured improvement.
- Storm: existing /api/storm-lens regional forecast grid, 6h accumulation. Not observed storm tracking.
- Time Machine: ERA5 daily archive, dates at least 7 days old.
- Global Watch: existing ECMWF world grid, model threshold exceedances, not official warning coverage.
- Route: user selects origin/destination, OSRM driving geometry and duration, seven time-aligned samples. Public routing service may be unavailable; no fabricated route.

Preview requires live API smoke tests, full existing CI, visual/mobile testing and source/coverage validation before merging. Existing 5.1 production model is unchanged. No new location storage. No server monitoring or alert delivery.