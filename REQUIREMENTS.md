# Billetes HN — v1 Requirements

> Build spec for Claude Code. Product language for end users is **Spanish (Honduras)**; code, comments and docs may be in English.

## 1. Purpose

A free, installation-free web app that lets **blind and low-vision people count Honduran lempira bills with a phone camera and hear the total**, and lets them — and sighted collaborators — **report errors to improve the model**.

v1 serves two audiences in one app:

1. **Blind / low-vision users (primary).** Voice-first, works with TalkBack, almost no buttons.
2. **Collaborators (secondary).** Hidden developer layer to benchmark models and assist test sessions.

## 2. Constraints

- **No paid servers.** Static hosting only (GitHub Pages). Inference runs **on the user's device**.
- **Privacy by design.** Camera frames never leave the device unless the user explicitly sends a report and has given consent.
- **Open source.** Public GitHub repository (required by the Ultralytics AGPL-3.0 license of the model). Add `LICENSE` = AGPL-3.0.
- **Target device:** Android phone, Chrome (latest two versions), including mid/low-range devices. iPhone Safari should work but is not the primary target (no vibration there).
- **Network:** after the first load, counting must work offline. Reports and speech recognition need internet.

## 3. Tech stack

| Area | Choice |
|---|---|
| Build | Vite + TypeScript (no UI framework; plain DOM) |
| Inference | `onnxruntime-web` — WebGPU execution provider, fallback to WASM (SIMD + threads when available) |
| Inference thread | Web Worker (keep UI and screen reader responsive) |
| Voice output | ARIA live region (default) + optional Web Speech API `speechSynthesis` (`es-419`/`es`) |
| Voice input | Web Speech API `SpeechRecognition` (`es-419`), with numeric keyboard fallback |
| Storage on device | `localStorage` (settings, consent, participant code), Cache API (model files) |
| Reports backend | Google Apps Script Web App → Google Drive folder + Google Sheet |
| Tests | Vitest (unit), manual test plan (section 13) |
| Deploy | GitHub Actions → GitHub Pages |

## 4. Repository structure

```
billetes-hn-app/
├─ index.html
├─ public/
│  ├─ models/
│  │  ├─ manifest.json          # list of models (see 5.1)
│  │  ├─ yolo26n-billetes.onnx  # default model (added by the maintainer)
│  │  └─ yolo11n-billetes.onnx  # comparison model (optional)
│  ├─ icons/ …                   # PWA icons
│  └─ manifest.webmanifest
├─ src/
│  ├─ main.ts                    # app bootstrap, state machine
│  ├─ camera.ts                  # getUserMedia, torch, frame capture
│  ├─ inference/
│  │  ├─ worker.ts               # ONNX Runtime session inside a Web Worker
│  │  ├─ preprocess.ts           # letterbox → Float32 NCHW tensor
│  │  ├─ postprocess-e2e.ts      # YOLO26 end-to-end output (no NMS)
│  │  └─ postprocess-nms.ts      # YOLO11 raw output + NMS
│  ├─ counting/
│  │  ├─ scene.ts                # stability logic ("escena" mode)
│  │  ├─ guidance.ts             # framing hints
│  │  └─ phrase.ts               # Spanish sentences ("Tienes 150 lempiras: …")
│  ├─ a11y/
│  │  ├─ announcer.ts            # ARIA live region + optional TTS queue
│  │  └─ haptics.ts              # navigator.vibrate wrapper
│  ├─ feedback/
│  │  ├─ consent.ts              # first-run consent flow
│  │  ├─ report.ts               # build + send reports
│  │  └─ voice-note.ts           # MediaRecorder
│  ├─ dev/
│  │  └─ panel.ts                # developer layer (?dev=1)
│  ├─ i18n/es.ts                 # ALL user-facing strings
│  └─ config.ts                  # defaults and thresholds
├─ apps-script/
│  └─ Code.gs                    # reports endpoint (deployed separately)
├─ tests/ …
├─ .github/workflows/deploy.yml
├─ README.md
└─ LICENSE                       # AGPL-3.0
```

## 5. Model

### 5.1 Model manifest

`public/models/manifest.json`:

```json
{
  "default": "yolo26n",
  "models": {
    "yolo26n": {
      "file": "yolo26n-billetes.onnx",
      "version": "2026-12-v1",
      "type": "e2e",
      "inputSize": 640,
      "classes": ["L1", "L2", "L5", "L10", "L20", "L50", "L100", "L200", "L500"]
    },
    "yolo11n": {
      "file": "yolo11n-billetes.onnx",
      "version": "2026-12-v1",
      "type": "raw-nms",
      "inputSize": 640,
      "classes": ["L1", "L2", "L5", "L10", "L20", "L50", "L100", "L200", "L500"]
    }
  }
}
```

- **Class order must match the training `data.yaml`.** Ultralytics also stores `names` in the ONNX metadata: read it at load time and **warn in the console if it differs from the manifest**.
- Bill value is parsed from the class name (`"L100"` → `100`).
- Export commands (maintainer, in Python):
  ```python
  YOLO("best_yolo26n.pt").export(format="onnx", imgsz=640)   # end-to-end, no NMS
  YOLO("best_yolo11n.pt").export(format="onnx", imgsz=640)   # raw output, needs NMS
  ```

### 5.2 Input

- Letterbox the frame to `inputSize × inputSize` (keep aspect ratio, pad with gray 114), RGB, float32 in [0,1], NCHW `[1,3,S,S]`.
- Keep the scale and padding to map boxes back to frame coordinates.

### 5.3 Output parsing

- **Verify output shapes at load time** (log `session.outputNames` and dims). Expected:
  - **YOLO26 (`e2e`)**: `[1, N, 6]` with rows `[x1, y1, x2, y2, score, classId]` (N ≈ 300). No NMS needed. Filter by confidence.
  - **YOLO11 (`raw-nms`)**: `[1, 4 + numClasses, 8400]` with `[cx, cy, w, h, class scores…]`. Take max class score, filter by confidence, apply **per-class NMS** (IoU threshold configurable, default 0.7).
- If the shape does not match the declared `type`, show a clear error in dev mode and announce "No pude cargar el modelo".
- Write unit tests for both parsers with small synthetic tensors.

### 5.4 Runtime

- Try `webgpu`; on failure use `wasm`. Record which backend is active.
- **Cache the model** with the Cache API; show/announce a loading state on first download.
- Run **one warm-up inference** on a blank tensor after loading.
- Inference runs in a **Web Worker**. Process frames **one at a time** (drop frames while busy) — never queue.

## 6. App flow (blind-user layer, default)

### 6.1 States

`LOADING → CONSENT (first run only) → READY/COUNTING ⇄ CONFIRMING → (REPORTING) → COUNTING`

### 6.2 On open

1. Request the **rear camera** (`facingMode: "environment"`) without asking the user to choose.
2. Request a **Screen Wake Lock**; re-acquire on `visibilitychange`.
3. Load the model (from cache when possible).
4. First run: consent flow (section 8). Then announce `"Billetes HN listo. Prototipo de prueba: puede equivocarse. Apunta la cámara a los billetes."`
5. Start counting automatically. **No start button.**

### 6.3 "Escena" counting (only mode in v1)

Per processed frame:
1. Detections with `score ≥ CONFIANZA` (default **0.45**) and box area ≥ **AREA_MIN** (default **1 %** of the frame).
2. Signature = sorted list of class names.
3. Keep the last **ESTABLE** signatures (default **8**). If one signature appears in **≥ 70 %** of them and it is non-empty and different from the last announced one, **announce it** (6.5) and move to `CONFIRMING`.
4. **Two-threshold rule:** if any detection has `0.25 ≤ score < CONFIANZA`, do not announce a total; instead give hint `"Acomoda los billetes, no estoy seguro."` (rate-limited, see 6.4).

### 6.4 Framing guidance (spoken, rate-limited: max one hint every 4 s, never the same hint twice in a row within 8 s)

| Condition | Hint |
|---|---|
| No detections for 3 s | "No veo billetes." |
| Largest box < 8 % of frame | "Acerca el celular." |
| Boxes cover > 90 % of frame | "Aleja el celular." |
| A box touches a frame edge | "Hay un billete cortado, mueve el celular hacia [la izquierda / la derecha / arriba / abajo]." |
| Mean frame brightness very low | "Está oscuro. Toca dos veces abajo al centro para encender la luz." (only if torch is supported) |
| Mid-confidence detections | "Acomoda los billetes, no estoy seguro." |

Thresholds live in `config.ts`.

### 6.5 Announcement

- Phrase: `"Tienes {total} lempiras: {n} de {valor}, … y {n} de {valor}."` ordered from highest value to lowest. Single type: `"Tienes 100 lempiras: 1 de 100."`
- Followed by `"¿Es correcto?"`
- Haptics: short pulse (40 ms) when a total is announced; double pulse for a hint.

## 7. Screen layout and accessibility

### 7.1 Layout (portrait, full screen)

| Zone | Size | Action (activate = tap; double tap with TalkBack) | Accessible name |
|---|---|---|---|
| Top | ~60 % height | Repeat last total | "Repetir total" |
| Bottom-left | ~40 % height, half width | Confirm correct | "Correcto" |
| Bottom-right | ~40 % height, half width | Report incorrect | "Incorrecto" |

- **Long press (≥ 800 ms) anywhere on the top zone** → record a voice note (section 9.3). Also expose it as a real button for screen readers: "Reportar un problema por voz" (visually small, in the top zone corner, reachable by swipe).
- The camera preview sits **behind** the top zone (decorative, `aria-hidden="true"`).
- Visible text: the **last total in very large, high-contrast text** (e.g. "L 150", ≥ 15 % of viewport height), plus a one-line status. Must respect browser zoom and `prefers-contrast`.
- Exactly **one live region** (`role="status"`, `aria-live="polite"`) for totals and hints; use `aria-live="assertive"` only for errors.

### 7.2 Voice output

- **Default:** announce through the ARIA live region (the screen reader speaks it in its own voice).
- **Setting:** "Usar voz de la app" (on/off, default **off**). When on, use `speechSynthesis` with a Spanish voice, queue utterances, cancel queued hints when a total arrives. Never speak with both channels at once.
- Setting reachable via a small accessible control "Ajustes" with only: voz de la app, vibración, permisos (consent), código de participante (read-only).

### 7.3 Accessibility requirements

- All interactive elements have accessible names in Spanish; logical swipe order: Repetir total → Correcto → Incorrecto → Reportar por voz → Ajustes.
- No information conveyed only visually.
- Touch targets ≥ 48 × 48 dp (the three zones are much larger).
- Works with TalkBack enabled and disabled.
- Torch: if `track.getCapabilities().torch` exists, allow "Encender luz" / "Apagar luz".

## 8. Consent (first run, re-openable from Ajustes)

- Fully spoken and screen-reader friendly. One question per screen, each answered with the two large zones **Sí** (left) / **No** (right).
- Questions (each stored independently; default = No):
  1. `"¿Aceptas enviar una foto cuando el conteo falle, para mejorar la app? Las fotos solo deben mostrar billetes."`
  2. `"¿Aceptas enviar notas de voz cuando reportes un problema?"`
  3. `"¿Aceptas que tus fotos se incluyan en una colección pública para investigación?"`
- Before the questions: `"Esta es una versión de prueba. Puede equivocarse: no la uses como única forma de verificar pagos o vueltos."`
- Generate an **anonymous participant code** on first run (e.g. `P-` + 6 random alphanumerics), store it, and read it aloud in Ajustes so users can request deletion.
- Users can change any answer later in Ajustes.

## 9. Feedback and reports

### 9.1 Correcto

Send a lightweight report (no media): `{type: "confirm", correct: true, …metadata}`.

### 9.2 Incorrecto

1. Ask `"¿Cuánto tienes? Dilo en voz alta."` and start `SpeechRecognition` (`es-419`).
2. Parse Spanish number words and digits to an integer ("ciento cincuenta", "150", "cien lempiras") — implement and unit-test a parser for 1–10 000.
3. Confirm: `"Entendí 150 lempiras. ¿Es correcto?"` (Sí / No zones). On No, retry once, then offer the numeric field (`inputmode="numeric"`, labeled "Cantidad correcta en lempiras").
4. If photo consent = yes: attach the **frame that produced the announced total**, re-encoded as JPEG (quality 0.8, max side 1280 px) via canvas → this strips EXIF/GPS.
5. Send report; announce `"Gracias, tu reporte fue enviado."` or, if offline, queue it in `localStorage`/IndexedDB and retry later (`"Sin internet. Lo enviaré después."`).

### 9.3 Voice note

- Only if voice-note consent = yes; otherwise announce `"Para enviar notas de voz, activa el permiso en Ajustes."`
- Long press → `"Habla después del tono. Suelta para terminar."` → MediaRecorder (max 60 s) → send.

### 9.4 Report payload (JSON, POST to Apps Script)

```json
{
  "participant": "P-7KX2QM",
  "type": "confirm | incorrect | voice_note",
  "appVersion": "1.0.0",
  "model": "yolo26n",
  "modelVersion": "2026-12-v1",
  "predicted": {"total": 150, "items": {"L100": 1, "L50": 1}},
  "correctTotal": 170,
  "confidenceMin": 0.52,
  "backend": "webgpu | wasm",
  "inferenceMs": 143,
  "inputSize": 640,
  "device": "<userAgent>",
  "timestamp": "<ISO 8601>",
  "imageBase64": "<optional, JPEG>",
  "audioBase64": "<optional, webm/ogg>",
  "publicDatasetConsent": false
}
```

- Endpoint URL in `config.ts` (`REPORT_ENDPOINT`). If empty, the app works but disables sending (dev mode shows a warning).
- **No names, phone numbers or location are ever collected.**

## 10. Apps Script backend (`apps-script/Code.gs`)

- `doPost(e)`: parse JSON, validate:
  - `type` in allowed set; `participant` matches `^P-[A-Z0-9]{6}$`;
  - decoded image ≤ 3 MB and JPEG magic bytes; audio ≤ 2 MB;
  - simple rate limit with `CacheService`: max 30 reports per participant per hour.
- Save media to a Drive folder (`DRIVE_FOLDER_ID` script property) as `{timestamp}_{participant}_{type}.jpg|webm`. Put files with `publicDatasetConsent=true` in a `publico/` subfolder.
- Append one row per report to a Google Sheet (`SHEET_ID` script property) with all metadata + file links.
- Return `{"ok": true}` or `{"ok": false, "error": "…"}` with CORS-friendly response (use `text/plain` POST from the client to avoid preflight).
- Include a `deleteParticipant(code)` helper (run manually by the maintainer) that removes that participant's rows and files.
- README section with deployment steps (Deploy → Web app → Execute as: me → Who has access: Anyone).

## 11. Developer layer (`?dev=1`, persisted in localStorage; `?dev=0` disables)

Visible only in dev mode, placed so it is **not** in the screen-reader order of the default layer (`aria-hidden` when dev mode is off; when on, it is a collapsible panel after the main zones):

- Boxes drawn over the camera preview (class, score), colors: cyan = detected, green = part of the announced stable result.
- Live stats: backend, inference ms (last + average of last 30), FPS, model name/version, input size.
- Controls: model switch (from manifest), input size (320 / 416 / 640 — re-create session), confidence, NMS IoU (raw models only), ESTABLE, AREA_MIN.
- **Benchmark button:** run 50 inferences on the current frame and show median / p90 ms; include results in a "benchmark" report (type `"benchmark"`) if a report endpoint is configured.
- **Helper mode** toggle: keeps boxes visible while hiding the sliders, for sessions with a blind tester.

## 12. Configuration defaults (`src/config.ts`)

```ts
export const CONFIG = {
  CONFIANZA: 0.45,
  CONFIANZA_BAJA: 0.25,
  NMS_IOU: 0.7,
  AREA_MIN_PCT: 1,
  ESTABLE: 8,
  ESTABLE_RATIO: 0.7,
  INPUT_SIZE: 640,
  HINT_MIN_INTERVAL_MS: 4000,
  NO_BILLS_HINT_MS: 3000,
  LONG_PRESS_MS: 800,
  MAX_VOICE_NOTE_S: 60,
  REPORT_ENDPOINT: "",
};
```

## 13. Testing

### Unit (Vitest)
- `phrase.ts`: ordering, plurals, single class, empty.
- Spanish number parser: 1–10 000, words and digits, "cien" vs "ciento", "mil".
- `postprocess-e2e.ts` and `postprocess-nms.ts` on synthetic tensors (including two overlapping boxes of the same class).
- `scene.ts`: stability window, 70 % rule, no re-announcement of the same signature.
- `guidance.ts`: each condition and rate limiting.

### Manual test plan (document in `TESTING.md`)
- Android Chrome, TalkBack **on**: complete flow (open → consent → count → Correcto / Incorrecto by voice → voice note) without looking at the screen.
- TalkBack **off**, app voice on.
- WebGPU device and WASM-only device; record ms per frame for both models at 320 / 416 / 640.
- Offline after first load: counting works; reports are queued and sent later.
- Dark room: torch hint and toggle.

## 14. Performance targets

- Model file ≤ 15 MB; first load on 4G ≤ 10 s; cached load ≤ 3 s.
- Time from bills stable in front of the camera to announcement ≤ 2 s on a mid-range phone.
- UI and screen reader never freeze during inference (worker).

## 15. Out of scope for v1

- "Seguimiento" mode (passing bills one by one / tracking).
- Accounts, logins, analytics/third-party trackers.
- Native apps.
- Any paid server or paid API.

## 16. Definition of done

- [ ] Deployed on GitHub Pages over HTTPS; public repo with AGPL-3.0 license and README.
- [ ] A blind tester can open the link and get a correct spoken total with TalkBack, without sighted help.
- [ ] Correcto / Incorrecto / voice-note reports arrive in the Sheet and Drive folder, with consent respected.
- [ ] Dev mode shows boxes, ms per frame, backend, and switches between YOLO26n and YOLO11n.
- [ ] All user-facing strings live in `src/i18n/es.ts`.
- [ ] Unit tests pass in CI.
