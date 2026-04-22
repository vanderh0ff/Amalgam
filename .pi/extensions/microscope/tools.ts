import { Type } from "@sinclair/typebox";
import { StringEnum } from "@mariozechner/pi-ai";
import { MicroscopeState } from "./state.js";
import { generateId } from "./utils.js";
import { Period, Event, Scene, PaletteEntry } from "./types.js";
import { MicroscopeRules } from "./rules.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export function registerTools(pi: any, state: MicroscopeState) {
  pi.registerTool({
    name: "microscope_add_period",
    label: "Add Period",
    description: "Add a new Period card to the timeline",
    parameters: Type.Object({
      name: Type.String({ description: "The name/title of the Period" }),
      tone: StringEnum(["light", "dark"] as const),
      description: Type.Optional(Type.String()),
      afterPeriodId: Type.Optional(Type.String({ description: "The ID of the Period after which this one should be inserted" })),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      const s = state.getState();
      const currentPlayer = state.getCurrentPlayer() || { name: "Setup" };
      let order = 0;
      const periods = s.cards.filter(c => c.type === "period").sort((a, b) => a.order - b.order);
      
      if (params.afterPeriodId) {
        const idx = periods.findIndex(p => p.id === params.afterPeriodId);
        if (idx !== -1) {
          if (idx < periods.length - 1) {
            order = (periods[idx].order + periods[idx+1].order) / 2;
          } else {
            order = periods[idx].order + 1000;
          }
        }
      } else if (periods.length > 0) {
        order = periods[0].order / 2;
      }

      const newPeriod: Period = {
        id: generateId(),
        type: "period",
        name: params.name,
        tone: params.tone,
        description: params.description,
        createdBy: currentPlayer?.name || "Setup",
        round: s.round,
        order: order
      };

      const validation = MicroscopeRules.validateCard(newPeriod, s);
      if (!validation.valid) {
        return { content: [{ type: "text", text: `Error: ${validation.reason}` }] };
      }

      state.pushUndoState();
      state.addCard(newPeriod);
      return {
        content: [{ type: "text", text: `Added Period: ${params.name}` }],
        details: { card: newPeriod }
      };
    }
  });

  // Import a saved game state from a JSON file
  pi.registerTool({
    name: "microscope_import_state",
    label: "Import Game State",
    description: "Import a complete Microscope game state from a saved JSON file.",
    parameters: Type.Object({
      filePath: Type.String({ description: "Path to the microscope-save-*.json file" }),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      const cwd = _ctx?.cwd || process.cwd();
      try {
        const fullPath = resolve(cwd, params.filePath);
        let json: string;
        try {
          json = await readFile(fullPath, "utf8");
        } catch (readError: any) {
          if (readError.code === "ENOENT") {
            return { content: [{ type: "text", text: `File not found: '${params.filePath}'. Check the path and try again.` }] };
          }
          throw new Error(`Failed to read file: ${readError.message}`);
        }
        let data: any;
        try {
          data = JSON.parse(json);
        } catch (parseError: any) {
          return { content: [{ type: "text", text: `Invalid JSON in '${params.filePath}': ${parseError.message}.` }] };
        }
        try {
          state.importState(data);
        } catch (importError: any) {
          return { content: [{ type: "text", text: `Runtime error during import: ${importError.message}. Check the extension's import logic.` }] };
        }
        return { content: [{ type: "text", text: `Game state imported successfully from ${params.filePath}` }] };
      } catch (e: any) {
        return { content: [{ type: "text", text: `Import failed: ${e.message}` }] };
      }
    },
  });

  pi.registerTool({
    name: "microscope_add_event",
    label: "Add Event",
    description: "Add a new Event card inside a Period. Required arguments: name (the title of the event), description (details of what happens), periodId (the ID of the parent Period), and tone (must be 'light' or 'dark').",
    parameters: Type.Object({
      periodId: Type.String({ description: "The ID of the Period this event belongs to" }),
      name: Type.String({ description: "The name/title of the Event" }),
      tone: StringEnum(["light", "dark"] as const),
      description: Type.String({ description: "Details of what happens in this event" }),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      const s = state.getState();
      const currentPlayer = state.getCurrentPlayer();
      const existing = s.cards.filter(c => c.parentId === params.periodId);
      const order = existing.length > 0 ? Math.max(...existing.map(c => c.order)) + 1 : 0;

      const newEvent: Event = {
        id: generateId(),
        type: "event",
        parentId: params.periodId,
        name: params.name,
        tone: params.tone,
        description: params.description,
        createdBy: currentPlayer.name,
        round: s.round,
        order: order
      };

      const validation = MicroscopeRules.validateCard(newEvent, s);
      if (!validation.valid) {
        return { content: [{ type: "text", text: `Error: ${validation.reason}` }] };
      }

      state.pushUndoState();
      state.addCard(newEvent);
      return {
        content: [{ type: "text", text: `Added Event: ${params.name} inside Period ${params.periodId}` }],
        details: { card: newEvent }
      };
    }
  });

  pi.registerTool({
    name: "microscope_start_scene",
    label: "Start Scene",
    description: "Start a new Scene roleplay inside an Event. You must provide an explicit tone (light or dark), the eventId, and the question.",
    parameters: Type.Object({
      eventId: Type.String({ description: "The ID of the Event this scene belongs to" }),
      question: Type.String({ description: "The question this scene answers" }),
      tone: StringEnum(["light", "dark"] as const),
      location: Type.Optional(Type.String({ description: "Optional setting or location for the scene" })),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      const s = state.getState();
      const currentPlayer = state.getCurrentPlayer();
      const existing = s.cards.filter(c => c.parentId === params.eventId);
      const order = existing.length > 0 ? Math.max(...existing.map(c => c.order)) + 1 : 0;

      const newScene: Scene = {
        id: generateId(),
        type: "scene",
        parentId: params.eventId,
        name: params.question,
        question: params.question,
        tone: params.tone,
        location: params.location,
        characters: [],
        dialogue: [],
        createdBy: currentPlayer.name,
        round: s.round,
        order: order
      };

      const validation = MicroscopeRules.validateCard(newScene, s);
      if (!validation.valid) {
        return { content: [{ type: "text", text: `Error: ${validation.reason}` }] };
      }

      state.pushUndoState();
      state.addCard(newScene);
      state.setPhase("scene_roleplay");
      
      return {
        content: [{ type: "text", text: `Started Scene: ${params.question}` }],
        details: { card: newScene }
      };
    }
  });

  pi.registerTool({
    name: "microscope_set_focus",
    label: "Set Focus",
    description: "The Lens player declares the Focus theme for this round",
    parameters: Type.Object({
      text: Type.String({ description: "The Focus theme (e.g. 'The Rebellion')" }),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      state.pushUndoState();
      state.setFocus(params.text);
      return {
        content: [{ type: "text", text: `Focus set to: "${params.text}"` }]
      };
    }
  });

  pi.registerTool({
    name: "microscope_add_palette",
    label: "Add Palette Entry",
    description: "Add a Yes or No entry to the world's Palette",
    parameters: Type.Object({
      type: StringEnum(["yes", "no"] as const),
      text: Type.String(),
    }),
    async execute(_id, params: any, _signal, _onUpdate, _ctx: any) {
      state.pushUndoState();
      const entry: PaletteEntry = {
        type: params.type,
        text: params.text,
        addedBy: "AI"
      };
      state.addPaletteEntry(entry);
      return { content: [{ type: "text", text: `Added to Palette (${params.type.toUpperCase()}): ${params.text}` }] };
    }
  });

  pi.registerTool({
    name: "microscope_advance_turn",
    label: "Advance Turn",
    description: "Signal that you have finished your turn",
    parameters: Type.Object({}),
    async execute(_id: string, _params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      state.advanceTurn();
      return {
        content: [{ type: "text", text: "Turn advanced." }]
      };
    }
  });

  pi.registerTool({
    name: "microscope_assign_model",
    label: "Assign Model",
    description: "Assign a model/provider to an AI player",
    parameters: Type.Object({
      playerName: Type.String(),
      provider: Type.String(),
      modelId: Type.String(),
    }),
    async execute(_id: string, params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      const s = state.getState();
      const p = s.players.find(p => p.name === params.playerName);
      if (p) {
        p.model = { provider: params.provider, modelId: params.modelId };
        state.applyMutation({ players: s.players });
        return { content: [{ type: "text", text: `Assigned ${params.modelId} to ${params.playerName}` }] };
      }
      return { content: [{ type: "text", text: `Player ${params.playerName} not found.` }] };
    }
  });

  pi.registerTool({
    name: "microscope_scene_dialogue",
    label: "Scene Dialogue",
    description: "Add a line of dialogue or action to the current scene. You must provide your character's name and the text they say or do.",
    parameters: Type.Object({
      character: Type.String({ description: "The name of the character speaking" }),
      text: Type.String({ description: "What the character says or does" }),
    }),
    async execute(_id: string, params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      const s = state.getState();
      if (s.phase !== "scene_roleplay") {
        return { content: [{ type: "text", text: "Error: No scene is currently being roleplayed." }] };
      }

      state.addDialogue(params.character, params.text);
      return { content: [{ type: "text", text: `${params.character}: ${params.text}` }] };
    }
  });

  pi.registerTool({
    name: "microscope_end_scene",
    label: "End Scene",
    description: "End the current scene by providing the final answer to the question",
    parameters: Type.Object({
      answer: Type.String({ description: "The answer to the scene's question" }),
    }),
    async execute(_id: string, params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      const s = state.getState();
      if (s.phase !== "scene_roleplay") {
        return { content: [{ type: "text", text: "Error: No scene is currently being roleplayed." }] };
      }

      state.endScene(params.answer);
      return { content: [{ type: "text", text: `Scene ended. Answer: ${params.answer}` }] };
    }
  });

  pi.registerTool({
    name: "microscope_set_scene_characters",
    label: "Set Scene Characters",
    description: "Define the characters that are present in the current scene.",
    parameters: Type.Object({
      characters: Type.Array(Type.Object({
        name: Type.String({ description: "Name of the character" }),
        playedBy: Type.String({ description: "Name of the player who will play this character" }),
        description: Type.Optional(Type.String({ description: "Brief description of the character" }))
      }))
    }),
    async execute(_id: string, params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      const s = state.getState();
      if (s.phase !== "scene_roleplay") {
        return { content: [{ type: "text", text: "Error: No scene is currently being roleplayed." }] };
      }

      state.setSceneCharacters(params.characters);
      return { content: [{ type: "text", text: `Characters set: ${params.characters.map((c: any) => c.name).join(", ")}` }] };
    }
  });

  // Remove a card (period or event) from the timeline
  pi.registerTool({
    name: "microscope_remove_card",
    label: "Remove Card",
    description: "Remove a card (period or event) from the timeline. Removing a period cascades to all its child events.",
    parameters: Type.Object({
      cardId: Type.String({ description: "The ID of the card to remove" }),
    }),
    async execute(_id: string, params: any, _signal: any, _onUpdate: any, _ctx: any) {
      state.pushUndoState();
      try {
        const removedId = state.removeCard(params.cardId);
        return {
          content: [{ type: "text", text: `Removed card: ${params.cardId}` }],
          details: { removedId }
        };
      } catch (e: any) {
        return { content: [{ type: "text", text: `Error: ${e.message}` }] };
      }
    }
  });

  // Undo the last state-changing operation
  pi.registerTool({
    name: "microscope_undo",
    label: "Undo",
    description: "Undo the last state-changing operation",
    parameters: Type.Object({}),
    async execute(_id: string, _params: any, _signal: any, _onUpdate: any, _ctx: any) {
      try {
        state.undo();
        return { content: [{ type: "text", text: "Operation undone." }] };
      } catch (e: any) {
        return { content: [{ type: "text", text: e.message }] };
      }
    }
  });

  pi.registerTool({
    name: "microscope_view_timeline",
    label: "View Timeline",
    description: "View the current Microscope timeline",
    parameters: Type.Object({}),
    async execute() {
      const s = state.getState();
      let output = `BIG PICTURE: ${s.bigPicture}\n\n`;
      
      const periods = s.cards.filter(c => c.type === "period") as Period[];
      periods.sort((a, b) => a.order - b.order);

      for (const p of periods) {
        output += `${p.tone === "light" ? "☀" : "🌑"} ${p.name.toUpperCase()} (ID: ${p.id})\n`;
        if (p.description) output += `  ${p.description}\n`;
        
        const events = s.cards.filter(c => c.type === "event" && (c as Event).parentId === p.id) as Event[];
        events.sort((a, b) => a.order - b.order);
        for (const e of events) {
          output += `    ${e.tone === "light" ? "★" : "☆"} ${e.name} (ID: ${e.id})\n`;
          if (e.description) output += `      ${e.description}\n`;
          
          const scenes = s.cards.filter(c => c.type === "scene" && (c as Scene).parentId === e.id) as Scene[];
          for (const sc of scenes) {
            output += `      🎭 ${sc.question} [Answer: ${sc.answer || "PENDING"}]\n`;
          }
        }
        output += "\n";
      }

      return {
        content: [{ type: "text", text: output }]
      };
    }
  });

  // --- Read-only introspection tools ---

  pi.registerTool({
    name: "microscope_get_state",
    label: "Get Full State",
    description: "Get the complete game state including players, palette, timeline, round, and phase information.",
    parameters: Type.Object({}),
    async execute() {
      const s = state.getState();

      const periods = s.cards.filter(c => c.type === "period") as Period[];
      const events = s.cards.filter(c => c.type === "event") as Event[];
      const scenes = s.cards.filter(c => c.type === "scene") as Scene[];

      const paletteYes = s.palette.filter(e => e.type === "yes");
      const paletteNo = s.palette.filter(e => e.type === "no");

      const stateSummary = {
        version: s.version,
        bigPicture: s.bigPicture,
        phase: s.phase,
        round: s.round,
        focus: s.focus ? { text: s.focus.text, setBy: s.focus.setBy } : null,
        currentPlayerIndex: s.currentPlayerIndex,
        currentLensIndex: s.currentLensIndex,
        players: s.players.map(p => ({
          name: p.name,
          isHuman: p.isHuman,
          model: p.model,
          stats: p.stats
        })),
        palette: {
          yes: paletteYes.map(e => e.text),
          no: paletteNo.map(e => e.text)
        },
        timeline: {
          periods: periods.map(p => ({
            id: p.id,
            name: p.name,
            tone: p.tone,
            order: p.order,
            events: events.filter(e => (e as Event).parentId === p.id).map(e => ({
              id: e.id,
              name: e.name,
              tone: e.tone,
              scenes: scenes.filter(sc => (sc as Scene).parentId === e.id).map(sc => ({
                question: (sc as Scene).question,
                answer: (sc as Scene).answer
              }))
            }))
          }))
        }
      };

      return {
        content: [{ type: "text", text: JSON.stringify(stateSummary, null, 2) }]
      };
    }
  });

  pi.registerTool({
    name: "microscope_list_players",
    label: "List Players",
    description: "List all players in the game, including their model assignments and statistics.",
    parameters: Type.Object({}),
    async execute() {
      const s = state.getState();

      const output = `PLAYERS\n` +
        `${"=".repeat(40)}\n` +
        s.players.map(p => {
          const modelInfo = p.model ? `${p.model.provider}/${p.modelId}` : "(no model assigned)";
          const info = `${p.name}${p.isHuman ? " (Human)" : ` (AI - ${modelInfo})`}`;
          const stats = `Cards: ${p.stats.cardsCreated} | ☀${p.stats.lightCards} 🌑${p.stats.darkCards} | Periods: ${p.stats.periods} | Events: ${p.stats.events} | Scenes: ${p.stats.scenes}`;
          return `${info}\n  ${stats}${p.personality ? ` | Personality: ${p.personality}` : ""}`;
        }).join("\n") + `\n`;

      return {
        content: [{ type: "text", text: output }]
      };
    }
  });

  pi.registerTool({
    name: "microscope_get_palette",
    label: "Get Palette",
    description: "Get all palette entries organized by type (yes/no).",
    parameters: Type.Object({}),
    async execute() {
      const s = state.getState();

      const output = `PALETTE\n` +
        `${"=".repeat(40)}\n` +
        `YES (${s.palette.filter(e => e.type === "yes").length}):\n` +
        s.palette.filter(e => e.type === "yes").map(e => `  - ${e.text} (by ${e.addedBy})`).join("\n") +
        `\n\nNO (${s.palette.filter(e => e.type === "no").length}):\n` +
        s.palette.filter(e => e.type === "no").map(e => `  - ${e.text} (by ${e.addedBy})`).join("\n") +
        `\n`;

      return {
        content: [{ type: "text", text: output }]
      };
    }
  });

  pi.registerTool({
    name: "microscope_get_scene",
    label: "Get Current Scene",
    description: "Get details of the currently active scene (if any), including question, characters, dialogue, and tone.",
    parameters: Type.Object({}),
    async execute() {
      const s = state.getState();

      if (s.phase !== "scene_roleplay") {
        return {
          content: [{ type: "text", text: "No scene is currently active. Phase: " + s.phase }]
        };
      }

      const activeScene = (s.cards.filter(c => c.type === "scene") as Scene[]).pop();
      if (!activeScene) {
        return {
          content: [{ type: "text", text: "No active scene found in scene_roleplay phase." }]
        };
      }

      const output = `SCENE\n` +
        `${"=".repeat(40)}\n` +
        `Question: ${activeScene.question}\n` +
        `Tone: ${activeScene.tone}\n` +
        `Answer: ${activeScene.answer || "(pending)"}\n` +
        `Location: ${activeScene.location || "(none)"}\n` +
        `Characters:\n` +
        (activeScene.characters?.length > 0
          ? activeScene.characters.map(c => `  - ${c.name} (played by ${c.playedBy})${c.description ? ` - ${c.description}` : ""}`).join("\n")
          : "  (none set)") + "\n" +
        `Dialogue (${activeScene.dialogue?.length || 0} lines):\n` +
        (activeScene.dialogue?.map(d => `  ${d.character}: ${d.text} (by ${d.playedBy})`).join("\n") || "  (none)") + "\n";

      return {
        content: [{ type: "text", text: output }]
      };
    }
  });
}
