// Feedback flows (REQUIREMENTS §9): Correcto, Incorrecto (amount by voice or
// keyboard + optional photo), voice notes, sending and the offline queue.
// DOM-facing glue; the pure parts live in report.ts, number-parse.ts, consent.ts.
import { CONFIG } from '../config';
import { ES } from '../i18n/es';
import type { Layout } from '../ui/layout';
import type { ZonePrompt } from '../ui/prompt';
import type { AnnounceKind } from '../a11y/announcer';
import { devLog, devError } from '../dev/mode';
import type { Consent } from './consent';
import { parseAmount } from './number-parse';
import { recognizeOnce, speechRecognitionAvailable } from './speech-input';
import { blobToBase64, playTone, startRecording, voiceNoteSupported, type Recording } from './voice-note';
import type { FrameSnapshot } from './frame-snapshot';
import {
  buildReport,
  enqueueReport,
  flushQueue,
  sendReport,
  type PredictedTotal,
  type Report,
  type ReportContext,
  type ReportStore,
  type ReportType,
} from './report';

export interface FeedbackDeps {
  ui: Layout;
  prompt: ZonePrompt;
  announce: (text: string, kind?: AnnounceKind) => void;
  consent: () => Consent;
  context: () => ReportContext | null;
  lastTotal: () => PredictedTotal | null;
  snapshot: FrameSnapshot;
  queue: ReportStore;
  pause: (reason: string) => void;
  resume: (reason: string) => void;
  /** Called when the user answered the current total. */
  answered: () => void;
}

type Outcome = 'sent' | 'queued' | 'rejected' | 'disabled';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Rough time for a screen reader / voice to say `text`, so we don't record over it. */
const speakTime = (text: string) => 600 + text.length * 65;

export class FeedbackController {
  private busy = false;
  private recording: Recording | null = null;
  private voiceStarting = false;
  private voiceReleased = false;
  private flushing = false;

  constructor(private readonly d: FeedbackDeps) {}

  get reporting(): boolean {
    return this.busy;
  }

  // ---- Correcto ------------------------------------------------------------------
  confirm(): void {
    const predicted = this.d.lastTotal();
    if (!predicted) {
      this.d.announce(ES.noTotalYet);
      return;
    }
    this.d.answered();
    this.d.announce(ES.thanks);
    void this.submit(this.build('confirm', predicted, { correct: true }));
  }

  // ---- Incorrecto ----------------------------------------------------------------
  async incorrect(): Promise<void> {
    const predicted = this.d.lastTotal();
    if (!predicted) {
      this.d.announce(ES.noTotalYet);
      return;
    }
    if (this.busy) return;
    this.busy = true;
    this.d.pause('report');
    try {
      this.d.answered();
      const amount = await this.askAmount();
      if (amount === null) {
        this.d.ui.status.textContent = ES.reportCancelled;
        this.d.announce(ES.reportCancelled);
        return;
      }
      const consent = this.d.consent();
      const image = consent.photo ? ((await this.d.snapshot.jpegBase64()) ?? undefined) : undefined;
      const report = this.build('incorrect', predicted, {
        correct: false,
        correctTotal: amount,
        imageBase64: image,
        publicDatasetConsent: consent.publicDataset,
      });
      this.announceOutcome(await this.submit(report));
    } finally {
      this.busy = false;
      this.d.resume('report');
    }
  }

  private async askAmount(): Promise<number | null> {
    const useVoice = this.d.consent().speech && speechRecognitionAvailable() && navigator.onLine;
    if (useVoice) {
      let prefix = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const ask = prefix + ES.askAmount;
        this.d.ui.status.textContent = ES.askAmount;
        this.d.announce(ask);
        await sleep(speakTime(ask));
        let heard: string[];
        try {
          heard = await recognizeOnce('es-419');
        } catch (e) {
          devError('speech recognition not allowed:', e);
          this.d.announce(ES.errMicDenied, 'error');
          break;
        }
        devLog('heard:', heard);
        const amount = heard.map(parseAmount).find((n) => n !== null) ?? null;
        if (amount === null) {
          prefix = `${ES.notUnderstood} `;
          continue;
        }
        if (await this.d.prompt.ask(ES.heardAmount(amount))) return amount;
        prefix = '';
      }
    }
    return this.askTypedAmount();
  }

  private askTypedAmount(): Promise<number | null> {
    const { amountDialog, amountForm, amountInput, amountError, amountCancel } = this.d.ui;
    amountInput.value = '';
    amountError.textContent = '';
    return new Promise((resolve) => {
      let result: number | null = null;
      const onSubmit = (e: SubmitEvent) => {
        e.preventDefault();
        const n = /^\s*\d+\s*$/.test(amountInput.value) ? parseAmount(amountInput.value) : null;
        if (n === null) {
          amountError.textContent = ES.amountInvalid;
          this.d.announce(ES.amountInvalid);
          amountInput.focus();
          return;
        }
        result = n;
        amountDialog.close();
      };
      const onCancel = () => amountDialog.close();
      const onClose = () => {
        amountForm.removeEventListener('submit', onSubmit);
        amountCancel.removeEventListener('click', onCancel);
        resolve(result);
      };
      amountForm.addEventListener('submit', onSubmit);
      amountCancel.addEventListener('click', onCancel);
      amountDialog.addEventListener('close', onClose, { once: true });
      amountDialog.showModal();
      amountInput.focus();
      this.d.announce(ES.typeAmount);
    });
  }

  // ---- Voice note ----------------------------------------------------------------
  get recordingVoice(): boolean {
    return this.recording !== null || this.voiceStarting;
  }

  /** `hold` = long press on the top zone; `tap` = the "Reportar por voz" button. */
  async startVoiceNote(mode: 'hold' | 'tap'): Promise<void> {
    if (this.recordingVoice || this.busy) return;
    if (!this.d.consent().voiceNote) {
      this.d.announce(ES.voiceNoteNeedsConsent);
      return;
    }
    if (!voiceNoteSupported()) {
      this.d.announce(ES.errVoiceNote, 'error');
      return;
    }
    this.voiceStarting = true;
    this.voiceReleased = false;
    this.d.pause('voice');
    const intro = mode === 'hold' ? ES.voiceNoteStartHold : ES.voiceNoteStartTap;
    this.d.announce(intro);
    await sleep(speakTime(intro));
    if (this.voiceReleased) {
      // Released before recording started: nothing to send.
      this.voiceStarting = false;
      this.d.resume('voice');
      return;
    }
    try {
      await playTone();
      this.recording = await startRecording(CONFIG.MAX_VOICE_NOTE_S, () => void this.stopVoiceNote());
      this.d.ui.voiceNote.classList.add('recording');
    } catch (e) {
      devError('voice note failed:', e);
      this.d.announce(e instanceof DOMException && e.name === 'NotAllowedError' ? ES.errMicDenied : ES.errVoiceNote, 'error');
      this.d.resume('voice');
    } finally {
      this.voiceStarting = false;
    }
    // Released while the mic was opening (hold mode).
    if (this.voiceReleased && mode === 'hold') await this.stopVoiceNote();
  }

  async stopVoiceNote(): Promise<void> {
    if (!this.recording) {
      this.voiceReleased = true;
      return;
    }
    const rec = this.recording;
    this.recording = null;
    this.d.ui.voiceNote.classList.remove('recording');
    const blob = await rec.stop();
    this.d.resume('voice');
    if (!blob) return;
    const report = this.build('voice_note', this.d.lastTotal(), { audioBase64: await blobToBase64(blob) });
    this.announceOutcome(await this.submit(report));
  }

  // ---- Sending ---------------------------------------------------------------------
  private build(type: ReportType, predicted: PredictedTotal | null, extra: Parameters<typeof buildReport>[3]): Report | null {
    const ctx = this.d.context();
    return ctx ? buildReport(ctx, type, predicted, extra) : null;
  }

  async submit(report: Report | null): Promise<Outcome> {
    if (!report) return 'rejected';
    if (!CONFIG.REPORT_ENDPOINT) {
      devLog('REPORT_ENDPOINT is empty: report not sent', { ...report, imageBase64: !!report.imageBase64, audioBase64: !!report.audioBase64 });
      return 'disabled';
    }
    const result = navigator.onLine ? await sendReport(CONFIG.REPORT_ENDPOINT, report, fetch) : 'retry';
    if (result === 'retry') {
      try {
        await enqueueReport(this.d.queue, report);
        return 'queued';
      } catch (e) {
        devError('could not queue report:', e);
        return 'rejected';
      }
    }
    if (result === 'sent') void this.flush(); // we are online: send any backlog
    return result;
  }

  private announceOutcome(o: Outcome): void {
    const text = { sent: ES.reportSent, queued: ES.reportQueued, rejected: ES.reportFailed, disabled: ES.thanks }[o];
    this.d.ui.status.textContent = text;
    this.d.announce(text, o === 'rejected' ? 'error' : 'info');
  }

  /** Sends queued reports (on startup and when the connection comes back). */
  async flush(): Promise<void> {
    if (this.flushing || !CONFIG.REPORT_ENDPOINT || !navigator.onLine) return;
    this.flushing = true;
    try {
      const r = await flushQueue(this.d.queue, (rep) => sendReport(CONFIG.REPORT_ENDPOINT, rep, fetch));
      if (r.sent || r.dropped) devLog('queue flushed', r);
    } catch (e) {
      devError('queue flush failed:', e);
    } finally {
      this.flushing = false;
    }
  }
}
