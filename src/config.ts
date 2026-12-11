// Defaults and thresholds. Values were tuned on real tests:
// do not change them without asking the maintainer.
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
  REPORT_ENDPOINT: '',
  /** Public source code (AGPL-3.0 requires offering it to users). */
  SOURCE_URL: 'https://github.com/Peis7/billetes-hn-demo-web-app',

  // Values from REQUIREMENTS.md §6.4 that were not in §12 (same numbers).
  /** The same hint is never repeated within this time. */
  HINT_REPEAT_MS: 8000,
  /** "Acerca el celular" when the largest box is below this % of the frame. */
  ACERCA_MAX_PCT: 8,
  /** "Aleja el celular" when boxes cover more than this % of the frame. */
  ALEJA_MIN_PCT: 90,
  /** A box within this % of the frame size from an edge counts as cut. */
  EDGE_MARGIN_PCT: 1,
  /** Mean luma (0-255) below which the frame is "dark". NOT TUNED YET. */
  OSCURO_LUMA: 40,
} as const;
