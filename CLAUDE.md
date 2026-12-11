# CLAUDE.md — Billetes HN

Web app that lets blind and low-vision people count Honduran lempira bills with a phone camera and hear the total. On-device inference (ONNX Runtime Web), static hosting (GitHub Pages), no paid servers.

**The full spec is in `REQUIREMENTS.md`. Follow it.** If something there is unclear or conflicts with this file, ask before deciding.

> Working name: "Billetes HN" (may change). Keep the app name in ONE place: `APP_NAME` in `src/i18n/es.ts`. Never hard-code it elsewhere.

## Commands

```bash
npm install
npm run dev        # local dev server (use --host to test on a phone on the same Wi-Fi)
npm test           # Vitest
npm run build      # production build to dist/
npm run preview    # serve the build
```

Camera access needs HTTPS or localhost. To test on a phone, use the deployed GitHub Pages URL or a tunnel.

## Non-negotiable rules

- **User-facing language is Spanish (Honduras).** Every string the user sees or hears lives in `src/i18n/es.ts`. Code, comments and docs can be in English.
- **Privacy:** camera frames never leave the device unless the user sends a report AND gave the matching consent. No names, phone numbers, location or EXIF are ever sent.
- **No network calls** except loading the model/app files and POSTing to `CONFIG.REPORT_ENDPOINT`. No analytics, trackers, fonts or CDNs at runtime.
- **No paid services.** No servers of our own.
- **Inference runs in a Web Worker.** Never block the main thread; drop frames while busy, never queue them.
- **Do not change thresholds in `src/config.ts` without asking.** They were tuned on real tests.
- **Model files:** `.onnx` files go in `public/models/` and are provided by the maintainer. Don't generate or download models. Use Git LFS if a file is over 50 MB.
- **License:** AGPL-3.0 (required by Ultralytics). Keep `LICENSE` and the source link in the app.

## Accessibility (primary users are blind)

- Exactly one `aria-live` region for totals and hints; `assertive` only for errors.
- Nothing conveyed only visually. Every control has a Spanish accessible name.
- Speech: ARIA live region by default; app voice (`speechSynthesis`) only when the setting is on. Never both at once.
- Touch targets ≥ 48 dp. Main zones: Repetir total (top), Correcto (bottom-left), Incorrecto (bottom-right).
- Any UI change must be checked against the TalkBack flow in `TESTING.md`.

## How to work

1. Build in stages, each ending with passing tests and a working app:
   1. Scaffold + camera + model loading (log output shapes) + inference worker
   2. Pre/post-processing (YOLO26 end-to-end and YOLO11 + NMS) with unit tests
   3. Scene counting, guidance hints, Spanish phrases
   4. Accessible layout, announcer, haptics, wake lock, torch
   5. Consent, reports, voice notes, offline queue, Apps Script
   6. Developer layer (`?dev=1`) and benchmark
   7. GitHub Actions deploy, README, TESTING.md
2. Run `npm test` and `npm run build` before saying a stage is done.
3. Write unit tests for pure logic (parsers, counting, phrases, number parsing). Keep that logic free of DOM code so it is testable.
4. When verifying the model, print the real ONNX input/output names and shapes. Don't assume them.
5. Keep dependencies minimal: `onnxruntime-web`, Vite, TypeScript, Vitest. Ask before adding anything else.
6. Small, focused commits with clear messages.

## Code style

- TypeScript `strict`. No UI framework; plain DOM.
- Small modules following the layout in `REQUIREMENTS.md` §4.
- No `any` unless unavoidable (and commented).
- Errors: log details in dev mode; announce a short Spanish message to the user.

## Things to ask the maintainer about (don't guess)

- The `REPORT_ENDPOINT` URL and the Apps Script `DRIVE_FOLDER_ID` / `SHEET_ID`.
- Any mismatch between the model's class names and `manifest.json`.
- Any change to consent wording, thresholds, or what data a report includes.
