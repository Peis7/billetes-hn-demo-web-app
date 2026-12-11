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
  settingsPermissions: 'Permisos',
  sourceCode: 'Código fuente (licencia AGPL-3.0)',
  participantCodeLabel: (code: string) => `Código de participante: ${code}`,
  participantCodeSpoken: (spelled: string) => `Tu código de participante es: ${spelled}. Úsalo si quieres pedir que borremos tus datos.`,

  // Consent (8). Approved wording; do not change without the maintainer.
  consentIntro: 'Esta es una versión de prueba. Puede equivocarse: no la uses como única forma de verificar pagos o vueltos.',
  consentQSpeech:
    'Para entender cuánto dinero tienes cuando el conteo falla, la app usa el reconocimiento de voz de Google, que envía tu voz a sus servidores. ¿Aceptas usarlo?',
  consentQPhoto: '¿Aceptas enviar una foto cuando el conteo falle, para mejorar la app? Las fotos solo deben mostrar billetes.',
  consentQVoiceNote: '¿Aceptas enviar notas de voz cuando reportes un problema?',
  consentQPublic: '¿Aceptas que tus fotos se incluyan en una colección pública para investigación?',
  consentSaved: 'Listo. Puedes cambiar estas respuestas en Ajustes, Permisos.',
  yes: 'Sí',
  no: 'No',
  repeatQuestion: 'Repetir pregunta',

  // Reports (9).
  askAmount: '¿Cuánto tienes? Dilo en voz alta.',
  heardAmount: (n: number) => `Entendí ${n} ${n === 1 ? 'lempira' : 'lempiras'}. ¿Es correcto?`,
  notUnderstood: 'No te entendí.',
  typeAmount: 'Escribe la cantidad correcta en lempiras y toca Enviar.',
  amountFieldLabel: 'Cantidad correcta en lempiras',
  amountInvalid: 'Escribe un número entre 1 y 10000.',
  send: 'Enviar',
  cancel: 'Cancelar',
  reportCancelled: 'Reporte cancelado.',
  reportSent: 'Gracias, tu reporte fue enviado.',
  reportQueued: 'Sin internet. Lo enviaré después.',
  voiceNoteButton: 'Reportar un problema por voz',
  /** Visible icon of the voice-note button (its accessible name is voiceNoteButton). */
  voiceNoteIcon: '🎤',
  reportFailed: 'No pude enviar el reporte.',
  voiceNoteNeedsConsent: 'Para enviar notas de voz, activa el permiso en Ajustes.',
  voiceNoteStartHold: 'Habla después del tono. Suelta para terminar.',
  voiceNoteStartTap: 'Habla después del tono. Toca otra vez para terminar.',
  errMicDenied: 'No tengo permiso para usar el micrófono.',
  errVoiceNote: 'No pude grabar la nota de voz.',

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

  // Developer layer (?dev=1), seen by collaborators and helpers.
  dev: {
    panel: 'Panel de desarrollo',
    model: 'Modelo',
    inputSize: 'Tamaño de entrada',
    sizeFixed: (px: number) => `Este modelo solo acepta ${px} px. Para 320 o 416, expórtalo con dynamic=True.`,
    confidence: 'Confianza (CONFIANZA)',
    iou: 'IoU de NMS',
    iouOnlyRaw: 'Solo para modelos sin NMS integrado (YOLO11).',
    stable: 'Cuadros estables (ESTABLE)',
    areaMin: 'Área mínima por billete (%)',
    resetTuning: 'Restablecer valores',
    helperMode: 'Modo ayudante (oculta los controles)',
    benchmark: 'Benchmark: 50 inferencias',
    benchmarkRunning: 'Midiendo…',
    benchmarkResult: (median: number, p90: number, size: number, backend: string) =>
      `Mediana ${median} ms, p90 ${p90} ms (${size} px, ${backend})`,
    benchmarkFailed: 'El benchmark falló.',
    benchmarkReportSent: 'Resultado enviado como reporte.',
    switching: 'Cambiando de modelo…',
    noEndpoint: 'AVISO: REPORT_ENDPOINT vacío, no se envían reportes.',
    modelError: (detail: string) => `ERROR DE MODELO\n${detail}`,
    stats: (s: {
      model: string;
      version: string;
      type: string;
      size: number;
      backend: string;
      cached: boolean;
      loadMs: number;
      warmupMs: number;
      lastMs: number;
      avgMs: number;
      fps: number;
      detections: string;
      state: string;
      scene: string;
    }) =>
      [
        `${s.model} ${s.version} (${s.type}) ${s.size} px`,
        `backend: ${s.backend}  caché: ${s.cached ? 'sí' : 'no'}  carga ${s.loadMs} ms  warm-up ${s.warmupMs} ms`,
        `inferencia ${s.lastMs} ms (prom. 30: ${s.avgMs})  ${s.fps} fps`,
        `detecciones: ${s.detections || '-'}`,
        `estado ${s.state}  ${s.scene}`,
      ].join('\n'),
  },
} as const;
