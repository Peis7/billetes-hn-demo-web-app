# Manual test plan

Run on **Android + Chrome** over HTTPS (deployed GitHub Pages URL or a tunnel).
Write down the phone model, Chrome version, date and result (OK / FAIL + note) for each line.

> This file grows with each stage. Sections marked *(stage N)* are not testable yet.

## 1. TalkBack ON: full flow without looking at the screen

Settings → Accessibility → TalkBack → On. Cover the screen or turn brightness to zero.

### 1.1 Open and load
- [ ] Open the link. TalkBack reads "Cargando el modelo. Espera un momento."
- [ ] The camera permission prompt appears; allow it (once).
- [ ] TalkBack reads "Billetes HN listo. Prototipo de prueba: puede equivocarse. Apunta la cámara a los billetes."
- [ ] The screen does not turn off while the app is open (wait 2+ minutes).

### 1.2 Swipe order and names
Swipe right from the top, one element at a time. Expected order and spoken names:
- [ ] 1. "Repetir total, botón"
- [ ] 2. "Correcto, botón"
- [ ] 3. "Incorrecto, botón"
- [ ] 4. *(stage 5)* "Reportar un problema por voz, botón"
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
- [ ] "Correcto" after a total: "Gracias." *(stage 5: also sends a report)*
- [ ] "Incorrecto" after a total: "Gracias." *(stage 5: asks for the right amount)*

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
- [ ] *(stage 5)* Permisos, código de participante.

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

## 4. Later stages

- *(stage 5)* Consent flow, reports, voice notes, offline queue.
- *(stage 6)* Developer layer and benchmark: ms per frame for both models at 320 / 416 / 640, on a WebGPU phone and a WASM-only phone.
- *(stage 7)* Offline after first load; deployed URL.
