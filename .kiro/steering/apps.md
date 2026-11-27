---
inclusion: fileMatch
fileMatchPattern: "apps/**"
---

# Rules for apps built on the Tappet skeleton

- An app may import **only** from `core/index.mjs`. Never import `core/*.mjs` files directly, and never copy core logic into an app.
- Each app lives in its own folder `apps/<name>/` with `index.html`, `app.mjs`, `config.json` and a `README.md`.
- Everything app-specific (sensor list, window length, sampling rate, decimals, thresholds, labels) lives in `config.json`. If you need a new number, put it in config, not in code.
- Apps are static files served over HTTPS. No build step and no server.
- Every number shown to a user comes from a core function call made on that screen. Show the caveat next to it (for example "simulated benchmark" for NASA C-MAPSS, or the strictest p-value reachable with the current calibration size).
- The phone app must request sensor permission from a user tap (`DeviceMotionEvent.requestPermission()` on iOS) and show the **measured** event rate, not an assumed one.
