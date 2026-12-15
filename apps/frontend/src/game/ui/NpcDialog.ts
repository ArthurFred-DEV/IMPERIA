import type Phaser from "phaser";

type NpcDialogOptions = {
  x?: number;
  y?: number;
  panelWidth?: number;
  panelHeight?: number;
  portraitKey: string;
  portraitSize?: { width: number; height: number };
  title?: string;
  bodyText: string;
  closeOnOverlay?: boolean;
};

export class NpcDialog {
  private scene: Phaser.Scene;
  private opts: NpcDialogOptions;
  private container?: Phaser.GameObjects.Container;
  private overlay?: Phaser.GameObjects.Rectangle;
  private openFlag = false;

  /** CASO FOR USAR O DIALOG CENTRALIZADO, DESCOMENTAR ESSE CONSTRUCTOR E COMENTAR O OUTRO
   * constructor(scene: Phaser.Scene, opts: NpcDialogOptions) {
    this.scene = scene;
    this.opts = {
      x: 640,
      y: 360,
      panelWidth: 700,
      panelHeight: 220,
      portraitSize: { width: 140, height: 140 },
      title: "",
      closeOnOverlay: true,
      ...opts
    };
   */
  constructor(scene: Phaser.Scene, opts: NpcDialogOptions) {
    this.scene = scene;
    this.opts = {
      x: 640,
      y: 560,
      panelWidth: 700,
      panelHeight: 220,
      portraitSize: { width: 140, height: 140 },
      title: "",
      closeOnOverlay: true,
      ...opts
    };
  }

  show() {
    if (this.openFlag) return;
    this.openFlag = true;

    const { x, y, panelWidth, panelHeight, portraitKey, portraitSize, title, bodyText } = this.opts;

    this.overlay = this.scene.add.rectangle(640, 360, 1280, 720, 0x000000, 0.5).setInteractive();

    const panel = this.scene.add
      .rectangle(x!, y!, panelWidth!, panelHeight!, 0x2b1f18, 0.98)
      .setStrokeStyle(2, 0xa17f63);

    const portrait = this.scene.add
      .image((x! - panelWidth! / 2) + 120, y!, portraitKey)
      .setDisplaySize(portraitSize!.width, portraitSize!.height)
      .setOrigin(0.5);

    const titleText = this.scene.add
      .text((x! - panelWidth! / 2) + 200, y! - 50, title || "", {
        fontFamily: "Georgia",
        fontSize: "20px",
        color: "#f2e4c8",
        fontStyle: "bold"
      })
      .setOrigin(0, 0);

    const body = this.scene.add
      .text((x! - panelWidth! / 2) + 200, y! - 10, bodyText, {
        fontFamily: "Georgia",
        fontSize: "18px",
        color: "#e5d6b8",
        wordWrap: { width: 300 }
      })
      .setOrigin(0, 0);

    const close = this.scene.add
      .text((x! + panelWidth! / 2) - 30, (y! - panelHeight! / 2) + 20, "X", {
        fontFamily: "Georgia",
        fontSize: "20px",
        color: "#f2e4c8"
      })
      .setInteractive({ useHandCursor: true });

    this.container = this.scene.add.container(0, 0, [panel, portrait, titleText, body, close]);

    const closeHandler = () => this.close();

    close.on("pointerup", closeHandler);
    if (this.opts.closeOnOverlay) this.overlay.on("pointerup", closeHandler);

    // portrait pop animation
    portrait.setScale(0);
    this.scene.tweens.add({
      targets: portrait,
      scale: 0.9,
      duration: 220,
      ease: "Back",
      onComplete: () => {
        this.scene.tweens.add({ targets: portrait, scale: 0.9, duration: 120 });
      }
    });

    // panel fade/scale in
    panel.setScale(0.95);
    panel.setAlpha(0);
    this.scene.tweens.add({ targets: panel, alpha: 1, scale: 1, duration: 240, ease: "Cubic" });
  }

  close() {
    if (!this.openFlag) return;
    this.openFlag = false;
    try {
      this.container?.destroy();
      this.overlay?.destroy();
    } catch {
      // A cena pode já ter destruído os componentes durante o encerramento.
    }
  }

  isOpen() {
    return this.openFlag;
  }
}

export default NpcDialog;
