import Phaser from "phaser";

const VOLUME_STORAGE_KEY = "imperia.menu.volume";

interface MenuPlate {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LoadSlot {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PlateInteraction {
  plate: MenuPlate;
  zone: Phaser.GameObjects.Zone;
  highlight: Phaser.GameObjects.Rectangle;
  swingTween: Phaser.Tweens.Tween | null;
}

interface SlotInteraction {
  slot: LoadSlot;
  zone: Phaser.GameObjects.Zone;
  highlight: Phaser.GameObjects.Rectangle;
  swingTween: Phaser.Tweens.Tween | null;
}

const MENU_PLATES: MenuPlate[] = [
  { name: "Novo Jogo", x: 224 / 1365, y: 196 / 768, width: 392 / 1365, height: 122 / 768 },
  { name: "Continuar", x: 223 / 1365, y: 430 / 768, width: 396 / 1365, height: 122 / 768 },
  { name: "Configurações", x: 223 / 1365, y: 654 / 768, width: 400 / 1365, height: 122 / 768 }
];

const LOAD_GAME_SLOTS: LoadSlot[] = [
  { name: "Slot 1", x: 670 / 1344, y: 310 / 768, width: 730 / 1344, height: 124 / 768 },
  { name: "Slot 2", x: 670 / 1344, y: 477 / 768, width: 730 / 1344, height: 124 / 768 },
  { name: "Slot 3", x: 670 / 1344, y: 645 / 768, width: 730 / 1344, height: 124 / 768 }
];

export class MenuScene extends Phaser.Scene {
  private music: Phaser.Sound.BaseSound | null = null;
  private background: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle | null = null;
  private overlayBackdrop: Phaser.GameObjects.Rectangle | null = null;
  private overlayScreenImage: Phaser.GameObjects.Image | null = null;
  private activeTemporaryImageKey = "carregarJogoScreen";
  private backToMenuButton: Phaser.GameObjects.Text | null = null;
  private isOverlayScreenOpen = false;
  private isOverlayTransitioning = false;
  private fadeOverlay: Phaser.GameObjects.Rectangle | null = null;
  private volumeIcon: Phaser.GameObjects.Text | null = null;
  private volumeSlider: HTMLInputElement | null = null;
  private volumePanel: HTMLElement | null = null;
  private onSliderInput: ((event: Event) => void) | null = null;
  private onDocumentPointerDown: ((event: Event) => void) | null = null;
  private lastVolumeIconToggleAt = 0;
  private plateInteractions: PlateInteraction[] = [];
  private loadGameSlotInteractions: SlotInteraction[] = [];

  constructor() {
    super("menu");
  }

  preload() {
    this.load.image("menuBackground", "/assets/tela_inicial.jpg");
    this.load.image("carregarJogoScreen", "/assets/Carregar_Jogo.jpg");
    this.load.audio("menuMusic", "/menu/assets/musicas/Imperia1.mp3");
  }

  create() {
    try {
      if (this.textures.exists("menuBackground")) {
        this.background = this.add.image(0, 0, "menuBackground").setDepth(0);
      } else {
        this.background = this.add.rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x111111).setDepth(0);
      }

      this.overlayBackdrop = this.add
        .rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, 0)
        .setDepth(240)
        .setVisible(false);

      if (this.textures.exists("carregarJogoScreen")) {
        this.overlayScreenImage = this.add.image(0, 0, "carregarJogoScreen").setDepth(250).setAlpha(0).setVisible(false);
      }

      this.backToMenuButton = this.add
        .text(28, 24, "← Voltar", {
          fontFamily: "Georgia, serif",
          fontSize: "36px",
          color: "#f4e3c3",
          stroke: "#000000",
          strokeThickness: 4
        })
        .setDepth(260)
        .setScrollFactor(0)
        .setAlpha(0)
        .setVisible(false);

      this.backToMenuButton.on("pointerdown", () => this.closeTemporaryScreen());
      this.backToMenuButton.on("pointerover", () => {
        if (this.isOverlayScreenOpen && this.backToMenuButton) {
          this.backToMenuButton.setScale(1.03);
        }
      });
      this.backToMenuButton.on("pointerout", () => {
        if (this.backToMenuButton) {
          this.backToMenuButton.setScale(1);
        }
      });

      this.createPlateInteractions();
      this.createLoadGameSlotInteractions();
      this.updateResponsiveLayout();

      const initialVolume = this.readSavedVolume();
      this.startMenuMusic(initialVolume);
      this.createVolumeControl(initialVolume);
      this.updateVolumePanelPosition();

      this.playFadeIn();

      this.scale.on("resize", this.updateResponsiveLayout, this);

      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        if (this.volumeSlider && this.onSliderInput) {
          this.volumeSlider.removeEventListener("input", this.onSliderInput);
        }
        if (this.onDocumentPointerDown) {
          document.removeEventListener("pointerdown", this.onDocumentPointerDown);
        }
        this.scale.off("resize", this.updateResponsiveLayout, this);
      });
    } catch (err) {
      console.error("Erro ao criar MenuScene:", err);
    }
  }

  private createPlateInteractions() {
    this.plateInteractions = MENU_PLATES.map((plate) => {
      const zone = this.add.zone(0, 0, 10, 10).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true });
      const highlight = this.add.rectangle(0, 0, 10, 10, 0xffffff, 0).setOrigin(0.5).setDepth(11);
      const interaction: PlateInteraction = { plate, zone, highlight, swingTween: null };

      zone.on("pointerover", () => this.handlePlateOver(interaction));
      zone.on("pointerout", () => this.handlePlateOut(interaction));
      zone.on("pointerdown", () => this.handlePlateClick(interaction));

      return interaction;
    });
  }

  private createLoadGameSlotInteractions() {
    this.loadGameSlotInteractions = LOAD_GAME_SLOTS.map((slot) => {
      const zone = this.add.zone(0, 0, 10, 10).setOrigin(0.5).setDepth(255).setVisible(false);
      const highlight = this.add.rectangle(0, 0, 10, 10, 0xffffff, 0).setOrigin(0.5).setDepth(256).setVisible(false);
      const interaction: SlotInteraction = { slot, zone, highlight, swingTween: null };

      zone.on("pointerover", () => this.handleLoadGameSlotOver(interaction));
      zone.on("pointerout", () => this.handleLoadGameSlotOut(interaction));
      zone.on("pointerdown", () => this.handleLoadGameSlotClick());

      return interaction;
    });

    this.setLoadGameSlotsEnabled(false);
  }

  private setLoadGameSlotsEnabled(enabled: boolean) {
    this.loadGameSlotInteractions.forEach((interaction) => {
      interaction.zone.setVisible(enabled);
      interaction.highlight.setVisible(enabled);

      if (enabled) {
        interaction.zone.setInteractive({ useHandCursor: true });
        return;
      }

      interaction.zone.disableInteractive();
      this.tweens.killTweensOf(interaction.highlight);
      interaction.highlight.setAlpha(0).setAngle(0);

      if (interaction.swingTween) {
        interaction.swingTween.stop();
        interaction.swingTween.remove();
        interaction.swingTween = null;
      }
    });
  }

  private handleLoadGameSlotOver(interaction: SlotInteraction) {
    if (!this.isOverlayScreenOpen || this.activeTemporaryImageKey !== "carregarJogoScreen") return;

    this.tweens.killTweensOf(interaction.highlight);
    this.tweens.add({ targets: interaction.highlight, alpha: 0.18, duration: 140, ease: "Sine.Out" });

    if (!interaction.swingTween) {
      interaction.swingTween = this.tweens.add({
        targets: interaction.highlight,
        angle: { from: -2, to: 2 },
        duration: 220,
        ease: "Sine.InOut",
        yoyo: true,
        repeat: -1
      });
    }
  }

  private handleLoadGameSlotOut(interaction: SlotInteraction) {
    this.tweens.killTweensOf(interaction.highlight);
    this.tweens.add({ targets: interaction.highlight, alpha: 0, angle: 0, duration: 180, ease: "Sine.InOut" });

    if (interaction.swingTween) {
      interaction.swingTween.stop();
      interaction.swingTween.remove();
      interaction.swingTween = null;
    }
  }

  private handleLoadGameSlotClick() {
    if (!this.isOverlayScreenOpen || this.activeTemporaryImageKey !== "carregarJogoScreen") return;
    this.startGame();
  }

  private handlePlateOver(interaction: PlateInteraction) {
    this.tweens.killTweensOf(interaction.highlight);
    this.tweens.add({ targets: interaction.highlight, alpha: 0.18, duration: 140, ease: "Sine.Out" });

    if (!interaction.swingTween) {
      interaction.swingTween = this.tweens.add({
        targets: interaction.highlight,
        angle: { from: -2, to: 2 },
        duration: 220,
        ease: "Sine.InOut",
        yoyo: true,
        repeat: -1
      });
    }
  }

  private handlePlateOut(interaction: PlateInteraction) {
    this.tweens.killTweensOf(interaction.highlight);
    this.tweens.add({ targets: interaction.highlight, alpha: 0, angle: 0, duration: 180, ease: "Sine.InOut" });

    if (interaction.swingTween) {
      interaction.swingTween.stop();
      interaction.swingTween.remove();
      interaction.swingTween = null;
    }
  }

  private handlePlateClick(interaction: PlateInteraction) {
    if (interaction.plate.name === "Novo Jogo") {
      this.startGame();
      return;
    }

    if (interaction.plate.name === "Continuar") {
      this.openTemporaryScreen("carregarJogoScreen");
      return;
    }

    if (interaction.plate.name === "Configurações") {
      if (this.volumePanel) {
        const shouldOpen = !this.volumePanel.classList.contains("is-open");
        this.volumePanel.classList.toggle("is-open", shouldOpen);
        if (shouldOpen && this.volumeIcon) {
          this.tweens.add({
            targets: this.volumeIcon,
            scale: { from: 1.3, to: 1 },
            duration: 200,
            ease: "Back.Out"
          });
        }
      }
      return;
    }
  }

  private startGame() {
    if (this.music?.isPlaying) this.music.stop();

    if (this.volumePanel) {
      this.volumePanel.classList.remove("is-open");
    }

    this.scene.start("preload");
  }

  private openTemporaryScreen(imageKey: string) {
    if (this.isOverlayTransitioning || this.isOverlayScreenOpen || !this.overlayScreenImage || !this.overlayBackdrop) return;

    this.activeTemporaryImageKey = imageKey;
    if (this.textures.exists(imageKey)) {
      this.overlayScreenImage.setTexture(imageKey);
    }
    this.updateResponsiveLayout();

    this.isOverlayTransitioning = true;
    if (this.volumePanel) this.volumePanel.classList.remove("is-open");
    if (this.volumeIcon) {
      this.volumeIcon.disableInteractive();
      this.volumeIcon.setAlpha(0);
    }

    this.setLoadGameSlotsEnabled(false);

    this.plateInteractions.forEach((interaction) => {
      interaction.zone.disableInteractive();
      this.tweens.killTweensOf(interaction.highlight);
      interaction.highlight.setAlpha(0).setAngle(0);
      if (interaction.swingTween) {
        interaction.swingTween.stop();
        interaction.swingTween.remove();
        interaction.swingTween = null;
      }
    });

    this.overlayBackdrop.setVisible(true).setAlpha(0);
    this.overlayScreenImage.setVisible(true).setAlpha(0);
    if (this.backToMenuButton) this.backToMenuButton.setVisible(true).setAlpha(0).setScale(1);

    this.tweens.add({ targets: this.overlayBackdrop, alpha: 1, duration: 320, ease: "Quad.Out" });
    this.tweens.add({ targets: this.overlayScreenImage, alpha: 1, duration: 900, ease: "Quad.Out" });

    if (this.backToMenuButton) {
      this.tweens.add({
        targets: this.backToMenuButton,
        alpha: 0.92,
        duration: 260,
        ease: "Sine.Out",
        onComplete: () => {
          if (this.backToMenuButton) this.backToMenuButton.setInteractive({ useHandCursor: true });
          this.isOverlayScreenOpen = true;
          this.isOverlayTransitioning = false;
          if (this.activeTemporaryImageKey === "carregarJogoScreen") {
            this.setLoadGameSlotsEnabled(true);
          }
        }
      });
    }
  }

  private closeTemporaryScreen() {
    if (this.isOverlayTransitioning || !this.isOverlayScreenOpen) return;

    this.isOverlayTransitioning = true;
    if (this.backToMenuButton) this.backToMenuButton.disableInteractive();
    this.setLoadGameSlotsEnabled(false);

    const targets = [this.overlayScreenImage, this.overlayBackdrop, this.backToMenuButton].filter(Boolean);

    this.tweens.add({
      targets,
      alpha: 0,
      duration: 320,
      ease: "Quad.In",
      onComplete: () => {
        if (this.overlayScreenImage) this.overlayScreenImage.setVisible(false);
        if (this.overlayBackdrop) this.overlayBackdrop.setVisible(false);
        if (this.backToMenuButton) this.backToMenuButton.setVisible(false).setScale(1);

        if (this.volumeIcon) {
          this.volumeIcon.setAlpha(1);
          this.volumeIcon.setInteractive({ useHandCursor: true });
        }

        this.plateInteractions.forEach((interaction) => {
          interaction.zone.setInteractive({ useHandCursor: true });
        });

        this.isOverlayScreenOpen = false;
        this.isOverlayTransitioning = false;
      }
    });
  }

  private updateResponsiveLayout() {
    if (!this.background) return;
    const sceneWidth = this.scale.width;
    const sceneHeight = this.scale.height;

    if (this.background instanceof Phaser.GameObjects.Image) {
      const sourceImage = this.textures.get("menuBackground")?.getSourceImage();
      if (sourceImage) {
        const coverScale = Math.max(sceneWidth / sourceImage.width, sceneHeight / sourceImage.height);
        const displayWidth = sourceImage.width * coverScale;
        const displayHeight = sourceImage.height * coverScale;
        const offsetX = (sceneWidth - displayWidth) / 2;
        const offsetY = (sceneHeight - displayHeight) / 2;

        this.background.setPosition(sceneWidth / 2, sceneHeight / 2);
        this.background.setDisplaySize(displayWidth, displayHeight);

        this.plateInteractions.forEach((interaction) => {
          const x = offsetX + interaction.plate.x * displayWidth;
          const y = offsetY + interaction.plate.y * displayHeight;
          const width = interaction.plate.width * displayWidth;
          const height = interaction.plate.height * displayHeight;
          interaction.zone.setPosition(x, y);
          interaction.zone.setSize(width, height);
          interaction.highlight.setPosition(x, y);
          interaction.highlight.setSize(width, height);
        });
      }
    }

    if (this.overlayBackdrop) {
      this.overlayBackdrop.setPosition(sceneWidth / 2, sceneHeight / 2);
      this.overlayBackdrop.setSize(sceneWidth, sceneHeight);
    }

    if (this.overlayScreenImage) {
      const textureKey = this.activeTemporaryImageKey || "carregarJogoScreen";
      const overlaySource = this.textures.get(textureKey)?.getSourceImage();
      if (overlaySource) {
        const overlayScale = Math.max(sceneWidth / overlaySource.width, sceneHeight / overlaySource.height);
        const overlayDisplayWidth = overlaySource.width * overlayScale;
        const overlayDisplayHeight = overlaySource.height * overlayScale;
        const overlayOffsetX = (sceneWidth - overlayDisplayWidth) / 2;
        const overlayOffsetY = (sceneHeight - overlayDisplayHeight) / 2;

        this.overlayScreenImage.setPosition(sceneWidth / 2, sceneHeight / 2);
        this.overlayScreenImage.setDisplaySize(overlayDisplayWidth, overlayDisplayHeight);

        this.loadGameSlotInteractions.forEach((interaction) => {
          const x = overlayOffsetX + interaction.slot.x * overlayDisplayWidth;
          const y = overlayOffsetY + interaction.slot.y * overlayDisplayHeight;
          const width = interaction.slot.width * overlayDisplayWidth;
          const height = interaction.slot.height * overlayDisplayHeight;
          interaction.zone.setPosition(x, y);
          interaction.zone.setSize(width, height);
          interaction.highlight.setPosition(x, y);
          interaction.highlight.setSize(width, height);
        });
      }
    }

    if (this.fadeOverlay) {
      this.fadeOverlay.setPosition(sceneWidth / 2, sceneHeight / 2);
      this.fadeOverlay.setSize(sceneWidth, sceneHeight);
    }

    if (this.volumeIcon) {
      this.volumeIcon.setPosition(sceneWidth - 24, sceneHeight - 24);
    }

    if (this.backToMenuButton) {
      this.backToMenuButton.setPosition(24, 20);
    }

    this.updateVolumePanelPosition();
  }

  private playFadeIn() {
    this.fadeOverlay = this.add
      .rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, 0x000000, 1)
      .setDepth(100);

    this.tweens.add({
      targets: this.fadeOverlay,
      alpha: 0,
      duration: 1500,
      ease: "Quad.Out",
      onComplete: () => {
        if (this.fadeOverlay) {
          this.fadeOverlay.destroy();
          this.fadeOverlay = null;
        }
      }
    });
  }

  private readSavedVolume(): number {
    try {
      const rawValue = window.localStorage.getItem(VOLUME_STORAGE_KEY);
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed)) return 0.5;
      return Phaser.Math.Clamp(parsed, 0, 1);
    } catch {
      return 0.5;
    }
  }

  private startMenuMusic(volume: number) {
    try {
      if (this.cache.audio.exists("menuMusic")) {
        this.music = this.sound.add("menuMusic", { loop: true, volume });
        const playTrack = () => {
          if (this.music && !this.music.isPlaying) {
            this.music.play();
          }
        };

        if (this.sound.locked) {
          this.sound.once("unlocked", playTrack);
          this.input.once("pointerdown", () => {
            const audioContext = (this.sound as unknown as { context?: AudioContext }).context;
            if (audioContext) void audioContext.resume();
          });
        } else {
          playTrack();
        }
      }
    } catch (e) {
      console.warn("Musica de menu nao iniciada:", e);
    }
  }

  private createVolumeControl(initialVolume: number) {
    try {
      this.volumePanel = document.getElementById("volume-panel");
      this.volumeSlider = document.getElementById("volume-slider") as HTMLInputElement;

      if (this.volumeSlider) {
        this.volumeSlider.value = String(initialVolume);
      }

      this.volumeIcon = this.add
        .text(this.scale.width - 24, this.scale.height - 24, initialVolume === 0 ? "🔇" : "🔊", {
          fontFamily: "Segoe UI Emoji, Noto Color Emoji, Arial",
          fontSize: "40px"
        })
        .setOrigin(1, 1)
        .setDepth(20)
        .setInteractive({ useHandCursor: true });

      this.volumeIcon.on("pointerdown", () => {
        this.lastVolumeIconToggleAt = performance.now();
        if (this.volumePanel) {
          const shouldOpen = !this.volumePanel.classList.contains("is-open");
          this.volumePanel.classList.toggle("is-open", shouldOpen);
        }
      });

      this.onSliderInput = (event: Event) => {
        const target = event.target as HTMLInputElement;
        const newVolume = Phaser.Math.Clamp(Number(target.value), 0, 1);
        const soundWithVolume = this.music as unknown as { setVolume?: (volume: number) => unknown } | null;
        if (soundWithVolume?.setVolume) soundWithVolume.setVolume(newVolume);
        if (this.volumeIcon) {
          this.volumeIcon.setText(newVolume === 0 ? "🔇" : "🔊");
        }
        try {
          window.localStorage.setItem(VOLUME_STORAGE_KEY, String(newVolume));
        } catch {
          // O controle visual continua funcional quando o navegador bloqueia storage.
        }
      };

      if (this.volumeSlider) {
        this.volumeSlider.addEventListener("input", this.onSliderInput);
      }

      this.onDocumentPointerDown = (event: Event) => {
        if (!this.volumePanel || !this.volumePanel.classList.contains("is-open")) return;
        const clickedInsidePanel = this.volumePanel.contains(event.target as Node);
        const clickedRightAfterIconToggle = performance.now() - this.lastVolumeIconToggleAt < 160;
        if (clickedInsidePanel || clickedRightAfterIconToggle) return;
        this.volumePanel.classList.remove("is-open");
      };

      document.addEventListener("pointerdown", this.onDocumentPointerDown);
    } catch (e) {
      console.warn("Controle de volume nao inicializado:", e);
    }
  }

  private updateVolumePanelPosition() {
    if (!this.volumePanel || !this.game.canvas || !this.volumeIcon) return;

    const canvasRect = this.game.canvas.getBoundingClientRect();
    const shell = document.getElementById("game-shell");
    if (!shell) return;

    const shellRect = shell.getBoundingClientRect();
    const panelWidth = this.volumePanel.offsetWidth || 28;
    const panelHeight = this.volumePanel.offsetHeight || 172;
    const iconBounds = this.volumeIcon.getBounds();

    const iconScreenX = canvasRect.left + (iconBounds.centerX / this.scale.width) * canvasRect.width;
    const iconTopScreenY = canvasRect.top + (iconBounds.top / this.scale.height) * canvasRect.height;
    const left = Phaser.Math.Clamp(iconScreenX - panelWidth / 2, shellRect.left + 8, shellRect.right - panelWidth - 8);
    const top = Phaser.Math.Clamp(iconTopScreenY - panelHeight - 24, shellRect.top + 8, shellRect.bottom - panelHeight - 8);

    this.volumePanel.style.left = `${Math.round(left - shellRect.left)}px`;
    this.volumePanel.style.top = `${Math.round(top - shellRect.top)}px`;
  }
}
