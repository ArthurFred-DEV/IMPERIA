import Phaser from "phaser";

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super("preload");
  }

  create() {
    this.add
      .text(640, 360, "Preparando gabinete do IMPERIA...", {
        fontFamily: "Georgia",
        fontSize: "28px",
        color: "#f2e4c8"
      })
      .setOrigin(0.5);

    this.time.delayedCall(350, () => {
      this.scene.start("office");
    });
  }
}
