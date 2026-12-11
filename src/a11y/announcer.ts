// Minimal announcer (stage 1). Stage 4 adds the optional app voice (speechSynthesis)
// and hint rate-limiting. One polite live region for totals/hints; a separate
// assertive region used only for errors.

let polite: HTMLElement | null = null;
let assertive: HTMLElement | null = null;

export function initAnnouncer(politeEl: HTMLElement, assertiveEl: HTMLElement): void {
  polite = politeEl;
  assertive = assertiveEl;
}

function write(el: HTMLElement | null, text: string): void {
  if (!el) return;
  // Clear first so repeating the same text is announced again.
  el.textContent = '';
  window.setTimeout(() => {
    el.textContent = text;
  }, 50);
}

export function announce(text: string): void {
  write(polite, text);
}

export function announceError(text: string): void {
  write(assertive, text);
}
