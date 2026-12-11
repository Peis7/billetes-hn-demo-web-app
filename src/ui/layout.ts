// Builds the screen. All text comes from src/i18n/es.ts.
// DOM order = screen-reader swipe order:
//   Repetir total -> Correcto -> Incorrecto -> Reportar por voz -> Luz -> Ajustes
import { ES } from '../i18n/es';

export interface Layout {
  video: HTMLVideoElement;
  repeat: HTMLButtonElement;
  correct: HTMLButtonElement;
  incorrect: HTMLButtonElement;
  voiceNote: HTMLButtonElement;
  torch: HTMLButtonElement;
  settings: HTMLButtonElement;
  total: HTMLElement;
  status: HTMLElement;
  live: HTMLElement;
  alert: HTMLElement;
  dialog: HTMLDialogElement;
  appVoice: HTMLInputElement;
  vibration: HTMLInputElement;
  closeSettings: HTMLButtonElement;
  permissions: HTMLButtonElement;
  participantCode: HTMLButtonElement;
  sourceLink: HTMLAnchorElement;
  amountDialog: HTMLDialogElement;
  amountForm: HTMLFormElement;
  amountInput: HTMLInputElement;
  amountError: HTMLElement;
  amountCancel: HTMLButtonElement;
}

export type ZoneMode = 'count' | 'question';

/** Relabels the three zones: counting (Repetir/Correcto/Incorrecto) or a yes/no question. */
export function setZoneMode(ui: Layout, mode: ZoneMode): void {
  const q = mode === 'question';
  ui.repeat.setAttribute('aria-label', q ? ES.repeatQuestion : ES.repeatTotal);
  ui.correct.textContent = q ? ES.yes : ES.correct;
  ui.incorrect.textContent = q ? ES.no : ES.incorrect;
  ui.total.hidden = q;
  document.getElementById('app')?.classList.toggle('mode-question', q);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(id: string, cls: string, label: string, ariaLabel?: string): HTMLButtonElement {
  return el('button', { id, type: 'button', class: cls, 'aria-label': ariaLabel }, label);
}

function switchRow(id: string, label: string): { row: HTMLElement; input: HTMLInputElement } {
  const row = el('label', { class: 'switch-row', for: id });
  const input = el('input', { id, type: 'checkbox', role: 'switch' });
  row.append(input, el('span', {}, label));
  return { row, input };
}

export function buildLayout(root: HTMLElement): Layout {
  const app = el('main', { id: 'app' });

  // Decorative camera preview behind the top zone.
  const video = el('video', { id: 'preview', 'aria-hidden': 'true', muted: '', playsinline: '' });

  // Top zone: the visible total and status are aria-hidden because the live
  // region already speaks them; the button's name is just "Repetir total".
  const repeat = button('btn-repeat', 'zone zone-top', '', ES.repeatTotal);
  const total = el('span', { class: 'total', 'aria-hidden': 'true' });
  const status = el('span', { class: 'status', 'aria-hidden': 'true' });
  repeat.append(total, status);

  const correct = button('btn-correct', 'zone zone-correct', ES.correct);
  const incorrect = button('btn-incorrect', 'zone zone-incorrect', ES.incorrect);

  const tools = el('div', { class: 'tools' });
  // Visually small; the long press on the top zone does the same thing.
  const voiceNote = button('btn-voice-note', 'tool', ES.voiceNoteIcon, ES.voiceNoteButton);
  const torch = button('btn-torch', 'tool', ES.torchShort, ES.torchTurnOn);
  torch.hidden = true; // shown only if the camera has a torch
  const settings = button('btn-settings', 'tool', ES.settings);
  tools.append(voiceNote, torch, settings);

  app.append(video, repeat, correct, incorrect, tools);

  // Settings dialog (native <dialog>: focus trap and Escape for free).
  const dialog = el('dialog', { id: 'settings-dialog', 'aria-labelledby': 'settings-title' });
  const voiceRow = switchRow('set-app-voice', ES.settingAppVoice);
  const vibRow = switchRow('set-vibration', ES.settingVibration);
  const permissions = button('btn-permissions', 'dialog-button', ES.settingsPermissions);
  const participantCode = button('btn-participant', 'dialog-button code', '');
  const sourceLink = el('a', { class: 'dialog-link', target: '_blank', rel: 'noopener' }, ES.sourceCode);
  const closeSettings = button('btn-close-settings', 'dialog-close', ES.settingsClose);
  dialog.append(
    el('h2', { id: 'settings-title' }, ES.settingsTitle),
    voiceRow.row,
    vibRow.row,
    permissions,
    participantCode,
    sourceLink,
    closeSettings,
  );

  // Typed amount (fallback when speech recognition is not used or fails).
  const amountDialog = el('dialog', { id: 'amount-dialog', 'aria-labelledby': 'amount-label' });
  const amountForm = el('form', { method: 'dialog', novalidate: '' });
  const amountLabel = el('label', { id: 'amount-label', for: 'amount-input' }, ES.amountFieldLabel);
  const amountInput = el('input', {
    id: 'amount-input',
    type: 'text',
    inputmode: 'numeric',
    pattern: '[0-9]*',
    autocomplete: 'off',
    'aria-describedby': 'amount-error',
  });
  const amountError = el('p', { id: 'amount-error', class: 'field-error' });
  const amountSend = el('button', { type: 'submit', class: 'dialog-button' }, ES.send);
  const amountCancel = button('btn-amount-cancel', 'dialog-close', ES.cancel);
  amountForm.append(amountLabel, amountInput, amountError, amountSend, amountCancel);
  amountDialog.append(amountForm);

  // Exactly one polite live region (totals, hints); a separate one for errors.
  const live = el('div', { id: 'live', class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const alert = el('div', { id: 'alert', class: 'sr-only', role: 'alert', 'aria-live': 'assertive', 'aria-atomic': 'true' });

  root.replaceChildren(app, dialog, amountDialog, live, alert);
  return {
    video,
    repeat,
    correct,
    incorrect,
    voiceNote,
    torch,
    settings,
    total,
    status,
    live,
    alert,
    dialog,
    appVoice: voiceRow.input,
    vibration: vibRow.input,
    closeSettings,
    permissions,
    participantCode,
    sourceLink,
    amountDialog,
    amountForm,
    amountInput,
    amountError,
    amountCancel,
  };
}
