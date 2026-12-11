// Developer layer (?dev=1): boxes over the preview, live stats, tuning controls,
// benchmark and helper mode (REQUIREMENTS §11). Only created in dev mode, so
// it never reaches the screen-reader order of the normal app. When created it
// is a collapsible panel placed after the main zones in the DOM.
import { ES } from '../i18n/es';
import { safeLocalStorage } from '../storage';

export interface Tuning {
  confianza: number;
  nmsIou: number;
  estable: number;
  areaMinPct: number;
}

export interface DevPanelCallbacks {
  onModel(id: string): void;
  onInputSize(size: number): void;
  /** `tuning` was changed in place. `key` says which value. */
  onTuning(key: keyof Tuning): void;
  onResetTuning(): void;
  onBenchmark(): void;
}

export const INPUT_SIZES = [320, 416, 640] as const;
const HELPER_KEY = 'billetes-hn.dev.helper';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, text?: string) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

interface Slider {
  row: HTMLElement;
  input: HTMLInputElement;
  value: HTMLOutputElement;
}

function slider(id: string, label: string, min: number, max: number, step: number, decimals: number): Slider {
  const row = el('div', { class: 'dev-row' });
  const lab = el('label', { for: id }, label);
  const input = el('input', { id, type: 'range', min: String(min), max: String(max), step: String(step) });
  const value = el('output', { for: id });
  const sync = () => (value.textContent = Number(input.value).toFixed(decimals));
  input.addEventListener('input', sync);
  row.append(lab, input, value);
  return { row, input, value };
}

export class DevPanel {
  readonly canvas: HTMLCanvasElement;
  private readonly stats: HTMLElement;
  private readonly details: HTMLDetailsElement;
  private readonly controls: HTMLElement;
  private readonly modelSelect: HTMLSelectElement;
  private readonly sizeSelect: HTMLSelectElement;
  private readonly sizeNote: HTMLElement;
  private readonly iouNote: HTMLElement;
  private readonly sliders: Record<keyof Tuning, Slider>;
  private readonly benchButton: HTMLButtonElement;
  private readonly benchOut: HTMLElement;
  private readonly helper: HTMLInputElement;

  constructor(
    app: HTMLElement,
    previewArea: HTMLElement,
    private readonly tuning: Tuning,
    cb: DevPanelCallbacks,
  ) {
    // Boxes: canvas over the preview, below the "Repetir total" zone.
    this.canvas = el('canvas', { class: 'dev-overlay', 'aria-hidden': 'true' });
    previewArea.after(this.canvas);

    // Live stats (visual; the panel below is the accessible part).
    this.stats = el('pre', { class: 'dev-info', 'aria-hidden': 'true' });

    this.details = el('details', { class: 'dev-panel' });
    this.details.append(el('summary', {}, ES.dev.panel));
    this.controls = el('div', { class: 'dev-controls' });

    this.modelSelect = el('select', { id: 'dev-model' });
    this.modelSelect.addEventListener('change', () => cb.onModel(this.modelSelect.value));
    const modelRow = el('div', { class: 'dev-row' });
    modelRow.append(el('label', { for: 'dev-model' }, ES.dev.model), this.modelSelect);

    this.sizeSelect = el('select', { id: 'dev-size' });
    for (const s of INPUT_SIZES) this.sizeSelect.append(el('option', { value: String(s) }, `${s} px`));
    this.sizeSelect.addEventListener('change', () => cb.onInputSize(Number(this.sizeSelect.value)));
    const sizeRow = el('div', { class: 'dev-row' });
    this.sizeNote = el('p', { class: 'dev-note' });
    sizeRow.append(el('label', { for: 'dev-size' }, ES.dev.inputSize), this.sizeSelect);

    this.sliders = {
      confianza: slider('dev-conf', ES.dev.confidence, 0.25, 0.95, 0.01, 2),
      nmsIou: slider('dev-iou', ES.dev.iou, 0.3, 0.95, 0.05, 2),
      estable: slider('dev-stable', ES.dev.stable, 2, 20, 1, 0),
      areaMinPct: slider('dev-area', ES.dev.areaMin, 0, 10, 0.5, 1),
    };
    for (const key of Object.keys(this.sliders) as (keyof Tuning)[]) {
      this.sliders[key].input.addEventListener('change', () => {
        this.tuning[key] = Number(this.sliders[key].input.value);
        cb.onTuning(key);
      });
    }
    this.iouNote = el('p', { class: 'dev-note' }, ES.dev.iouOnlyRaw);
    const reset = el('button', { type: 'button', class: 'dev-button' }, ES.dev.resetTuning);
    reset.addEventListener('click', () => {
      cb.onResetTuning();
      this.syncSliders();
    });

    this.controls.append(
      modelRow,
      sizeRow,
      this.sizeNote,
      this.sliders.confianza.row,
      this.sliders.nmsIou.row,
      this.iouNote,
      this.sliders.estable.row,
      this.sliders.areaMinPct.row,
      reset,
    );

    // Benchmark and helper mode stay visible in helper mode.
    this.benchButton = el('button', { type: 'button', class: 'dev-button' }, ES.dev.benchmark);
    this.benchButton.addEventListener('click', () => cb.onBenchmark());
    this.benchOut = el('p', { class: 'dev-note', role: 'status' });
    const helperRow = el('label', { class: 'dev-row dev-check', for: 'dev-helper' });
    this.helper = el('input', { id: 'dev-helper', type: 'checkbox' });
    helperRow.append(this.helper, el('span', {}, ES.dev.helperMode));
    const store = safeLocalStorage();
    this.helper.checked = store?.getItem(HELPER_KEY) === '1';
    this.helper.addEventListener('change', () => {
      store?.setItem(HELPER_KEY, this.helper.checked ? '1' : '0');
      this.applyHelper();
    });

    this.details.append(this.controls, this.benchButton, this.benchOut, helperRow);
    app.append(this.stats, this.details);
    this.syncSliders();
    this.applyHelper();
  }

  private applyHelper(): void {
    this.controls.hidden = this.helper.checked;
  }

  syncSliders(): void {
    for (const key of Object.keys(this.sliders) as (keyof Tuning)[]) {
      const s = this.sliders[key];
      s.input.value = String(this.tuning[key]);
      s.input.dispatchEvent(new Event('input'));
    }
  }

  setModels(ids: readonly string[], current: string): void {
    this.modelSelect.replaceChildren(...ids.map((id) => el('option', { value: id }, id)));
    this.modelSelect.value = current;
  }

  /** After a model is loaded: which sizes it accepts and whether NMS applies. */
  setModelInfo(isRaw: boolean, inputDims: readonly (number | null)[] | null, inputSize: number): void {
    const fixed = typeof inputDims?.[2] === 'number' ? inputDims[2] : null;
    for (const opt of Array.from(this.sizeSelect.options)) {
      opt.disabled = fixed !== null && Number(opt.value) !== fixed;
    }
    this.sizeSelect.value = String(inputSize);
    this.sizeNote.textContent = fixed !== null ? ES.dev.sizeFixed(fixed) : '';
    this.sizeNote.hidden = fixed === null;
    this.sliders.nmsIou.input.disabled = !isRaw;
    this.iouNote.hidden = isRaw;
  }

  setBusy(busy: boolean): void {
    this.modelSelect.disabled = busy;
    this.sizeSelect.disabled = busy;
    this.benchButton.disabled = busy;
  }

  setStats(text: string): void {
    this.stats.textContent = text;
  }

  setBenchmark(text: string): void {
    this.benchOut.textContent = text;
  }
}
