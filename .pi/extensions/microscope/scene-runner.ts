import { Component, Text, truncateToWidth, matchesKey } from "@mariozechner/pi-tui";
import { Theme } from "@mariozechner/pi-coding-agent";
import { Scene } from "./types.js";

export class SceneRunnerComponent implements Component {
  private scene: Scene;
  private theme: Theme;
  private onClose: () => void;
  private cachedLines?: string[];
  private cachedWidth?: number;

  constructor(scene: Scene, theme: Theme, onClose: () => void) {
    this.scene = scene;
    this.theme = theme;
    this.onClose = onClose;
  }

  public handleInput(data: string): void {
    if (matchesKey(data, "escape")) {
      this.onClose();
    }
  }

  public invalidate(): void {
    this.cachedLines = undefined;
    this.cachedWidth = undefined;
  }

  public render(width: number): string[] {
    const lines: string[] = [];
    const th = this.theme;

    lines.push("");
    const title = th.fg("accent", ` SCENE: ${this.scene.question} `);
    const border = th.fg("borderMuted", "─".repeat(Math.max(0, width - title.length)));
    lines.push(truncateToWidth(title + border, width));
    lines.push("");

    if (this.scene.dialogue.length === 0) {
      lines.push(truncateToWidth(`  ${th.fg("dim", "Wait for the characters to speak...")}`, width));
    } else {
      for (const line of this.scene.dialogue) {
        const char = th.fg("success", `${line.character}:`);
        const text = th.fg("text", line.text);
        lines.push(truncateToWidth(`  ${char} ${text}`, width));
        lines.push("");
      }
    }

    if (this.scene.answer) {
      lines.push("");
      lines.push(truncateToWidth(`  ${th.fg("accent", "ANSWER:")} ${th.fg("success", this.scene.answer)}`, width));
      lines.push("");
    }

    lines.push("");
    lines.push(truncateToWidth(`  ${th.fg("dim", "Type in the editor to speak, or ESC to close.")}`, width));

    return lines;
  }
}
