import { Component, Text, truncateToWidth, matchesKey } from "@mariozechner/pi-tui";
import { Theme } from "@mariozechner/pi-coding-agent";
import { GameState, Card, Period, Event, Scene } from "./types.js";

export class TimelineRendererComponent implements Component {
  private state: GameState;
  private theme: Theme;
  private onClose: () => void;
  private selectedIdx: number = 0;
  private flattenedCards: Card[] = [];
  private cachedLines?: string[];
  private cachedWidth?: number;

  constructor(state: GameState, theme: Theme, onClose: () => void) {
    this.state = state;
    this.theme = theme;
    this.onClose = onClose;
    this.flattenTimeline();
  }

  private flattenTimeline() {
    this.flattenedCards = [];
    const periods = this.state.cards.filter(c => c.type === "period") as Period[];
    periods.sort((a, b) => a.order - b.order);

    for (const p of periods) {
      this.flattenedCards.push(p);
      const events = this.state.cards.filter(c => c.type === "event" && (c as Event).parentId === p.id) as Event[];
      events.sort((a, b) => a.order - b.order);

      for (const e of events) {
        this.flattenedCards.push(e);
        const scenes = this.state.cards.filter(c => c.type === "scene" && (c as Scene).parentId === e.id) as Scene[];
        scenes.sort((a, b) => a.order - b.order);
        for (const s of scenes) {
          this.flattenedCards.push(s);
        }
      }
    }
  }

  public handleInput(data: string): void {
    if (matchesKey(data, "escape")) {
      this.onClose();
    } else if (matchesKey(data, "up")) {
      this.selectedIdx = Math.max(0, this.selectedIdx - 1);
      this.invalidate();
    } else if (matchesKey(data, "down")) {
      this.selectedIdx = Math.min(this.flattenedCards.length - 1, this.selectedIdx + 1);
      this.invalidate();
    } else if (data === "p" || data === "P") {
      // Shortcut to add Period - in real implementation this would open a dialog
    }
  }

  public invalidate(): void {
    this.cachedLines = undefined;
    this.cachedWidth = undefined;
  }

  public render(width: number): string[] {
    this.flattenTimeline();
    const lines: string[] = [];
    const th = this.theme;

    lines.push("");
    const title = th.fg("accent", ` TIMELINE: ${this.state.bigPicture} `);
    const border = th.fg("borderMuted", "─".repeat(Math.max(0, width - title.length)));
    lines.push(truncateToWidth(title + border, width));
    lines.push("");

    for (let i = 0; i < this.flattenedCards.length; i++) {
      const card = this.flattenedCards[i];
      const isSelected = i === this.selectedIdx;
      const prefix = isSelected ? th.fg("accent", "▶ ") : "  ";
      
      let indent = "";
      let icon = "";
      if (card.type === "period") {
        icon = card.tone === "light" ? "☀" : "🌑";
      } else if (card.type === "event") {
        indent = "  ├─ ";
        icon = "★";
      } else if (card.type === "scene") {
        indent = "  │  └─ ";
        icon = "🎭";
      }

      const toneColor = card.tone === "light" ? "success" : "error";
      const cardLine = `${prefix}${indent}${th.fg(toneColor, icon)} ${th.bold(card.name)} ${th.fg("dim", `[${card.tone.toUpperCase()}]`)}`;
      
      lines.push(truncateToWidth(cardLine, width));
      
      if (isSelected && card.description) {
        lines.push(truncateToWidth(`    ${th.fg("dim", card.description)}`, width));
      }
      if (isSelected && card.type === "scene") {
        const scene = card as Scene;
        if (scene.answer) {
          lines.push(truncateToWidth(`    ${th.fg("accent", "A:")} ${th.fg("text", scene.answer)}`, width));
        }
      }
    }

    lines.push("");
    lines.push(truncateToWidth(`  ${th.fg("dim", "↑↓ Navigate  ESC Close")}`, width));

    return lines;
  }
}
