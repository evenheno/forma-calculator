/** Local synthesis only. All calls originate in click or keyboard handlers. */
type Pulse = readonly [pitch: number, endPitch: number, length: number, delay: number, level: number];

const cues: Record<string, readonly Pulse[]> = {
  key: [[880, 320, 0.036, 0, 0.065]],
  operator: [[620, 240, 0.055, 0, 0.075]],
  erase: [[360, 160, 0.065, 0, 0.070]],
  result: [[660, 660, 0.105, 0, 0.055], [990, 990, 0.130, 0.045, 0.045]],
  error: [[330, 290, 0.085, 0, 0.068], [220, 185, 0.105, 0.078, 0.063]]
};

export class KeySounds {
  private context?: AudioContext;
  private readonly voices = new Set<OscillatorNode>();
  private generation = 0;

  mute() {
    this.generation++;
    for (const oscillator of this.voices) oscillator.stop();
    this.voices.clear();
  }

  private pulse(ctx: AudioContext, [from, to, duration, delay, level]: Pulse) {
    const start = ctx.currentTime + delay;
    const end = start + duration;
    const oscillator = ctx.createOscillator();
    const volume = ctx.createGain();
    oscillator.type = duration < 0.08 ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(level, start + 0.003);
    volume.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(volume);
    volume.connect(ctx.destination);
    oscillator.onended = () => {
      this.voices.delete(oscillator);
      oscillator.disconnect();
      volume.disconnect();
    };
    oscillator.start(start);
    this.voices.add(oscillator);
    oscillator.stop(end + 0.004);
  }

  /** Drop delayed clicks if the user muted audio or typed again while resuming. */
  async play(key: string, failed = false): Promise<boolean> {
    const request = ++this.generation;
    try {
      if (!this.context || this.context.state === 'closed') this.context = new AudioContext();
      const ctx = this.context;
      if (ctx.state !== 'running') await ctx.resume();
      if (request !== this.generation) return true;
      if (ctx.state !== 'running') return false;
      const cue = failed ? 'error' : key === '=' ? 'result'
        : key === 'Backspace' || key === 'Escape' ? 'erase'
        : /^[0-9.]$/.test(key) ? 'key' : 'operator';
      for (const pulse of cues[cue]!) {
        if (this.voices.size < 8) this.pulse(ctx, pulse);
      }
      return true;
    } catch {
      return request !== this.generation;
    }
  }
}
