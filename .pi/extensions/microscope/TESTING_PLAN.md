# Microscope Extension Testing Plan

This plan outlines the test cases required to validate the functionality, creative logic, and data integrity of the Microscope pi extension.

## 1. Foundation & Setup Tests

### 1.1 New Game Wizard
- **Test**: Run `/microscope`.
- **Expected**: Prompt for Big Picture -> Prompt for AI Count -> Prompt for Bookends.
- **Validation**: Ensure `microscope-state` entry is appended to the session.

### 1.2 Seed Selection
- **Test**: Run `/microscope`, choose "The Machine Awakens".
- **Expected**: Game starts with pre-defined Big Picture, Bookends, and Palette.
- **Validation**: `/palette` should show the seed's suggested entries.

### 1.3 Persistence & Reload
- **Test**: Start a game, then run `/reload` or restart pi.
- **Expected**: Extension reloads and reconstructs state.
- **Validation**: Footer status should still show the game title and round.

## 2. Timeline & Content Tools

### 2.1 Card Hierarchy
- **Test**: 
  1. Add a Period (`microscope_add_period`).
  2. Add an Event inside that Period (`microscope_add_event`).
  3. Add a Scene inside that Event (`microscope_start_scene`).
- **Expected**: Tools succeed and state updates.
- **Validation**: `/timeline` should show a 3-level indented tree.

### 2.2 Validation Rules
- **Test**: Attempt to add an Event without a valid `parentId`.
- **Expected**: Tool returns an error message.
- **Validation**: Card list remains unchanged.

### 2.3 Tone Enforcement
- **Test**: Add cards with both "light" and "dark" tones.
- **Expected**: Timeline displays ☀ and 🌑 icons correctly.
- **Validation**: Stats in `/scoreboard` should reflect the tone counts.

## 3. Game Loop & AI Orchestration

### 3.1 Turn Advancement
- **Test**: Call `microscope_advance_turn`.
- **Expected**: Current player index increments.
- **Validation**: `/status` shows the new current player.

### 3.2 AI Auto-Play
- **Test**: Finish a human turn when the next player is AI.
- **Expected**: Extension sends a follow-up user message prompting the AI.
- **Validation**: AI should call a `microscope_add_*` tool automatically.

### 3.3 Lens Rotation
- **Test**: Complete a full round of turns.
- **Expected**: Round increments, Lens player rotates.
- **Validation**: `/status` shows Round 2 and the next Lens.

## 4. Multi-Model & Arena Mode

### 4.1 Arena Assignment
- **Test**: Run `/arena`.
- **Expected**: AI players are assigned different models from the registry.
- **Validation**: `/models` shows diverse provider/model pairings.

### 4.2 Hot-Swapping
- **Test**: Run a game with Claude and Gemini AI players.
- **Expected**: `pi.setModel()` called before each AI turn.
- **Validation**: Check logs or footer during AI turn to confirm model ID changes.

## 5. Scene Roleplay

### 5.1 Dialogue Injection
- **Test**: During a scene, type text in the terminal.
- **Expected**: Text is captured as "Human" dialogue.
- **Validation**: `/scene` runner shows the new line.

### 5.2 Cross-Model Coherence
- **Test**: Observe two different AI models in a scene.
- **Expected**: Each model responds via `microscope_scene_dialogue`.
- **Validation**: Ensure prompts contain the full scene transcript.

### 5.3 Scene Resolution
- **Test**: Call `microscope_end_scene`.
- **Expected**: Phase returns to `round_turns`, answer is recorded.
- **Validation**: `/timeline` shows the Answer below the Scene question.

## 6. Data Integrity & Portability

### 6.1 Undo
- **Test**: Add a card, then run `/undo`.
- **Expected**: Last card removed, turn rewound.
- **Validation**: `/timeline` no longer shows the card.

### 6.2 JSON Export/Import
- **Test**: 
  1. `/export json`.
  2. Delete session or start `/new`.
  3. `/microscope import <path>`.
- **Expected**: Full game state (players, stats, cards) is restored.
- **Validation**: `/scoreboard` matches the pre-export state.

## 7. Spectator Mode

### 7.1 All-AI Simulation
- **Test**: Run `/microscope spectator`.
- **Expected**: Setup wizard with 0 human players, game starts auto-playing.
- **Validation**: Timeline should grow automatically without user input.
