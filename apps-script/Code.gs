/**
 * Billetes HN — reports endpoint (Google Apps Script Web App).
 *
 * Receives JSON reports from the app (POST, text/plain), validates them, saves
 * photos / voice notes to a Drive folder and appends one row per report to a
 * Google Sheet. Deployment steps: see README.md, "Reports backend".
 *
 * Script properties (Project Settings -> Script properties):
 *   DRIVE_FOLDER_ID  folder for media files (a "publico" subfolder is created)
 *   SHEET_ID         spreadsheet for the metadata rows
 *
 * License: AGPL-3.0 (same as the app).
 */

var ALLOWED_TYPES = ['confirm', 'incorrect', 'voice_note', 'benchmark'];
var PARTICIPANT_RE = /^P-[A-Z0-9]{6}$/;
var MAX_IMAGE_BYTES = 3 * 1024 * 1024;
var MAX_AUDIO_BYTES = 2 * 1024 * 1024;
var MAX_BODY_CHARS = 8 * 1024 * 1024; // base64 of 3 MB + 2 MB, plus metadata
var RATE_LIMIT_PER_HOUR = 30;
var SHEET_NAME = 'reportes';
var PUBLIC_FOLDER_NAME = 'publico';

var COLUMNS = [
  'receivedAt', 'timestamp', 'participant', 'type', 'appVersion', 'model', 'modelVersion',
  'predictedTotal', 'predictedItems', 'correct', 'correctTotal', 'confidenceMin',
  'backend', 'inferenceMs', 'inputSize', 'device', 'publicDatasetConsent',
  'imageFileId', 'imageUrl', 'audioFileId', 'audioUrl', 'extra'
];
var KNOWN_FIELDS = [
  'participant', 'type', 'appVersion', 'model', 'modelVersion', 'predicted', 'correct',
  'correctTotal', 'confidenceMin', 'backend', 'inferenceMs', 'inputSize', 'device',
  'timestamp', 'imageBase64', 'audioBase64', 'publicDatasetConsent'
];

function doPost(e) {
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body) return reply_(false, 'empty body');
    if (body.length > MAX_BODY_CHARS) return reply_(false, 'too large');

    var r;
    try {
      r = JSON.parse(body);
    } catch (err) {
      return reply_(false, 'invalid JSON');
    }
    if (!r || typeof r !== 'object') return reply_(false, 'invalid report');
    if (ALLOWED_TYPES.indexOf(r.type) < 0) return reply_(false, 'invalid type');
    if (typeof r.participant !== 'string' || !PARTICIPANT_RE.test(r.participant)) {
      return reply_(false, 'invalid participant');
    }

    var image = null;
    if (r.imageBase64) {
      image = decode_(r.imageBase64);
      if (!image) return reply_(false, 'invalid image encoding');
      if (image.length > MAX_IMAGE_BYTES) return reply_(false, 'image too large');
      if (!isJpeg_(image)) return reply_(false, 'image is not a JPEG');
    }
    var audio = null;
    var audioExt = null;
    if (r.audioBase64) {
      audio = decode_(r.audioBase64);
      if (!audio) return reply_(false, 'invalid audio encoding');
      if (audio.length > MAX_AUDIO_BYTES) return reply_(false, 'audio too large');
      audioExt = audioExtension_(audio);
      if (!audioExt) return reply_(false, 'unknown audio format');
    }

    if (!rateLimitOk_(r.participant)) return reply_(false, 'rate limit');

    var props = PropertiesService.getScriptProperties();
    var folderId = props.getProperty('DRIVE_FOLDER_ID');
    var sheetId = props.getProperty('SHEET_ID');
    if (!folderId || !sheetId) return reply_(false, 'server not configured');

    var isPublic = r.publicDatasetConsent === true && !!image;
    var base = safeName_(r.timestamp) + '_' + r.participant + '_' + r.type;
    var imageFile = null;
    var audioFile = null;
    if (image || audio) {
      var folder = DriveApp.getFolderById(folderId);
      if (image) {
        var imgFolder = isPublic ? publicFolder_(folder) : folder;
        imageFile = imgFolder.createFile(Utilities.newBlob(image, 'image/jpeg', base + '.jpg'));
      }
      if (audio) {
        var mime = { webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4' }[audioExt];
        audioFile = folder.createFile(Utilities.newBlob(audio, mime, base + '.' + audioExt));
      }
    }

    var extra = {};
    Object.keys(r).forEach(function (k) {
      if (KNOWN_FIELDS.indexOf(k) < 0) extra[k] = r[k];
    });

    var row = [
      new Date().toISOString(),
      str_(r.timestamp),
      r.participant,
      r.type,
      str_(r.appVersion),
      str_(r.model),
      str_(r.modelVersion),
      r.predicted && typeof r.predicted.total === 'number' ? r.predicted.total : '',
      r.predicted && r.predicted.items ? JSON.stringify(r.predicted.items) : '',
      typeof r.correct === 'boolean' ? r.correct : '',
      typeof r.correctTotal === 'number' ? r.correctTotal : '',
      typeof r.confidenceMin === 'number' ? r.confidenceMin : '',
      str_(r.backend),
      typeof r.inferenceMs === 'number' ? r.inferenceMs : '',
      typeof r.inputSize === 'number' ? r.inputSize : '',
      str_(r.device).slice(0, 500),
      isPublic,
      imageFile ? imageFile.getId() : '',
      imageFile ? imageFile.getUrl() : '',
      audioFile ? audioFile.getId() : '',
      audioFile ? audioFile.getUrl() : '',
      Object.keys(extra).length ? JSON.stringify(extra).slice(0, 40000) : ''
    ];

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      sheet_(sheetId).appendRow(row);
    } finally {
      lock.releaseLock();
    }
    return reply_(true);
  } catch (err) {
    console.error(err);
    return reply_(false, 'server error');
  }
}

/** Health check: open the Web App URL in a browser. */
function doGet() {
  return reply_(true);
}

/**
 * Deletes every row and file of one participant. Run manually by the maintainer:
 * set the script property DELETE_PARTICIPANT to the code (e.g. P-7KX2QM), then
 * run runDeleteParticipant from the editor.
 */
function runDeleteParticipant() {
  var props = PropertiesService.getScriptProperties();
  var code = props.getProperty('DELETE_PARTICIPANT');
  var result = deleteParticipant(code);
  props.deleteProperty('DELETE_PARTICIPANT');
  console.log(JSON.stringify(result));
}

function deleteParticipant(code) {
  if (typeof code !== 'string' || !PARTICIPANT_RE.test(code)) throw new Error('invalid participant code: ' + code);
  var sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var sheet = sheet_(sheetId);
  var values = sheet.getDataRange().getValues();
  var header = values[0];
  var col = function (name) { return header.indexOf(name); };
  var pCol = col('participant');
  var fileCols = [col('imageFileId'), col('audioFileId')];
  var rows = 0;
  var files = 0;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // Bottom-up so row numbers stay valid while deleting.
    for (var i = values.length - 1; i >= 1; i--) {
      if (values[i][pCol] !== code) continue;
      fileCols.forEach(function (c) {
        var id = c >= 0 ? values[i][c] : '';
        if (!id) return;
        try {
          DriveApp.getFileById(id).setTrashed(true);
          files++;
        } catch (err) {
          console.warn('file not found: ' + id);
        }
      });
      sheet.deleteRow(i + 1);
      rows++;
    }
  } finally {
    lock.releaseLock();
  }
  return { participant: code, rowsDeleted: rows, filesTrashed: files };
}

// ---- helpers ----------------------------------------------------------------

function reply_(ok, error) {
  var body = ok ? { ok: true } : { ok: false, error: error };
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function decode_(b64) {
  if (typeof b64 !== 'string') return null;
  try {
    return Utilities.base64Decode(b64);
  } catch (err) {
    return null;
  }
}

/** Apps Script bytes are signed (-128..127). */
function u8_(b) {
  return b < 0 ? b + 256 : b;
}

function isJpeg_(bytes) {
  return bytes.length > 3 && u8_(bytes[0]) === 0xff && u8_(bytes[1]) === 0xd8 && u8_(bytes[2]) === 0xff;
}

function audioExtension_(bytes) {
  if (bytes.length < 12) return null;
  var b = function (i) { return u8_(bytes[i]); };
  if (b(0) === 0x1a && b(1) === 0x45 && b(2) === 0xdf && b(3) === 0xa3) return 'webm'; // EBML
  if (b(0) === 0x4f && b(1) === 0x67 && b(2) === 0x67 && b(3) === 0x53) return 'ogg'; // "OggS"
  if (b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70) return 'm4a'; // "ftyp" (Safari)
  return null;
}

function rateLimitOk_(participant) {
  var cache = CacheService.getScriptCache();
  var key = 'rl:' + participant;
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var n = Number(cache.get(key) || 0);
    if (n >= RATE_LIMIT_PER_HOUR) return false;
    // Simple fixed window: the hour restarts with each new count (approximate).
    cache.put(key, String(n + 1), 3600);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function publicFolder_(parent) {
  var it = parent.getFoldersByName(PUBLIC_FOLDER_NAME);
  return it.hasNext() ? it.next() : parent.createFolder(PUBLIC_FOLDER_NAME);
}

function sheet_(sheetId) {
  var ss = SpreadsheetApp.openById(sheetId);
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function safeName_(ts) {
  var s = typeof ts === 'string' && ts ? ts : new Date().toISOString();
  return s.replace(/[^0-9A-Za-z]/g, '').slice(0, 20);
}

/** Text for a cell. A leading = + - @ would make Sheets evaluate it as a formula. */
function str_(v) {
  var s = v === undefined || v === null ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
