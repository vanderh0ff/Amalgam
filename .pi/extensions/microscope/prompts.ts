import { GameState, Scene, Period, Event, Card } from "./types.js";
import { getPersonalityPrompt } from "./ai-player.js";

export function buildGameContext(state: GameState, personality: string): string {
  if (state.phase === "scene_roleplay") {
    return buildSceneContext(state, personality);
  }

  const timeline = buildStructuredTimeline(state);
  const cardBalance = getCardBalance(state);
  const playerStats = getPlayerStats(state);
  const storyArc = getStoryArc(state);

  return `
CURRENT MICROSCOPE GAME:
Big Picture: ${state.bigPicture}
Current Phase: ${state.phase}
Round: ${state.round}
Focus: ${state.focus?.text || "(Not yet set for this round)"}
Current Player: ${getCurrentPlayer(state)?.name || "Unknown"}
${getCardBalanceInfo(cardBalance)}
${storyArc}
Timeline:
${timeline}

Your Role:
${personality}

Game Rules:
1. You are an AI player in Microscope.
2. Every card must have a Light or Dark tone.
3. Do not contradict established facts.
4. You may add ONE card per turn.
5. You must never include anything from the "No" palette (if defined).
6. Before making a tool call, ensure all required JSON properties are present in your request payload.

Narrative Guidance:
- Read the full timeline carefully, especially scene answers and event descriptions.
- New cards should deepen the story, not repeat it.
- Consider what's missing: emotional stakes? character motivations? political intrigue?
- If this round is nearing completion, your card might help resolve a loose end.
- Think about how your card connects to (or subverts) the current Focus theme.
${getBalanceNudge(cardBalance)}
${getPersonalityAction(personality)}
`;
}

function buildStructuredTimeline(state: GameState): string {
  const cards = state.cards;
  const periods = cards.filter(c => c.type === "period") as Period[];
  const sortedPeriods = [...periods].sort((a, b) => a.order - b.order);

  if (sortedPeriods.length === 0) {
    return "(No cards yet.)";
  }

  const lines: string[] = [];

  for (const p of sortedPeriods) {
    lines.push(`\n[PERIOD: ${p.tone === "light" ? "☀" : "🌑"} ${p.name}]`);
    if (p.description) {
      lines.push(`  ${p.description}`);
    }
    lines.push(`  └─ Round: ${p.round}`);

    // Add event cards nested under each period
    const events = cards
      .filter(c => c.type === "event" && (c as Event).parentId === p.id) as Event[];
    const sortedEvents = [...events].sort((a, b) => a.order - b.order);

    for (const e of sortedEvents) {
      lines.push(`  └─ [Event: ${e.tone === "light" ? "☀" : "🌑"} ${e.name}]`);
      if (e.description) {
        // Trim long descriptions to keep context manageable
        const desc = e.description.length > 500
          ? e.description.substring(0, 497) + "..."
          : e.description;
        lines.push(`    ${desc}`);
      }

      // Add scene answers under each event
      const scenes = cards
        .filter(c => c.type === "scene" && (c as Scene).parentId === e.id) as Scene[];
      const sortedScenes = [...scenes].sort((a, b) => a.order - b.order);

      for (const sc of sortedScenes) {
        lines.push(`    └─ [Scene: ${sc.tone === "light" ? "☀" : "🌑"} ${sc.question.substring(0, 100)}${sc.question.length > 100 ? "..." : ""}]`);
        if (sc.answer) {
          // Trim long answers
          const answer = sc.answer.length > 300
            ? sc.answer.substring(0, 297) + "..."
            : sc.answer;
          lines.push(`      → Answer: ${answer}`);
        }
      }
    }
  }

  return lines.join("\n");
}

function getCardBalance(state: GameState): { total: number; light: number; dark: number; periods: number; events: number; scenes: number } {
  const cards = state.cards.filter(c => c.createdBy !== "Setup");
  return {
    total: cards.length,
    light: cards.filter(c => c.tone === "light").length,
    dark: cards.filter(c => c.tone === "dark").length,
    periods: cards.filter(c => c.type === "period").length,
    events: cards.filter(c => c.type === "event").length,
    scenes: cards.filter(c => c.type === "scene").length,
  };
}

function getCardBalanceInfo(balance: { total: number; light: number; dark: number }): string {
  if (balance.total === 0) return "";
  const ratio = balance.light > balance.dark ? "Light-heavy" : "Dark-heavy";
  return `Card Balance: ${balance.total} total (${balance.light} light / ${balance.dark} dark) [${ratio}]`;
}

function getStoryArc(state: GameState): string {
  const balance = getCardBalance(state);
  const eraCount = balance.periods;
  const sceneCount = balance.scenes;

  let arc = "Story Arc: ";
  if (balance.total < 5) {
    arc += "Early game — establish settings and introduce core conflicts.";
  } else if (balance.total < 15) {
    arc += "Mid game — deepen conflicts, add complications, explore character motivations.";
  } else if (balance.total < 25) {
    arc += "Late game — escalate stakes, resolve loose threads, push toward the bookends.";
  } else {
    arc += "Endgame — the story is approaching the bookend. Focus on dramatic resolution and thematic closure.";
  }
  arc += ` (Periods: ${balance.periods}, Events: ${balance.events}, Scenes: ${sceneCount})`;
  return arc;
}

function getBalanceNudge(balance: { light: number; dark: number; events: number; scenes: number }): string {
  if (balance.total === 0) return "";
  const diff = balance.light - balance.dark;
  let nudge = "";
  
  if (diff > 4) {
    nudge += "Balance Nudge: The timeline is heavily Light-toned. Consider adding a devastating Dark event to raise the stakes.";
  } else if (diff < -4) {
    nudge += "Balance Nudge: The timeline is heavily Dark-toned. Consider a moment of hope, beauty, or unexpected grace.";
  }

  if (balance.scenes === 0 && balance.events > 3) {
    nudge += " Consider asking a pointed 'why' or 'how' question through a scene to explore the consequences of established events.";
  }
  if (balance.events === 0 && balance.periods > 2) {
    nudge += " Periods set the stage — now add Events to show what actually happened during them.";
  }
  if (balance.periods === 0) {
    nudge += " Start by adding a Period (timeframe) before events.";
  }

  return nudge ? `\n${nudge}` : "";
}

function getPlayerStats(state: GameState): Map<string, { cardsCreated: number; lightCards: number; darkCards: number }> {
  const stats = new Map<string, { cardsCreated: number; lightCards: number; darkCards: number }>();
  const s = state.getState();
  for (const p of s.players) {
    if (p.isHuman) continue;
    stats.set(p.name, {
      cardsCreated: p.stats.cardsCreated,
      lightCards: p.stats.lightCards,
      darkCards: p.stats.darkCards,
    });
  }
  return stats;
}

function getPersonalityAction(personality: string): string {
  // Add personality-specific action items based on what the player has or hasn't done
  const base = {
    "The Architect": "As The Architect, consider: have you built any institutions, alliances, or structures recently? If not, your next card might be a Period establishing a new era, or an Event showing a grand project being completed (or sabotaged).", 
    "The Tragic Poet": "As The Tragic Poet, consider: is there a cultural or artistic element that's about to collapse? Your cards often explore the beauty of decline. If the timeline is too optimistic, add a beautiful tragedy.",
    "The Contrarian": "As The Contrarian, consider: is there a contradiction in the current story? If everyone agrees on something, what's the hidden opposition? Your cards reveal what others refuse to see.",
  };
  return base[personality as keyof typeof base] || "";
}

function getCurrentPlayer(state: GameState): { name: string } | undefined {
  const s = state.getState();
  return s.players[s.currentPlayerIndex];
}

export function buildFocusPrompt(state: GameState): string {
  const s = state.getState();
  const isHuman = s.players[s.currentPlayerIndex]?.isHuman;
  const lensLabel = isHuman ? "You are the human Lens player" : "You are the Lens player";

  // Build a mini-timeline of the previous round for context
  const cards = s.cards.filter(c => c.round === s.round || (s.round > 0 && !c.round))
    .filter(c => c.createdBy !== "Setup")
    .sort((a, b) => a.order - b.order);
  const lastCardName = cards.length > 0 ? cards[cards.length - 1].name : "(no cards yet)";
  const focusText = s.focus?.text || "(not yet set)";

  return `
${lensLabel} for Round ${s.round}.

Your task: Set the Focus theme for this round.

The Focus should be:
- Specific enough to guide interesting story questions
- Broad enough to allow creative interpretation
- Related to the existing story, but opening new angles

Good examples:
  • "The Cost of Water" (from a story about desert kingdoms)
  • "Who Really Controls the Spire?" (from a story about architectural power)
  • "The Nature of Song" (from a story about magical voices)
  • "The Original Sin" (from a story about moral compromises)
  • "What Was Forgotten" (from a story about lost history)

Bad examples:
  • "War" (too vague)
  • "The Hero's Journey" (too abstract)
  • "Everything" (not a focus)

Guidelines for choosing a good Focus:
1. Look at the existing timeline — what threads are unresolved?
2. Look at what's been explored — what's missing?
3. Consider where the story is heading toward the bookend.
4. The previous round's Focus was: "${focusText}"
5. The last card added was: ${lastCardName}

Set the Focus using microscope_set_focus with a clear, evocative theme.
`;
}

function buildSceneContext(state: GameState, personality: string): string {
  const scene = state.cards.filter(c => c.type === "scene").pop() as Scene;
  if (!scene) return "No scene active.";

  const transcript = scene.dialogue.map(d => `${d.character}: ${d.text}`).join("\n");

  return `
CURRENT MICROSCOPE SCENE:
Question: "${scene.question}"
Tone: ${scene.tone.toUpperCase()}

Transcript:
${transcript || "(No dialogue yet)"}

Your Role:
${personality}

Rules:
1. You are roleplaying in a Microscope scene.
2. Use the "microscope_scene_dialogue" tool to speak or act.
3. Use the "microscope_end_scene" tool IF AND ONLY IF the question has been clearly answered.
4. Keep responses concise (2-3 sentences).
5. Stay in character and react to previous lines.
`;
}
