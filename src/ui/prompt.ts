// Yes/no questions on the big zones: top = repeat the question, bottom-left = Sí,
// bottom-right = No (REQUIREMENTS §8). One question per screen.
import { setZoneMode, type Layout } from './layout';

export class ZonePrompt {
  private resolve: ((yes: boolean) => void) | null = null;
  private question = '';

  constructor(
    private readonly ui: Layout,
    private readonly speak: (text: string) => void,
  ) {}

  get active(): boolean {
    return this.resolve !== null;
  }

  ask(question: string): Promise<boolean> {
    this.cancel();
    this.question = question;
    setZoneMode(this.ui, 'question');
    this.ui.status.textContent = question;
    this.speak(question);
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Routes a zone tap while a question is open. Returns true if it was handled. */
  handle(zone: 'top' | 'yes' | 'no'): boolean {
    if (!this.resolve) return false;
    if (zone === 'top') {
      this.speak(this.question);
      return true;
    }
    const r = this.resolve;
    this.resolve = null;
    setZoneMode(this.ui, 'count');
    r(zone === 'yes');
    return true;
  }

  /** Closes an open question, answering No. */
  cancel(): void {
    if (this.resolve) this.handle('no');
  }
}
