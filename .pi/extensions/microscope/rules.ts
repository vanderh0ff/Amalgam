import { Card, GameState, Period, Event, Scene } from "./types.js";

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export class MicroscopeRules {
  /**
   * Validate a card before adding it to the timeline
   */
  public static validateCard(card: Card, state: GameState): ValidationResult {
    // 1. Structure check
    if (card.type === "event") {
      const event = card as Event;
      const parent = state.cards.find(c => c.id === event.parentId);
      if (!parent || parent.type !== "period") {
        return { valid: false, reason: "Events must be added to a Period." };
      }
    }

    if (card.type === "scene") {
      const scene = card as Scene;
      const parent = state.cards.find(c => c.id === scene.parentId);
      if (!parent || parent.type !== "event") {
        return { valid: false, reason: "Scenes must be added to an Event." };
      }
    }

    // 2. Tone check
    if (!card.tone) {
      return { valid: false, reason: "Every card must have a Light or Dark tone." };
    }

    // 3. Palette check (Banned items)
    for (const entry of state.palette) {
      if (entry.type === "no" && card.name.toLowerCase().includes(entry.text.toLowerCase())) {
        return { valid: false, reason: `Card contains banned palette item: "${entry.text}"` };
      }
    }

    // 4. Duplicate name check for periods (by exact name match)
    if (card.type === "period") {
      const existingPeriods = state.cards.filter(c => c.type === "period");
      const duplicate = existingPeriods.find(
        (p: Period) => p.name.toLowerCase() === (card as Period).name.toLowerCase()
      );
      if (duplicate) {
        return { valid: false, reason: `A period named '${card.name}' already exists.` };
      }
    }

    // 5. Validate afterPeriodId references (for period creation)
    if (card.type === "period") {
      const ext = (card as Period).afterPeriodId;
      if (ext && typeof ext === "string") {
        const parent = state.cards.find(c => c.id === ext);
        if (!parent || parent.type !== "period") {
          return { valid: false, reason: `Period with ID '${ext}' not found.` };
        }
      }
    }

    // 6. Prevent circular reference: cannot insert after itself
    if (card.type === "period" && card.id) {
      const ext = (card as Period).afterPeriodId;
      if (ext === card.id) {
        const existingPeriods = state.cards.filter(c => c.type === "period");
        const parentPeriod = existingPeriods.find(p => p.id === ext);
        const parentName = parentPeriod ? parentPeriod.name : ext;
        return { valid: false, reason: `Cannot insert after '${parentName}' — would create a circular reference.` };
      }
    }

    return { valid: true };
  }
}
