export type Tone = "light" | "dark";
export type CardType = "period" | "event" | "scene";

export interface Card {
  id: string;                  // UUID
  type: CardType;
  name: string;                // Title / description
  tone: Tone;
  description?: string;        // Optional longer text
  createdBy: string;           // Player name who created it
  round: number;               // Which round it was created in
  parentId?: string;           // For events→period, scenes→event
  order: number;               // Position among siblings
}

export interface Period extends Card {
  type: "period";
}

export interface Event extends Card {
  type: "event";
  parentId: string;            // Always references a Period
}

export interface Scene extends Card {
  type: "scene";
  parentId: string;            // Always references an Event
  question: string;            // The question this scene answers
  answer?: string;             // The resolved answer
  location?: string;           // Optional setting/location for the scene
  bannedCharacters?: string[]; // Characters banned from the scene
  characters: SceneCharacter[];
  dialogue: DialogueLine[];
}

export interface SceneCharacter {
  name: string;
  playedBy: string;            // Player name
  description?: string;
}

export interface DialogueLine {
  character: string;
  text: string;
  playedBy: string;
}

export interface PaletteEntry {
  type: "yes" | "no";          // "Yes" = explicitly included, "No" = banned
  text: string;
  addedBy: string;
}

export interface PlayerModelConfig {
  provider: string;            // e.g. "anthropic", "google", "openai"
  modelId: string;             // e.g. "claude-sonnet-4-20250514", "gemini-2.5-pro"
  displayName?: string;        // e.g. "Claude 4 Sonnet"
}

export interface PlayerStats {
  cardsCreated: number;
  lightCards: number;
  darkCards: number;
  periods: number;
  events: number;
  scenes: number;
}

export interface Player {
  name: string;
  isHuman: boolean;
  personality?: string;        // AI player flavor/style prompt
  model?: PlayerModelConfig;   // Per-player model override (AI players only)
  temperature?: number;        // 0.0-2.0, default 1.0 (AI players only)
  stats: PlayerStats;
}

export interface FocusTheme {
  text: string;
  setBy: string;               // The Lens player
  round: number;
}

export type GamePhase =
  | "setup_big_picture"
  | "setup_bookends"
  | "setup_palette"
  | "setup_first_pass"         // Each player adds one period
  | "round_focus"              // Lens declares focus
  | "round_turns"              // Players take turns adding cards
  | "round_legacy"             // Lens picks a Legacy (optional)
  | "scene_setup"              // Setting up a scene
  | "scene_roleplay"           // Scene is being played out
  | "game_over";

export interface GameState {
  version: string;             // Schema version for migrations
  // Setup
  bigPicture: string;
  firstPeriod?: Period;         // Bookend start
  lastPeriod?: Period;          // Bookend end
  palette: PaletteEntry[];
  
  // Players
  players: Player[];
  currentLensIndex: number;    // Who is the Lens this round
  currentPlayerIndex: number;  // Whose turn it is within the round
  
  // Timeline
  cards: Card[];               // All cards (periods, events, scenes)
  
  // Round tracking
  round: number;
  focus: FocusTheme | null;
  phase: GamePhase;
  
  // History log
  history: any[];              // Placeholder for history entries
  
  // Multi-model config
  defaultModel?: PlayerModelConfig;
  arenaMode: boolean;
}
