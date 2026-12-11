# Manual test plan

Run on **Android + Chrome** over HTTPS (deployed GitHub Pages URL or a tunnel).
Write down the phone model, Chrome version, date and result (OK / FAIL + note) for each line.

> This file grows with each stage. Sections marked *(stage N)* are not testable yet.

## 1. TalkBack ON: full flow without looking at the screen

Settings → Accessibility → TalkBack → On. Cover the screen or turn brightness to zero.

### 1.0 First run: consent (clear site data first: Chrome → ⋮ → Settings → Site settings → All sites → the site → Clear)
- [ ] The camera permission prompt appears; allow it (once).
- [ ] TalkBack reads the intro ("Esta es una versión de prueba…") followed by the speech-recognition question.
- [ ] The three zones are now "Repetir pregunta" (top), "Sí" (bottom-left), "No" (bottom-right).
- [ ] "Repetir pregunta" reads the question again.
- [ ] Questions in order: reconocimiento de voz → foto → notas de voz → colección pública.
- [ ] Answer **No** to the photo question: the colección pública question is skipped.
- [ ] After the last answer, the zones return to Repetir total / Correcto / Incorrecto and "Billetes HN listo…" is read.
- [ ] Reload the page: consent is **not** asked again.

### 1.1 Open and load
- [ ] Open the link. TalkBack reads "Cargando el modelo. Espera un momento." (from the second visit on).
- [ ] TalkBack reads "Billetes HN listo. Prototipo de prueba: puede equivocarse. Apunta la cámara a los billetes."
- [ ] The screen does not turn off while the app is open (wait 2+ minutes).

### 1.2 Swipe order and names
Swipe right from the top, one element at a time. Expected order and spoken names:
- [ ] 1. "Repetir total, botón"
- [ ] 2. "Correcto, botón"
- [ ] 3. "Incorrecto, botón"
- [ ] 4. "Reportar un problema por voz, botón"
- [ ] 5. "Encender luz, botón" (only on phones with a torch)
- [ ] 6. "Ajustes, botón"
- [ ] Nothing else is reachable: no camera preview, no duplicate total or status text.

### 1.3 Counting
- [ ] Point at one 100 bill. Within ~2 s: "Tienes 100 lempiras: 1 de 100. ¿Es correcto?" + one short vibration.
- [ ] Keep the same bill in view for 10 s: the total is **not** repeated, and no hints are spoken.
- [ ] Add a 50: "Tienes 150 lempiras: 1 de 100 y 1 de 50. ¿Es correcto?"
- [ ] Remove all bills, wait, then show the same bills again: the total is announced again.
- [ ] Point at an empty table for 3+ s: "No veo billetes." + double vibration. Never more than one hint every 4 s, and never the same hint again within 8 s.
- [ ] Bill very far: "Acerca el celular." Bill filling the screen: "Aleja el celular."
- [ ] Bill half outside the frame on the left: "Hay un billete cortado, mueve el celular hacia la izquierda." (repeat for right / up / down)
- [ ] Folded or partly covered bill: "Acomoda los billetes, no estoy seguro." and no total.

### 1.4 Main zones (double tap with TalkBack)
- [ ] "Repetir total" before any total: "Todavía no he contado billetes. Apunta la cámara a los billetes."
- [ ] "Repetir total" after a total: the last total is read again (with "¿Es correcto?" if not answered yet).
- [ ] "Correcto" / "Incorrecto" before any total: "Todavía no he contado billetes…"
- [ ] "Correcto" after a total: "Gracias." (a `confirm` report is sent, see section 4)

### 1.4b Incorrecto
With speech consent = Sí:
- [ ] "Incorrecto" after a total: "¿Cuánto tienes? Dilo en voz alta." Then Chrome's listening tone.
- [ ] Say "ciento setenta": "Entendí 170 lempiras. ¿Es correcto?" with Sí / No zones.
- [ ] "Sí": "Gracias, tu reporte fue enviado." (or "Gracias." while REPORT_ENDPOINT is empty).
- [ ] Say nonsense: "No te entendí. ¿Cuánto tienes?…" (one retry).
- [ ] Answer "No" twice (or fail twice): a field "Cantidad correcta en lempiras" opens with the number keyboard.
- [ ] Type 170, "Enviar": report sent. Type "abc" or 0: "Escribe un número entre 1 y 10000." and the field stays open.
- [ ] "Cancelar" (or back gesture): "Reporte cancelado."

With speech consent = No:
- [ ] "Incorrecto" goes straight to the number field (no microphone).

### 1.4c Voice note
- [ ] With voice-note consent = No: "Reportar un problema por voz" says "Para enviar notas de voz, activa el permiso en Ajustes."
- [ ] With consent = Sí: double tap "Reportar un problema por voz": "Habla después del tono. Toca otra vez para terminar." + tone. Speak, then double tap again: report sent / queued.
- [ ] TalkBack off: long press (≥ 0.8 s) on the top zone: "Habla después del tono. Suelta para terminar." Releasing ends it. A short tap still repeats the total.
- [ ] A recording stops by itself after 60 s.

### 1.5 Torch (phones with a torch)
- [ ] In a dark room: "Está oscuro. Puedes encender la luz en el botón Luz."
- [ ] Double tap "Encender luz": light turns on, TalkBack says "Luz encendida." The button is now "Apagar luz".
- [ ] With the light on, the dark hint is not given.
- [ ] Double tap "Apagar luz": "Luz apagada."

### 1.6 Ajustes
- [ ] Double tap "Ajustes": a dialog opens; focus moves into it; the heading "Ajustes" is read.
- [ ] Switches read as "Usar voz de la app, interruptor, desactivado" and "Vibración, interruptor, activado".
- [ ] While the dialog is open, no totals or hints are spoken.
- [ ] "Cerrar ajustes" (or the back gesture) closes it; focus returns to "Ajustes".
- [ ] Turn "Vibración" off: totals and hints no longer vibrate. The setting survives a reload.
- [ ] "Permisos": closes Ajustes and asks the consent questions again (without the intro), then "Listo. Puedes cambiar estas respuestas en Ajustes, Permisos."
- [ ] "Código de participante: P, …": double tap reads the code letter by letter.

## 2. TalkBack OFF, app voice ON

- [ ] Ajustes → "Usar voz de la app" on. Totals and hints are spoken by the phone's Spanish voice.
- [ ] When a total arrives while a hint is being spoken, the hint stops and the total is spoken.
- [ ] Only one voice speaks at a time (no double reading).
- [ ] Turning the setting off stops the voice immediately.
- [ ] The three zones work with a normal single tap.

## 3. Visual checks (sighted tester)

- [ ] The last total is shown very large ("L 150", at least 15 % of the screen height), in yellow on black.
- [ ] Browser zoom / Android font size at maximum: text grows, nothing overlaps the three zones.
- [ ] Android "High contrast text" / `prefers-contrast: more`: thicker borders, dimmer camera preview.

## 4. Reports (needs REPORT_ENDPOINT configured; see README)

- [ ] Correcto → one row in the `reportes` sheet, type `confirm`, no files.
- [ ] Incorrecto with photo consent → row with `correctTotal`, JPEG in the Drive folder showing the bills that were counted. Open the JPEG's details in Drive: no location / camera EXIF.
- [ ] Same with public-collection consent → JPEG in `publico/`.
- [ ] Incorrecto with photo consent = No → row without an image.
- [ ] Voice note → `.webm` file in the folder, playable.
- [ ] Airplane mode, then Incorrecto: "Sin internet. Lo enviaré después." Turn the network back on: the report arrives within a few seconds (or at the next app start).
- [ ] Run `runDeleteParticipant` with your code: your rows and files disappear.

## 5. Developer layer (`?dev=1`)

Open `…/billetes-hn-demo-web-app/?dev=1` (stays on until `?dev=0`).

- [ ] Without `?dev=1` (or after `?dev=0`): no boxes, no stats, and TalkBack finds nothing beyond the normal controls.
- [ ] Boxes over the preview: cyan for each detection with class and score; they turn **green** when that bill is part of the announced total. Boxes line up with the bills (portrait and landscape).
- [ ] Stats (top-left): model, version, type, input size, backend, cache, load / warm-up ms, inference ms (last + average of 30), fps, detections, state.
- [ ] "Panel de desarrollo" opens after the main zones in TalkBack order and can be used with TalkBack.
- [ ] Modelo: switch yolo26n ↔ yolo11n. Stats show the new model; counting continues; nothing is announced to the user.
- [ ] Tamaño de entrada: with the current 640-only models, 320 and 416 are disabled and a note explains why.
- [ ] Confianza / ESTABLE / Área mínima: changes apply on the next frames (e.g. ESTABLE 2 → totals come much faster).
- [ ] IoU de NMS: enabled only for yolo11n.
- [ ] "Restablecer valores": back to the config.ts defaults.
- [ ] Benchmark: "Midiendo…", then "Mediana X ms, p90 Y ms (640 px, backend)". Counting resumes afterwards. With REPORT_ENDPOINT set: a `benchmark` row in the sheet.
- [ ] Modo ayudante: hides the controls; boxes, stats and Benchmark stay. Survives a reload.

### Benchmark table (fill in)

| Phone | Chrome | Backend | Model | Input | Median ms | p90 ms |
|---|---|---|---|---|---|---|
| | | webgpu | yolo26n | 640 | | |
| | | webgpu | yolo11n | 640 | | |
| | | wasm | yolo26n | 640 | | |
| | | wasm | yolo11n | 640 | | |

(320 / 416 rows need models exported with `dynamic=True` or at those sizes.)

## 6. Offline, install and updates (deployed URL)

- [ ] Open the app online once and wait for "listo". Then airplane mode, close the tab, open the link again: the app loads, says "listo" and counts.
- [ ] Offline, Incorrecto: no microphone; the number field opens directly. The report is queued ("Sin internet…") and arrives after the connection returns.
- [ ] Chrome ⋮ → "Agregar a la pantalla principal" / "Instalar app": icon (yellow bill on black) and name "Billetes HN". The installed app opens full screen and works offline.
- [ ] After a new deploy, open the app online: the new version loads on the first open (no need to clear site data).
- [ ] Ajustes → "Código fuente (licencia AGPL-3.0)" opens the GitHub repo.

## 7. Performance targets (REQUIREMENTS §14)

- [ ] First load on 4G ≤ 10 s (record the time from opening the link to "listo"). Note: the model (~10 MB) and the ONNX Runtime WASM (~7 MB compressed) are both downloaded.
- [ ] Cached load ≤ 3 s.
- [ ] Bills stable in front of the camera → total announced in ≤ 2 s on a mid-range phone.
- [ ] TalkBack never freezes while counting.
