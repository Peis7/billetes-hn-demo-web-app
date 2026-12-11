# Billetes HN

Web app that lets blind and low-vision people **count Honduran lempira bills with a
phone camera and hear the total**. Everything runs on the phone (ONNX Runtime Web);
the site is static (GitHub Pages). No accounts, no analytics, no paid servers.

**Live app:** https://peis7.github.io/billetes-hn-demo-web-app/
(developer layer: add `?dev=1`)

> Prototype: it can make mistakes. Do not use it as the only way to check payments or change.

## Development

```bash
npm install
npm run dev            # http://localhost:5173 (camera works on localhost)
npm test               # unit tests (Vitest)
npm run build          # production build in dist/
npm run preview        # serve the build
npm run inspect-model  # print real input/output shapes + class names of the .onnx files
```

Phones need HTTPS for the camera: test on the deployed URL (every push to `main` deploys
via `.github/workflows/deploy.yml`).

- Spec: `REQUIREMENTS.md`. Manual test plan: `TESTING.md`.
- All user-facing text (Spanish) is in `src/i18n/es.ts`. Thresholds are in `src/config.ts`.
- Models: `public/models/*.onnx` + `manifest.json` (class order must match the training `data.yaml`).

## Reports backend (Google Apps Script)

Reports (Correcto / Incorrecto / voice notes) are POSTed to a Google Apps Script Web App
that stores media in a Drive folder and metadata in a Google Sheet. Until it is set up,
`CONFIG.REPORT_ENDPOINT` is empty and the app works without sending anything.

1. **Create the storage.** In Google Drive, create a folder (for example `billetes-hn-reportes`)
   and an empty Google Sheet. Copy their IDs from the URLs:
   - folder: `https://drive.google.com/drive/folders/<DRIVE_FOLDER_ID>`
   - sheet: `https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`
2. **Create the script.** Go to https://script.google.com → *New project*. Replace the
   contents of `Code.gs` with `apps-script/Code.gs` from this repo. Save.
3. **Set the properties.** *Project Settings* (gear) → *Script properties* → add
   `DRIVE_FOLDER_ID` and `SHEET_ID` with the values from step 1.
4. **Authorize.** In the editor, select the `doGet` function and click *Run* once. Accept
   the Drive / Sheets permissions (it is your own script).
5. **Deploy.** *Deploy* → *New deployment* → type *Web app*:
   - Execute as: **Me**
   - Who has access: **Anyone**

   Copy the Web App URL (`https://script.google.com/macros/s/…/exec`). Opening it in a
   browser should show `{"ok":true}`.
6. **Connect the app.** Put the URL in `REPORT_ENDPOINT` in `src/config.ts`, commit and push.
7. **Updating the script later:** *Deploy* → *Manage deployments* → edit → *Version: New
   version*. This keeps the same URL.

What the backend does:
- Accepts only types `confirm`, `incorrect`, `voice_note`, `benchmark` and participant codes
  `P-XXXXXX`; images must be JPEG ≤ 3 MB, audio ≤ 2 MB (webm / ogg / m4a).
- Max 30 reports per participant per hour.
- Files are named `{timestamp}_{participant}_{type}.jpg|webm`; photos with public-collection
  consent go to the `publico/` subfolder.
- One row per report in the `reportes` sheet.

**Deleting a participant's data** (when someone asks, giving their code from Ajustes):
in the script editor, *Project Settings* → *Script properties* → add
`DELETE_PARTICIPANT` = the code (e.g. `P-7KX2QM`), then run `runDeleteParticipant`. It
trashes their files, deletes their rows, logs the counts, and removes the property.

## Privacy

- Camera frames never leave the phone unless the user reports an error **and** agreed
  to send photos. Photos are re-encoded as JPEG, which removes EXIF/GPS data.
- No names, phone numbers or location are collected. Each phone gets a random
  participant code (`P-XXXXXX`) so its data can be deleted on request.
- Speech recognition (to say the correct amount) uses Google's service in Chrome and is
  only used if the user agrees; otherwise the amount is typed.
- No analytics, trackers, external fonts or CDNs.

## License

AGPL-3.0 (see `LICENSE`), as required by the Ultralytics YOLO models.
Source code: https://github.com/Peis7/billetes-hn-demo-web-app
