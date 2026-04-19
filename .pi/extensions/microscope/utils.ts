import { randomUUID } from "node:crypto";

/**
 * Generate a short UUID for cards and players
 */
export function generateId(): string {
  return randomUUID();
}

/**
 * Sort cards by their hierarchical and sequential order
 */
export function sortCards(cards: any[]): any[] {
  // This is a complex sort because cards are non-chronological but have siblings
  // For now, we'll keep it simple and refine in Phase 4 (Timeline Renderer)
  return [...cards].sort((a, b) => {
    if (a.type === "period" && b.type === "period") return a.order - b.order;
    return 0; 
  });
}

/**
 * Format a size for display
 */
export function formatTone(tone: string): string {
  return tone === "light" ? "☀ LIGHT" : "🌑 DARK";
}
