import { ExtensionAPI, SessionEntry } from "@mariozechner/pi-coding-agent";
import { GameState, Card, Player, PaletteEntry, FocusTheme, GamePhase, Period, Scene } from "./types.js";

const STATE_ENTRY_TYPE = "microscope-state";
const CURRENT_VERSION = "1.0.0";

export class MicroscopeState {
  private state: GameState;
  private pi: ExtensionAPI;
  private activeReactionPlayer: any = null;
  private undoStack: any[] = []; // Stack of serialized state snapshots
  private readonly MAX_UNDO_DEPTH = 20;

  constructor(pi: ExtensionAPI) {
    this.pi = pi;
    this.state = this.createInitialState();
  }

  private createInitialState(): GameState {
    return {
      version: CURRENT_VERSION,
      bigPicture: "",
      palette: [],
      players: [],
      currentLensIndex: 0,
      currentPlayerIndex: 0,
      cards: [],
      round: 0,
      focus: null,
      phase: "setup_big_picture",
      history: [],
      arenaMode: false,
      firstPeriod: null,
      lastPeriod: null,
      defaultModel: null,
    };
  }

  public getState(): GameState {
    return this.state;
  }

  public isActive(): boolean {
    return this.state.bigPicture !== "";
  }

  /**
   * Reconstruct state from session entries
   */
  public restore(entries: SessionEntry[]): void {
    this.state = this.createInitialState();
    for (const entry of entries) {
      if (entry.type === "custom" && entry.customType === STATE_ENTRY_TYPE) {
        this.applyMutation(entry.data, false);
      }
    }
  }

  /**
   * Apply a mutation to the state and optionally persist it
   */
  public applyMutation(mutation: any, persist: boolean = true): void {
    // Basic mutation application - in a real app this would be more granular
    Object.assign(this.state, mutation);
    
    if (persist) {
      this.pi.appendEntry(STATE_ENTRY_TYPE, mutation);
    }
  }

  // --- Helpers for specific mutations ---

  public setBigPicture(text: string): void {
    this.applyMutation({ bigPicture: text, phase: "setup_bookends", version: CURRENT_VERSION });
  }

  /**
   * Import a full game state from an external JSON save file.
   * Creates a fresh GameState — does NOT merge with existing state.
   *
   * Handles:
   *  - Palette deduplication by text
   *  - Restoring round, focus, phase, turn order
   *  - Restoring players with their model configs and stats
   *  - Restoring all cards (periods, events, scenes) including scenes with characters/dialogue
   *  - Flagging incomplete scenes (scenes without an answer)
   *  - Ignoring the history array (starts fresh)
   */
  public importState(data: any): void {
    const validation = this.validateImportData(data);
    if (!validation.valid) {
      throw new Error(`Import validation failed: ${validation.reason}`);
    }

    // Deduplicate palette entries by text (keep the first occurrence)
    const seenPalette = new Set<string>();
    const deduplicatedPalette: PaletteEntry[] = (data.palette || []).filter((entry: PaletteEntry) => {
      const key = `${entry.type}:${entry.text}`;
      if (seenPalette.has(key)) {
        return false; // Duplicate — skip
      }
      seenPalette.add(key);
      return true;
    });

    // Normalize players: ensure every player has stats
    const players = (data.players || []).map((p: Player) => {
      if (!p.stats) {
        p.stats = {
          cardsCreated: 0,
          lightCards: 0,
          darkCards: 0,
          periods: 0,
          events: 0,
          scenes: 0
        };
      }
      return p;
    });

    // Build the restored GameState
    const restored: GameState = {
      version: CURRENT_VERSION,
      bigPicture: data.bigPicture || "",
      palette: deduplicatedPalette,
      players,
      currentLensIndex: data.currentLensIndex ?? 0,
      currentPlayerIndex: data.currentPlayerIndex ?? 0,
      cards: data.cards || [],
      round: data.round ?? 1,
      focus: data.focus || null,
      phase: data.phase || "round_focus",
      history: [], // History is not replayed — start fresh
      arenaMode: data.arenaMode ?? false,
    };

    // Apply to current state and persist
    this.state = restored;
    this.pi.appendEntry(STATE_ENTRY_TYPE, restored);
  }

  /**
   * Validate that the imported JSON has the expected structure.
   */
  private validateImportData(data: any): { valid: boolean; reason?: string } {
    if (!data || typeof data !== "object") {
      return { valid: false, reason: "Input is not a valid object." };
    }

    // Require at least cards array and players array
    if (!Array.isArray(data.cards)) {
      return { valid: false, reason: "Missing required field: cards (array)" };
    }

    if (!Array.isArray(data.players)) {
      return { valid: false, reason: "Missing required field: players (array)" };
    }

    // Validate each card has required fields
    for (let i = 0; i < data.cards.length; i++) {
      const card = data.cards[i];
      if (!card.id || typeof card.id !== "string") {
        return { valid: false, reason: `Card at index ${i} missing valid 'id' field.` };
      }
      if (!card.type || !["period", "event", "scene"].includes(card.type)) {
        return { valid: false, reason: `Card at index ${i} has invalid or missing 'type'. Must be 'period', 'event', or 'scene'.` };
      }
      if (!card.name || typeof card.name !== "string") {
        return { valid: false, reason: `Card at index ${i} (${card.type}) missing 'name' field.` };
      }
      if (!card.tone || !["light", "dark"].includes(card.tone)) {
        return { valid: false, reason: `Card at index ${i} (${card.name}) has invalid or missing 'tone'. Must be 'light' or 'dark'.` };
      }

      // Scene-specific validation
      if (card.type === "scene") {
        if (typeof card.question !== "string") {
          return { valid: false, reason: `Scene "${card.name}" is missing 'question' field.` };
        }
      }

      // Event scene validation
      if (card.type === "event" && !card.parentId) {
        return { valid: false, reason: `Event "${card.name}" is missing 'parentId' (must belong to a Period).` };
      }
    }

    // Validate palette entries (optional, but check if present)
    if (data.palette && Array.isArray(data.palette)) {
      for (let i = 0; i < data.palette.length; i++) {
        const entry = data.palette[i];
        if (entry.type !== "yes" && entry.type !== "no") {
          return { valid: false, reason: `Palette entry at index ${i} has invalid 'type'. Must be 'yes' or 'no'.` };
        }
      }
    }

    // Validate players
    if (data.players.length === 0) {
      return { valid: false, reason: "At least one player is required." };
    }

    for (let i = 0; i < data.players.length; i++) {
      const p = data.players[i];
      if (!p.name || typeof p.name !== "string") {
        return { valid: false, reason: `Player at index ${i} missing 'name' field.` };
      }
    }

    return { valid: true };
  }

  /**
   * Check if any imported scenes are incomplete (no answer).
   * Returns an array of scene names that need answers.
   */
  public getIncompleteScenes(): string[] {
    return this.state.cards
      .filter(c => c.type === "scene" && !c.answer)
      .map(c => c.name);
  }

  public addPlayer(player: Player): void {
    if (!player.stats) {
      player.stats = {
        cardsCreated: 0,
        lightCards: 0,
        darkCards: 0,
        periods: 0,
        events: 0,
        scenes: 0
      };
    }
    const players = [...this.state.players, player];
    this.applyMutation({ players });
  }

  public addCard(card: Card): void {
    const cards = [...this.state.cards, card];
    
    // Update stats
    const players = [...this.state.players];
    const player = players.find(p => p.name === card.createdBy);
    if (player) {
      player.stats.cardsCreated++;
      if (card.tone === "light") player.stats.lightCards++;
      else player.stats.darkCards++;
      
      if (card.type === "period") player.stats.periods++;
      else if (card.type === "event") player.stats.events++;
      else if (card.type === "scene") player.stats.scenes++;
    }

    this.applyMutation({ cards, players });
  }

  public addPaletteEntry(entry: PaletteEntry): void {
    const palette = [...this.state.palette, entry];
    this.applyMutation({ palette });
  }

  public setFocus(text: string): void {
    const focus: FocusTheme = {
      text,
      setBy: this.getCurrentPlayer().name,
      round: this.state.round
    };
    this.applyMutation({ focus, phase: "round_turns" });
  }

  public addDialogue(character: string, text: string): void {
    const cards = [...this.state.cards];
    const sceneIdx = cards.findLastIndex(c => c.type === "scene");
    if (sceneIdx === -1) {
      throw new Error("Cannot add dialogue: no active scene. Start a scene with 'microscope_start_scene' first.");
    }

    const scene = cards[sceneIdx] as Scene;
    scene.dialogue.push({
      character,
      text,
      playedBy: this.getCurrentPlayer().name
    });

    this.applyMutation({ cards });
  }

  public setSceneCharacters(characters: { name: string; playedBy: string; description?: string }[]): void {
    const cards = [...this.state.cards];
    const sceneIdx = cards.findLastIndex(c => c.type === "scene");
    if (sceneIdx === -1) {
      throw new Error("Cannot set scene characters: no active scene. Start a scene with 'microscope_start_scene' first.");
    }

    const scene = cards[sceneIdx] as Scene;
    scene.characters = characters;
    this.applyMutation({ cards });
  }

  public endScene(answer: string): void {
    const cards = [...this.state.cards];
    const sceneIdx = cards.findLastIndex(c => c.type === "scene");
    if (sceneIdx === -1) {
      throw new Error("Cannot end scene: no active scene. Start a scene with 'microscope_start_scene' first.");
    }

    const scene = cards[sceneIdx] as Scene;
    scene.answer = answer;

    this.applyMutation({ cards, phase: "round_turns" });
  }

  public advanceTurn(): void {
    let nextPlayerIdx = (this.state.currentPlayerIndex + 1) % this.state.players.length;
    let round = this.state.round;
    let phase = this.state.phase;

    // If we completed a full circle of players
    if (nextPlayerIdx === this.state.currentLensIndex) {
      // Round logic: Microscope rounds end after everyone goes, 
      // but Lens usually gets first and last. 
      // Simplified: Round increments after everyone goes.
      round++;
      this.state.currentLensIndex = (this.state.currentLensIndex + 1) % this.state.players.length;
      nextPlayerIdx = this.state.currentLensIndex;
      phase = "round_focus";
    }

    this.applyMutation({ 
      currentPlayerIndex: nextPlayerIdx,
      round,
      phase
    });
  }

  public getCurrentPlayer(): Player {
    return this.state.players[this.state.currentPlayerIndex];
  }

  public getCurrentLens(): Player {
    return this.state.players[this.state.currentLensIndex];
  }

  public setPhase(phase: GamePhase): void {
    this.applyMutation({ phase });
  }

  public setBookends(start: Period, end: Period): void {
    const cards = [start, end];
    this.applyMutation({ cards });
  }

  public getLastAddedCard(): Card | null {
    if (this.state.cards.length === 0) return null;
    return this.state.cards[this.state.cards.length - 1];
  }

  /**
   * Save a snapshot of the current state for undo operations.
   * Called by tools before they modify state.
   */
  public pushUndoState(): void {
    // Serialize a minimal snapshot that's enough to restore state
    const snapshot = {
      cards: JSON.parse(JSON.stringify(this.state.cards)),
      phase: this.state.phase,
      round: this.state.round,
      focus: JSON.parse(JSON.stringify(this.state.focus)),
      currentPlayerIndex: this.state.currentPlayerIndex,
      currentLensIndex: this.state.currentLensIndex,
      players: JSON.parse(JSON.stringify(this.state.players)),
      arenaMode: this.state.arenaMode,
      bigPicture: this.state.bigPicture,
      firstPeriod: JSON.parse(JSON.stringify(this.state.firstPeriod)),
      lastPeriod: JSON.parse(JSON.stringify(this.state.lastPeriod)),
      palette: JSON.parse(JSON.stringify(this.state.palette)),
      defaultModel: JSON.parse(JSON.stringify(this.state.defaultModel)),
    };
    this.undoStack.push(snapshot);
    // Trim to max depth (keep most recent MAX_UNDO_DEPTH entries)
    if (this.undoStack.length > this.MAX_UNDO_DEPTH) {
      this.undoStack = this.undoStack.slice(-this.MAX_UNDO_DEPTH);
    }
  }

  /**
   * Undo the last state-changing operation.
   */
  public undo(): void {
    if (this.undoStack.length === 0) {
      throw new Error("Nothing to undo.");
    }

    const previous = this.undoStack.pop()!;

    // Restore state from snapshot
    this.state.cards = previous.cards;
    this.state.phase = previous.phase;
    this.state.round = previous.round;
    this.state.focus = previous.focus;
    this.state.currentPlayerIndex = previous.currentPlayerIndex;
    this.state.currentLensIndex = previous.currentLensIndex;
    this.state.players = previous.players;
    this.state.arenaMode = previous.arenaMode;
    this.state.bigPicture = previous.bigPicture;
    this.state.firstPeriod = previous.firstPeriod;
    this.state.lastPeriod = previous.lastPeriod;
    this.state.palette = previous.palette;
    this.state.defaultModel = previous.defaultModel;

    // Persist to session entry so it survives compaction
    this.applyMutation(
      {
        cards: this.state.cards,
        phase: this.state.phase,
        round: this.state.round,
        focus: this.state.focus,
        currentPlayerIndex: this.state.currentPlayerIndex,
        currentLensIndex: this.state.currentLensIndex,
        players: this.state.players,
        arenaMode: this.state.arenaMode,
        bigPicture: this.state.bigPicture,
        firstPeriod: this.state.firstPeriod,
        lastPeriod: this.state.lastPeriod,
        palette: this.state.palette,
        defaultModel: this.state.defaultModel,
      },
      true
    );
  }

  /**
   * Remove a card by ID. If it's a period, cascade to remove all child events and scenes.
   * Returns the removed card's ID, or throws if validation fails.
   */
  public removeCard(id: string): string {
    const cards = this.state.cards;
    const existingIndex = cards.findIndex(c => c.id === id);
    if (existingIndex === -1) {
      throw new Error(`Card with ID '${id}' not found.`);
    }

    const card = cards[existingIndex];
    let removedCount = 0;

    // If removing a period, cascade to remove all child events and their scenes
    if (card.type === "period") {
      const childEvents = cards.filter(c => c.type === "event" && (c as Event).parentId === id);
      const childEventIds = new Set(childEvents.map(e => e.id));

      const childScenes = cards.filter(c =>
        c.type === "scene" && (c as Scene).parentId && childEventIds.has((c as Scene).parentId!)
      );
      const sceneIds = new Set(childScenes.map(s => s.id));

      const cascaded = [...childEvents, ...childScenes];
      removedCount = cascaded.length;
    }

    // Don't allow removing the last period
    if (card.type === "period") {
      const periods = cards.filter(c => c.type === "period");
      if (periods.length <= 1) {
        throw new Error("Cannot remove the last period. A timeline must contain at least one period.");
      }
    }

    // Remove the card and all its children
    const filtered = cards.filter(c => {
      // Always remove the target card
      if (c.id === id) return false;
      // If target was a period, also remove its children
      if (card.type === "period") {
        if (c.type === "event" && (c as Event).parentId === id) return false;
        if (c.type === "scene" && (c as Scene).parentId && (c as Scene).parentId !== undefined) {
          // Check if this scene belongs to an event that was a child of this period
          const parentEvent = cards.find(ec => ec.type === "event" && ec.id === (c as Scene).parentId);
          if (parentEvent && parentEvent.parentId === id) return false;
        }
      }
      return true;
    });

    // Update player stats to reflect removed cards
    const players = [...this.state.players];
    const cardCreator = card.createdBy;
    const creator = players.find(p => p.name === cardCreator);
    if (creator) {
      // Decrement stats for the removed card and its children
      creator.stats.cardsCreated -= (1 + removedCount);
      if (card.tone === "light") creator.stats.lightCards--;
      else creator.stats.darkCards--;

      if (card.type === "period") creator.stats.periods--;
      else if (card.type === "event") creator.stats.events--;
      else if (card.type === "scene") creator.stats.scenes--;

      // Decrement stats for children
      if (card.type === "period") {
        const childEvents = cards.filter(c => c.type === "event" && (c as Event).parentId === id);
        const childScenes = cards.filter(c =>
          c.type === "scene" && (c as Scene).parentId &&
          cards.find(ec => ec.type === "event" && ec.id === (c as Scene).parentId && ec.parentId === id)
        );
        for (const e of childEvents) {
          if (e.tone === "light") creator.stats.lightCards--;
          else creator.stats.darkCards--;
          creator.stats.events--;
        }
        for (const s of childScenes) {
          if (s.tone === "light") creator.stats.lightCards--;
          else creator.stats.darkCards--;
          creator.stats.scenes--;
        }
      }
    }

    this.applyMutation({ cards: filtered, players });
    return id;
  }

  public setActiveReactionPlayer(player: any): void {
    this.activeReactionPlayer = player;
  }

  public getActiveReactionPlayer(): any {
    return this.activeReactionPlayer;
  }
}
