// ALL user-facing text (shown or spoken) lives here. Spanish (Honduras).
export const APP_NAME = 'Billetes HN';

export const ES = {
  appName: APP_NAME,
  loadingModel: 'Cargando el modelo. Espera un momento.',
  loadingModelProgress: (pct: number) => `Cargando el modelo: ${pct} por ciento.`,
  ready: `${APP_NAME} listo. Prototipo de prueba: puede equivocarse. Apunta la cámara a los billetes.`,
  errModelLoad: 'No pude cargar el modelo.',
  errCameraDenied: 'No tengo permiso para usar la cámara. Actívalo en los ajustes del navegador.',
  errCameraMissing: 'No encontré una cámara en este teléfono.',
  errCameraOther: 'No pude abrir la cámara.',
  errInsecure: 'La cámara solo funciona en una página segura (https).',
  cameraPreview: 'Vista de la cámara',

  // Main zones and controls (7.1). Accessible names.
  repeatTotal: 'Repetir total',
  correct: 'Correcto',
  incorrect: 'Incorrecto',
  settings: 'Ajustes',
  /** Short visible label of the torch button. */
  torchShort: 'Luz',
  torchTurnOn: 'Encender luz',
  torchTurnOff: 'Apagar luz',
  torchIsOn: 'Luz encendida.',
  torchIsOff: 'Luz apagada.',
  errTorch: 'No pude encender la luz.',
  noTotalYet: 'Todavía no he contado billetes. Apunta la cámara a los billetes.',
  thanks: 'Gracias.',

  // Ajustes (7.2).
  settingsTitle: 'Ajustes',
  settingAppVoice: 'Usar voz de la app',
  settingVibration: 'Vibración',
  settingsClose: 'Cerrar ajustes',
  appVoiceUnavailable: 'Este navegador no tiene voz. Se usará el lector de pantalla.',

  // Totals (6.5). Assembled by src/counting/phrase.ts.
  total: (total: number, list: string) => `Tienes ${total} ${total === 1 ? 'lempira' : 'lempiras'}: ${list}.`,
  totalItem: (n: number, value: number) => `${n} de ${value}`,
  listAnd: ' y ',
  listSep: ', ',
  askCorrect: '¿Es correcto?',
  /** Big visible total, e.g. "L 150". */
  totalShort: (total: number) => `L ${total}`,

  // Framing hints (6.4).
  hintNoBills: 'No veo billetes.',
  hintCloser: 'Acerca el celular.',
  hintFarther: 'Aleja el celular.',
  hintCut: (dir: 'left' | 'right' | 'up' | 'down') =>
    `Hay un billete cortado, mueve el celular hacia ${
      { left: 'la izquierda', right: 'la derecha', up: 'arriba', down: 'abajo' }[dir]
    }.`,
  hintDark: 'Está oscuro. Puedes encender la luz en el botón Luz.',
  hintUnsure: 'Acomoda los billetes, no estoy seguro.',
} as const;
