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
} as const;
