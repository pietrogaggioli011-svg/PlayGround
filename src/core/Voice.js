// Voce italiana di A.U.R.A. tramite Web Speech API (sintesi vocale del sistema/browser).
// Sceglie automaticamente la migliore voce italiana disponibile (preferendo voci femminili "naturali")
// oppure quella selezionata nelle impostazioni. Se il browser non ha la sintesi vocale, resta silenziosa.
import { settings } from './Settings.js';
import { audio } from './Audio.js';

const PREFERRED = ['natural', 'neural', 'online', 'google', 'elsa', 'isabella', 'alice', 'federica', 'paola', 'silvia', 'giulia', 'francesca', 'bianca', 'carla', 'emma'];
// Intonazione per emozione: [velocità, tono]. Dà carattere alla voce di A.U.R.A.
export const PROSODY = {
  neutral: [1.04, 1.02], excited: [1.14, 1.1], calm: [0.98, 1.0], concerned: [0.97, 0.94],
  sarcastic: [1.0, 1.07], proud: [1.03, 1.06], urgent: [1.17, 1.04], warm: [0.99, 1.04],
};
const MALE = ['diego', 'cosimo', 'luca', 'giuseppe', 'benigno', 'calogero', 'gianni', 'roberto', 'rinaldo'];

class VoiceSystem {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = [];
    this.speaking = false;
    this.listeners = new Set();
    if (this.synth) {
      this._load();
      this.synth.addEventListener?.('voiceschanged', () => this._load());
      // Alcuni browser popolano le voci in ritardo.
      setTimeout(() => this._load(), 500);
      setTimeout(() => this._load(), 2000);
    }
  }

  get supported() { return !!this.synth; }

  _load() {
    try { this.voices = this.synth.getVoices() || []; } catch { this.voices = []; }
    for (const fn of this.listeners) fn(this.italian());
  }
  onVoices(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  italian() { return this.voices.filter((v) => /^it([-_]|$)/i.test(v.lang)); }

  _score(v) {
    const n = v.name.toLowerCase();
    let s = 0;
    PREFERRED.forEach((k, i) => { if (n.includes(k)) s += 20 - i * 0.5; });
    if (MALE.some((k) => n.includes(k))) s -= 15;
    if (/^it-it/i.test(v.lang)) s += 3;
    if (v.localService === false) s += 2; // le voci di rete sono di solito più naturali
    return s;
  }

  pick() {
    const name = settings.get('voiceName');
    const it = this.italian();
    if (name) { const v = this.voices.find((x) => x.name === name); if (v) return v; }
    if (!it.length) return null;
    return [...it].sort((a, b) => this._score(b) - this._score(a))[0];
  }

  /** Pronuncia una frase. Chiama onend al termine (o subito se la voce è disattivata/non disponibile). */
  speak(text, { onend, beep = true, interrupt = false, emotion = 'neutral' } = {}) {
    const done = () => { this.speaking = false; onend?.(); };
    if (!this.synth || !settings.get('voice')) { done(); return false; }
    const vol = settings.get('voiceVol') * Math.pow(settings.get('master'), 1.5);
    if (vol <= 0.01) { done(); return false; }
    if (interrupt) this.synth.cancel();
    const u = new SpeechSynthesisUtterance(this._clean(text));
    u.lang = 'it-IT';
    const v = this.pick();
    if (v) u.voice = v;
    const [rate, pitch] = PROSODY[emotion] || PROSODY.neutral;
    u.rate = rate;
    u.pitch = pitch;
    u.volume = Math.min(1, vol);
    let finished = false;
    const end = () => { if (!finished) { finished = true; done(); } };
    u.onend = end;
    u.onerror = end;
    // Sicurezza: alcuni motori non emettono onend.
    setTimeout(end, 1500 + text.length * 110);
    if (beep) audio.play('comm');
    this.speaking = true;
    setTimeout(() => { try { this.synth.speak(u); } catch { end(); } }, beep ? 160 : 0);
    return true;
  }

  // Rende la pronuncia più naturale: sigle e simboli letti correttamente.
  _clean(t) {
    return t
      .replace(/A\.U\.R\.A\./g, 'Aura')
      .replace(/×2/g, 'per due')
      .replace(/\bkm\/h\b/g, 'chilometri orari')
      .replace(/\bMk-VII\b/g, 'Mark sette')
      .replace(/\bSHIFT\b/g, 'Shift')
      .replace(/\bSPAZIO\b/g, 'spazio')
      .replace(/\bTITAN\b/g, 'Titan')
      .replace(/\bCORVO-X\b/g, 'Corvo X')
      .replace(/\bF\b/g, 'effe')
      .replace(/\bX\b/g, 'ics')
      .replace(/\bW\b/g, 'vu doppia');
  }

  stop() { try { this.synth?.cancel(); } catch { /* ignora */ } this.speaking = false; }
  pause() { try { this.synth?.pause(); } catch { /* ignora */ } }
  resume() { try { this.synth?.resume(); } catch { /* ignora */ } }
}

export const voice = new VoiceSystem();
