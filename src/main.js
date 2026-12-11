// Punto di ingresso: crea il gioco, l'interfaccia ed espone gli hook per i test automatici.
import './ui/style.css';
import { Game } from './core/Game.js';
import { UI } from './ui/UI.js';

const game = new Game(document.getElementById('app'), document.getElementById('ui'));
const ui = new UI(document.getElementById('ui'), game);
game.addSystem(ui);
game.ui = ui;

// Click sul canvas durante il gioco: cattura il mouse.
game.render.renderer.domElement.addEventListener('click', () => {
  if (game.hero && !game.input.locked) game.input.requestLock();
});

window.__game = game;
window.render_game_to_text = () => game.textState();
window.advanceTime = (ms) => game.advanceTime(ms);
