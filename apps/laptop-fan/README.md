# Laptop Fan

Microphone-only anomaly monitor for a laptop cooling fan. Place the laptop so its built-in microphone is close to the fan vent. The app learns what normal fan noise sounds like (6 log-spaced bands from 200 Hz to the measured Nyquist), then a 30-second listen on later rounds says "same as normal" or "changed since &lt;date&gt;".

- **Input:** Web Audio `AnalyserNode` FFT; 1 s windows; 6 log-spaced band energies from 200 Hz to `ctx.sampleRate / 2` (the actual Nyquist of the context granted by the browser).
- **Core path:** `bandEnergies` → `learnNormal` → `score` → `onset`. No motion sensor; no remaining-life model.
- **False-alarm rate:** α = 0.05 per window; CUSUM k = 2, h = 6 (same parameters as Stethoscope, chosen by simulation — see `cusumNote` in `config.json`).
- **Band floor:** 200 Hz, chosen to skip keyboard and low-frequency room noise while keeping fan blade-pass frequency and its harmonics.

## Files

| File | Purpose |
|---|---|
| `index.html` | UI shell |
| `app.mjs` | Browser glue: microphone setup, window ticking, IndexedDB storage, chart |
| `listen.mjs` | Pure calculations (`windowVector`, `learn`, `judge`) — tested in Node |
| `config.json` | Every app-specific number (window length, bands, CUSUM params, α, learn durations) |

## Usage

Served as a static file over HTTPS (required for `getUserMedia`). No build step.

```
npx serve .   # from the workspace root, then open /apps/laptop-fan/
```

1. Click **Start listening** — the browser asks for microphone permission.
2. The measured audio rate appears next to "Audio rate". The Nyquist shown is `ctx.sampleRate / 2`; band edges are computed from this value at runtime, never from a constant.
3. Enter a machine name and spot, then click **Learn normal**. Full learn: 60 s fit + 120 s calibrate. Quick learn: 20 s + 40 s.
4. The **Alarm floor** ("can't alarm below p = …") is the strictest p-value reachable with the current calibration size.
5. On later rounds click **Listen 30 s**. The chart shows surprise (−ln p) per second as bars and the CUSUM accumulator as a line; the dashed line is the alarm threshold h.

## Honesty

- The false-alarm rate α = 0.05 is a **per-window** promise under exchangeability. Correlated windows (the fan state changes slowly) can raise the actual rate; the app shows the observed rate on known-normal listens so you can check.
- The app says "same as normal" or "changed"; it does not diagnose *why* the fan changed.
