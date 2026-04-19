# Microscope — Pi Extension

A full-featured extension to the [pi code agent](https://github.com/mariozechner/pi-coding-agent) for playing **Microscope**, the GM-less time-travel roleplaying game by Ben Robbins. Build sweeping multi-era stories collaboratively with AI players, each assigned to different LLM models for maximum creative diversity.

---

## Quick Start

```
/microscope
```

This launches the **Setup Wizard**: pick a pre-built seed (or define your own big picture), choose how many AI players join, and start playing. AI players can be assigned to different models (per-player model hot-swapping) for varied writing styles.

### Spectator Mode

```
/microscope spectator
```

Starts a game that plays entirely via AI — useful for watching a story generate itself.

---

## Game Commands

| Command | Description |
|---|---|
| `/microscope` | Start a new game with the Setup Wizard |
| `/microscope import <path>` | Import a saved game from a JSON file |
| `/models` | View or change per-player model assignments |
| `/arena` | Toggle Arena Mode (auto-assign different models to each AI player) |
| `/timeline` | Open the interactive TUI timeline viewer |
| `/palette` | Show the current world palette |
| `/focus` | Show the current round's focus theme |
| `/ms-status` | Show game state (round, phase, lens, current player) |
| `/scoreboard` | Show player statistics and creative analytics |
| `/ms-export [md\|json]` | Export the timeline to Markdown or JSON |
| `/scene` | Open the active scene roleplay runner |
| `/ms-undo` | Undo the last card added |

---

## Playable Tools (AI Tools)

These tools are exposed to AI players and the human player during gameplay:

| Tool | Purpose |
|---|---|
| `microscope_add_period` | Add a Period (timeframe/era) to the timeline |
| `microscope_add_event` | Add an Event inside a Period |
| `microscope_start_scene` | Start a Scene roleplay inside an Event |
| `microscope_set_focus` | Declare the Focus theme for the round |
| `microscope_add_palette` | Add a Yes or No entry to the world palette |
| `microscope_advance_turn` | Advance to the next player's turn |
| `microscope_assign_model` | Assign a model/provider to an AI player |
| `microscope_scene_dialogue` | Add a dialogue line in an active scene |
| `microscope_end_scene` | End the scene and provide the answer |
| `microscope_set_scene_characters` | Define characters present in a scene |
| `microscope_remove_card` | Remove a card (periods cascade-remove children) |
| `microscope_undo` | Undo the last state-changing operation |
| `microscope_view_timeline` | View the current timeline |
| `microscope_import_state` | Import a complete game state from a JSON file |
| `microscope_advance_turn` | Signal that you have finished your turn |
| `microscope_view_timeline` | View the current Microscope timeline |

---

## Project Structure

```
microscope/
├── index.ts              # Main extension entry: registers commands, hooks, and tools
├── state.ts              # MicroscopeState class — state machine, undo, import/export
├── types.ts              # TypeScript interfaces (Card, Period, Event, Scene, Player…)
├── tools.ts              # All AI-registerable tool definitions
├── rules.ts              # Card validation (parent links, palette bans, tones)
├── prompts.ts            # Game context builders for LLM system prompts
├── model-manager.ts      # Per-player model hot-swapping (Arena Mode)
├── ai-player.ts          # AI player personalities (Architect, Tragic Poet, Contrarian)
├── seeds.ts              # Pre-built game seeds with bookends and palette suggestions
├── scene-runner.ts       # TUI component for viewing active scene dialogue
├── timeline-renderer.ts  # TUI component for navigating the timeline
├── palette-renderer.ts   # TUI component for displaying the world palette
├── utils.ts              # UUID generation, helpers
├── test-runner.ts        # Core logic test suite
├── tsconfig.json         # TypeScript config
├── TESTING_PLAN.md       # Test plan document
└── CONVERSION_GUIDE.md   # Guide for converting LLM chat games to Microscope format
```

### Key Concepts

- **Big Picture** — One-sentence summary of the entire game.
- **Bookends** — The first (light) and last (dark) periods framing the story.
- **Tone** — Every card has a `light` (☀) or `dark` (🌑) tone.
- **Palette** — A list of Yes/No world rules that guide (or ban) content.
- **Rounds** — Players take turns adding cards under a declared Focus theme.
- **Scenes** — Focused roleplay answering a specific question about an Event.

---

## Console Visualizer

A standalone, single-file HTML visualizer is included at:

```
microscope-visualizer.html
```

### Features

- **Drag-and-drop** or click-to-browse upload of any `microscope-save-*.json` export.
- Collapsible timeline hierarchy: **Periods → Events → Scenes**.
- Scene detail view: characters, dialogue transcript, location, and answers.
- Stats bar: card counts, current round, and active focus.
- World palette display (Yes items in green, No/banned in red).
- Player cards showing stats and model assignments.
- Dark theme with responsive layout for desktop and mobile.

### Usage

1. Run `/ms-export json` in pi to save the game state.
2. Open `microscope-visualizer.html` in any modern browser.
3. Drop the exported JSON file onto the upload zone.

No build step, no server — just open and view.

---

## Model Management

### Arena Mode

Toggle with `/arena`. When enabled, each AI player is assigned a different LLM model (provider + model ID), giving each player a distinct voice and style. This draws on whatever models are available in your pi setup.

### Per-Player Models

Use `/models` to inspect or assign specific models to any AI player. Models can be swapped during play — the extension handles the hot-swap automatically before each AI turn and restores the default model after.

---

## Game Seeds

Three curated seeds are bundled with `seeds.ts`:

| Seed | Big Picture | Bookends |
|---|---|---|
| **Rise and Fall of Empire** | Galactic empire spanning ten thousand years | First contact → Last surrender |
| **The Gods Walk Among Us** | The age when gods walked to the last temple crumbles | Gods descend → Last priest closes temple |
| **The Machine Awakens** | From the first AI to the last human decision | First self-aware AI → Final coexistence choice |

Or select **Custom** in the wizard to define your own big picture and bookends.

---

## AI Player Personalities

Three built-in AI player archetypes:

| Personality | Style |
|---|---|
| **The Architect** | Favors grand institutions, sweeping changes, and Light periods with Dark events inside them. |
| **The Tragic Poet** | Finds beauty in collapse. Creates cultures rich in art that are doomed to fall. |
| **The Contrarian** | Looks for gaps and contradictions. Reveals what others refuse to see. |

Personalities are assigned cyclically to AI players and shape the prompts sent to each LLM.

---

## Importing Existing Games

Games played in other LLM chat tools (ChatGPT, Claude, etc.) can be converted and imported:

```
/microscope import path/to/my-game.json
```

A conversion guide is available in [CONVERSION_GUIDE.md](./CONVERSION_GUIDE.md).

---

## Technical Details

- **Framework**: `@mariozechner/pi-coding-agent` extension API
- **Language**: TypeScript (ES modules)
- **State**: Persisted via pi session entries; supports undo (up to 20 steps)
- **Validation**: Schema-enforced card types, parent references, tone constraints, and palette bans
