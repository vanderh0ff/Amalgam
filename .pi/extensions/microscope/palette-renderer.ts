import { Component, Text, truncateToWidth, matchesKey } from "@mariozechner/pi-tui";
import { Theme } from "@mariozechner/pi-coding-agent";
import { GameState } from "./types.js";

export class PaletteRendererComponent implements Component {
  private state: GameState;
  private theme: Theme;
  private onClose: () => void;
  private cachedLines?: string[];
  private cachedWidth?: number;

  constructor(state: GameState, theme: Theme, onClose: () => void) {
    this.state = state;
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
    const title = th.fg("accent", " PALETTE ");
    const border = th.fg("borderMuted", "─".repeat(Math.max(0, width - title.length)));
    lines.push(truncateToWidth(title + border, width));
    lines.push("");

    const yes = this.state.palette.filter(p => p.type === "yes");
    const no = this.state.palette.filter(p => p.type === "no");

    lines.push(th.fg("success", "  YES (Included):"));
    if (yes.length === 0) lines.push(th.fg("dim", "    None"));
    for (const entry of yes) {
      lines.push(truncateToWidth(`    • ${entry.text}`, width));
    }

    lines.push("");
    lines.push(th.fg("error", "  NO (Banned):"));
    if (no.length === 0) lines.push(th.fg("dim", "    None"));
    for (const entry of no) {
      lines.push(truncateToWidth(`    • ${entry.text}`, width));
    }

    lines.push("");
    lines.push(truncateToWidth(`  ${th.fg("dim", "ESC Close")}`, width));

    return lines;
  }
}
