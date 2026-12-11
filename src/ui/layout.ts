// Builds the screen. All text comes from src/i18n/es.ts.
// DOM order = screen-reader swipe order:
//   Repetir total -> Correcto -> Incorrecto -> (Reportar por voz, stage 5) -> Luz -> Ajustes
import { ES } from '../i18n/es';

export interface Layout {
  video: HTMLVideoElement;
  repeat: HTMLButtonElement;
  correct: HTMLButtonElement;
  incorrect: HTMLButtonElement;
  torch: HTMLButtonElement;
  settings: HTMLButtonElement;
  total: HTMLElement;
  status: HTMLElement;
  devInfo: HTMLElement;
  live: HTMLElement;
  alert: HTMLElement;
  dialog: HTMLDialogElement;
  appVoice: HTMLInputElement;
  vibration: HTMLInputElement;
  closeSettings: HTMLButtonElement;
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
  const torch = button('btn-torch', 'tool', ES.torchShort, ES.torchTurnOn);
  torch.hidden = true; // shown only if the camera has a torch
  const settings = button('btn-settings', 'tool', ES.settings);
  tools.append(torch, settings);

  const devInfo = el('pre', { id: 'dev-info', class: 'dev-info', 'aria-hidden': 'true' });
  devInfo.hidden = true;

  app.append(video, repeat, correct, incorrect, tools, devInfo);

  // Settings dialog (native <dialog>: focus trap and Escape for free).
  const dialog = el('dialog', { id: 'settings-dialog', 'aria-labelledby': 'settings-title' });
  const voiceRow = switchRow('set-app-voice', ES.settingAppVoice);
  const vibRow = switchRow('set-vibration', ES.settingVibration);
  const closeSettings = button('btn-close-settings', 'dialog-close', ES.settingsClose);
  dialog.append(el('h2', { id: 'settings-title' }, ES.settingsTitle), voiceRow.row, vibRow.row, closeSettings);

  // Exactly one polite live region (totals, hints); a separate one for errors.
  const live = el('div', { id: 'live', class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const alert = el('div', { id: 'alert', class: 'sr-only', role: 'alert', 'aria-live': 'assertive', 'aria-atomic': 'true' });

  root.replaceChildren(app, dialog, live, alert);
  return {
    video,
    repeat,
    correct,
    incorrect,
    torch,
    settings,
    total,
    status,
    devInfo,
    live,
    alert,
    dialog,
    appVoice: voiceRow.input,
    vibration: vibRow.input,
    closeSettings,
  };
}
