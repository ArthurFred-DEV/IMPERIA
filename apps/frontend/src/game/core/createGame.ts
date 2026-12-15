import Phaser from "phaser";

import { createGameConfig } from "../config";

let game: Phaser.Game | undefined;

export const createGame = (parent: string) => {
  if (game) {
    return game;
  }

  game = new Phaser.Game(createGameConfig(parent));
  return game;
};
