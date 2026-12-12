// Stato centralizzato della partita. reset() riporta tutto a una situazione pulita.
class GameStateImpl {
  constructor() { this.reset(); }

  reset() {
    this.mode = 'menu'; // menu | playing | paused | victory | defeat
    this.heroId = 'ironman';
    this.time = 0; // secondi di gioco trascorsi
    this.hour = 17.4; // ora del giorno (0-24)
    this.timeScale = 1;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.style = 0; // punti stile (rango D-S)
    this.styleRank = 'D';
    this.bestRank = 'D';
    this.parries = 0;
    this.wave = 0;
    this.totalWaves = 0;
    this.enemiesAlive = 0;
    this.enemiesRemaining = 0;
    this.lockTargetId = null;
    this.objective = '';
  }
}

export const GameState = new GameStateImpl();
