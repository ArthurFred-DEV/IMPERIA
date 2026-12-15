import "./style.css";
import { createGame } from "./game/core/createGame";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Elemento #app nao encontrado.");
}

app.innerHTML = `
  <main id="game-shell" class="game-shell" aria-label="IMPERIA">
    <div id="game-root" class="game-container"></div>
    <div id="volume-panel" aria-label="Controle de volume">
      <input id="volume-slider" type="range" min="0" max="1" step="0.01" value="0.5" aria-label="Volume da música" />
    </div>
  </main>
`;

createGame("game-root");
