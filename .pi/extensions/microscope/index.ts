import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { MicroscopeState } from "./state.js";
import { generateId } from "./utils.js";
import { Period, Scene, PlayerStats, Event } from "./types.js";
import { registerTools } from "./tools.js";
import { buildGameContext } from "./prompts.js";
import { ModelManager } from "./model-manager.js";
import { SceneRunnerComponent } from "./scene-runner.js";

import { TimelineRendererComponent } from "./timeline-renderer.js";
import { PaletteRendererComponent } from "./palette-renderer.js";
import { SEEDS } from "./seeds.js";
import { AI_PERSONALITIES } from "./ai-player.js";
import { writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { getPersonalityPrompt } from "./ai-player.js";

export default function (pi: ExtensionAPI) {
  console.log("Microscope extension loading...");
  const state = new MicroscopeState(pi);
  const modelManager = new ModelManager();

  // Register LLM tools
  registerTools(pi, state);

  // Restore state on session start
  pi.on("session_start", async (_event, ctx) => {
    state.restore(ctx.sessionManager.getBranch());
    if (state.isActive()) {
      pi.setSessionName(`Microscope: ${state.getState().bigPicture.substring(0, 30)}`);
    }
    updateFooter(ctx);
  });

  // Handle compaction
  pi.on("session_before_compact", async (_event, _ctx) => {
    return { cancel: false };
  });

  // Filter context for long games
  pi.on("context", async (event) => {
    if (!state.isActive()) return;
    
    if (event.messages.length > 20) {
      const messages = [
        event.messages[0], // Keep system prompt
        ...event.messages.slice(-19)
      ];
      return { messages };
    }
  });

  // Handle per-player temperature
  pi.on("before_provider_request", (event, ctx) => {
    if (!state.isActive()) return;
    const currentPlayer = state.getActiveReactionPlayer() || state.getCurrentPlayer();
    if (!currentPlayer || currentPlayer.isHuman) return;
    
    const temp = currentPlayer.temperature ?? 1.0;
    const payload = event.payload as any;
    
    if (ctx.model?.provider === "google") {
      return { 
        ...payload, 
        generationConfig: { ...(payload.generationConfig || {}), temperature: temp }
      };
    } else if (ctx.model?.provider === "anthropic" || ctx.model?.provider === "openai" || ctx.model?.provider === "mistral") {
      return { ...payload, temperature: temp };
    }
    
    // Fallback for unknown providers
    return payload;
  });

  // Helper to trigger AI turns with fallback
  async function triggerAI(player: any, message: string, ctx: any) {
    try {
      await modelManager.activatePlayerModel(player, pi, ctx);
      await pi.sendUserMessage(message, { deliverAs: "followUp" });
    } catch (e: any) {
      const errorText = e.message?.toLowerCase() || "";
      const isQuotaError = errorText.includes("usage has expired") || 
                           errorText.includes("quota exceeded") || 
                           errorText.includes("invalid api key") ||
                           errorText.includes("429") ||
                           errorText.includes("limit");
      
      if (isQuotaError) {
        ctx.ui.notify(`Model failed for ${player.name}: ${e.message}. Falling back to default...`, "warning");
        const defaultModel = modelManager.getSavedModel() || ctx.model;
        if (defaultModel) {
          player.model = { provider: defaultModel.provider, modelId: defaultModel.id };
          state.applyMutation({ players: state.getState().players });
          // Retry with default
          await modelManager.activatePlayerModel(player, pi, ctx);
          await pi.sendUserMessage(message, { deliverAs: "followUp" });
        }
      } else {
        ctx.ui.notify(`Error triggering AI turn: ${e.message}`, "error");
      }
    }
  }

  // Handle dialogue input in scene_roleplay phase
  pi.on("input", async (event, ctx) => {
    if (!state.isActive()) return { action: "continue" };
    const s = state.getState();
    if (s.phase === "scene_roleplay" && event.source === "interactive") {
      state.addDialogue("Human", event.text);
      updateFooter(ctx);

      // Trigger AI reaction after human speaks
      const aiPlayers = s.players.filter(p => !p.isHuman);
      if (aiPlayers.length > 0) {
        // Check if human explicitly targeted a player via @PlayerName
        let activeReactionPlayer = aiPlayers.find(p => event.text.toLowerCase().includes(`@${p.name.toLowerCase()}`));
        
        // Otherwise rotate to the next AI player to avoid randomness
        if (!activeReactionPlayer) {
          const lastReactPlayer = state.getActiveReactionPlayer();
          const lastIdx = lastReactPlayer ? aiPlayers.findIndex(p => p.name === lastReactPlayer.name) : -1;
          activeReactionPlayer = aiPlayers[(lastIdx + 1) % aiPlayers.length];
        }

        state.setActiveReactionPlayer(activeReactionPlayer);
        await triggerAI(activeReactionPlayer, `Human: "${event.text}"\n\n(If you want to speak next, use microscope_scene_dialogue. If this scene is concluded, you can use microscope_end_scene.)`, ctx);
      }

      return { action: "handled" };
    }
    return { action: "continue" };
  });

  // Track AI player turns with model swapping
  pi.on("turn_end", async (event, ctx) => {
    if (!state.isActive()) return;
    const s = state.getState();

    // Restore model if we were reacting
    if (state.getActiveReactionPlayer()) {
      await modelManager.restoreModel(pi);
      state.setActiveReactionPlayer(null);
    }

    // Handle normal turns
    if (s.phase === "round_turns") {
      const currentPlayer = state.getCurrentPlayer();
      if (!currentPlayer.isHuman) {
        await modelManager.restoreModel(pi);
      }
      
      updateFooter(ctx);
      
      const nextPlayer = state.getCurrentPlayer();
      if (!nextPlayer.isHuman) {
        await triggerAI(nextPlayer, `It is now your turn, ${nextPlayer.name}. Please add a card (Period, Event, or Scene) related to the Focus: "${s.focus?.text}"`, ctx);
      }
    }

    // Handle scene dialogue flow - only trigger if an AI hasn't just spoken to avoid loops
    if (s.phase === "scene_roleplay") {
      const lastMessage = event.message;
      const toolsCalled = lastMessage.role === "assistant" ? lastMessage.toolCalls?.map(tc => tc.function.name) : [];
      const aiJustSpoke = toolsCalled?.includes("microscope_scene_dialogue");
      
      if (aiJustSpoke) {
        // AI just spoke, so we explicitly do NOT trigger another AI turn.
        // This ensures the human has a chance to respond.
        return;
      }
    }
  });

  // Inject game context before every LLM call
  pi.on("before_agent_start", async (event, _ctx) => {
    if (state.isActive()) {
      const s = state.getState();
      const currentPlayer = state.getActiveReactionPlayer() || s.players[s.currentPlayerIndex];
      const personality = getPersonalityPrompt(currentPlayer?.personality);
      
      return {
        systemPrompt: event.systemPrompt + "\n\n" + buildGameContext(s, personality),
      };
    }
  });

  // /microscope command - Start a new game with Setup Wizard
  pi.registerCommand("microscope", {
    description: "Start a new Microscope game with the Setup Wizard",
    handler: async (args, ctx) => {
      if (args?.startsWith("import")) {
        const parts = args.split(" ");
        if (parts.length < 2) {
          ctx.ui.notify("Usage: /microscope import <path>", "error");
          return;
        }
        const path = resolve(ctx.cwd, parts[1]);
        try {
          const json = await readFile(path, "utf8");
          const data = JSON.parse(json);
          state.importState(data);
          
          // Configure AI player models from the imported config
          modelManager.configurePlayersFromImport(state.getState().players, ctx);
          
          // Check for incomplete scenes
          const incompleteScenes = state.getIncompleteScenes();
          let summary = "Game state imported successfully!";
          
          if (incompleteScenes.length > 0) {
            summary += `\n⚠ ${incompleteScenes.length} incomplete scene(s) found (missing answers):\n`;
            for (const name of incompleteScenes) {
              summary += `   - "${name}"\n`;
            }
            summary += "These scenes will appear in the timeline but need answers to proceed.";
          }
          
          const s = state.getState();
          pi.setSessionName(`Microscope: ${s.bigPicture.substring(0, 30)}`);
          ctx.ui.notify(summary, "success");
          updateFooter(ctx);
        } catch (e: any) {
          ctx.ui.notify(`Import failed: ${e.message}`, "error");
        }
        return;
      }

      // 1. Seed Selection
      const seedOptions = ["Custom", ...SEEDS.map(s => s.name)];
      const seedChoice = await ctx.ui.select("Choose a starting seed:", seedOptions);
      if (!seedChoice) return;

      let bigPicture = "";
      let startBookend: any = null;
      let endBookend: any = null;
      let initialPalette: any[] = [];

      if (seedChoice === "Custom") {
        bigPicture = await ctx.ui.input("Big Picture (one sentence):", "The Rise and Fall of the Galactic Empire");
        if (!bigPicture) return;

        const startName = await ctx.ui.input("Start Period name:", "Discovery of Hyperspace");
        const endName = await ctx.ui.input("End Period name:", "The Death of the Last Star");
        startBookend = { name: startName || "Start", tone: "light" };
        endBookend = { name: endName || "End", tone: "dark" };
      } else {
        const seed = SEEDS.find(s => s.name === seedChoice)!;
        bigPicture = seed.bigPicture;
        startBookend = seed.startBookend;
        endBookend = seed.endBookend;
        initialPalette = seed.suggestedPalette;
      }

      state.setBigPicture(bigPicture);

      // 2. Player Setup
      const aiCount = await ctx.ui.select("Number of AI players:", ["1", "2", "3"]);
      if (!aiCount) return;

      const isSpectator = args === "spectator";
      if (!isSpectator) {
        state.addPlayer({ name: "Human", isHuman: true, stats: createInitialStats() });
      }

      for (let i = 0; i < parseInt(aiCount); i++) {
        const personality = AI_PERSONALITIES[i % AI_PERSONALITIES.length];
        state.addPlayer({ 
          name: personality.name, 
          isHuman: false, 
          personality: personality.name,
          stats: createInitialStats() 
        });
      }

      // 3. Model setup (Arena Mode by default for multi-model variety)
      await modelManager.setupArenaMode(state.getState().players, ctx);

      // 4. Initialize Cards
      const startPeriod: Period = {
        id: generateId(),
        type: "period",
        name: startBookend.name,
        tone: startBookend.tone,
        createdBy: "Setup",
        round: 0,
        order: 0
      };

      const endPeriod: Period = {
        id: generateId(),
        type: "period",
        name: endBookend.name,
        tone: endBookend.tone,
        createdBy: "Setup",
        round: 0,
        order: 1000000
      };

      state.setBookends(startPeriod, endPeriod);
      for (const p of initialPalette) {
        state.addPaletteEntry(p);
      }

      state.setPhase("round_focus");
      pi.setSessionName(`Microscope: ${bigPicture.substring(0, 30)}`);
      ctx.ui.notify("Microscope game setup complete!", "success");
      updateFooter(ctx);

      // Start auto-play if spectator
      if (isSpectator) {
        const firstAI = state.getCurrentPlayer();
        await triggerAI(firstAI, `Start the game by declaring a Focus theme.`, ctx);
      }
    }
  });

  function createInitialStats(): PlayerStats {
    return { cardsCreated: 0, lightCards: 0, darkCards: 0, periods: 0, events: 0, scenes: 0 };
  }

  // /models command
  pi.registerCommand("models", {
    description: "View or change AI player model assignments",
    handler: async (_args, ctx) => {
      const s = state.getState();
      const aiPlayers = s.players.filter(p => !p.isHuman);
      if (aiPlayers.length === 0) {
        ctx.ui.notify("No AI players in this game.", "info");
        return;
      }

      const available = modelManager.getAvailableModels(ctx);
      const providers = Array.from(available.keys());

      for (const p of aiPlayers) {
        const provider = await ctx.ui.select(`Select provider for ${p.name}:`, providers);
        if (!provider) continue;

        const models = available.get(provider)!;
        const modelId = await ctx.ui.select(`Select model for ${p.name}:`, models.map(m => m.id));
        if (modelId) {
          modelManager.assignModel(p.name, provider, modelId);
          p.model = { provider, modelId }; // Persist in state
          ctx.ui.notify(`Assigned ${modelId} to ${p.name}`, "success");
        }
      }
      
      state.applyMutation({ players: s.players }); // Save changes
    }
  });

  // /arena command
  pi.registerCommand("arena", {
    description: "Toggle Arena Mode (auto-assign different models)",
    handler: async (_args, ctx) => {
      const s = state.getState();
      const arenaMode = !s.arenaMode;
      
      if (arenaMode) {
        await modelManager.setupArenaMode(s.players, ctx);
        ctx.ui.notify("Arena Mode enabled! AI players assigned to different models.", "success");
      } else {
        ctx.ui.notify("Arena Mode disabled.", "info");
      }
      
      state.applyMutation({ arenaMode, players: s.players });
    }
  });

  // /timeline command
  pi.registerCommand("timeline", {
    description: "View the interactive timeline",
    handler: async (_args, ctx) => {
      if (!state.isActive()) {
        ctx.ui.notify("No active game. Start one with /microscope.", "info");
        return;
      }
      await ctx.ui.custom((_tui, theme, _kb, done) => {
        return new TimelineRendererComponent(state.getState(), theme, () => done(undefined));
      });
    }
  });

  // /palette command
  pi.registerCommand("palette", {
    description: "Show the world palette",
    handler: async (_args, ctx) => {
      if (!state.isActive()) {
        ctx.ui.notify("No active game.", "info");
        return;
      }
      await ctx.ui.custom((_tui, theme, _kb, done) => {
        return new PaletteRendererComponent(state.getState(), theme, () => done(undefined));
      });
    }
  });

  // /focus command
  pi.registerCommand("focus", {
    description: "Show current Focus",
    handler: async (_args, ctx) => {
      const s = state.getState();
      if (s.focus) {
        ctx.ui.notify(`CURRENT FOCUS: "${s.focus.text}" (set by ${s.focus.setBy})`, "info");
      } else {
        ctx.ui.notify("No focus set for this round yet.", "info");
      }
    }
  });

  // /ms-status command
  pi.registerCommand("ms-status", {
    description: "Show game status",
    handler: async (_args, ctx) => {
      if (!state.isActive()) {
        ctx.ui.notify("No active game. Start one with /microscope.", "info");
        return;
      }
      const s = state.getState();
      const lens = state.getCurrentLens();
      const player = state.getCurrentPlayer();
      ctx.ui.notify(`STATUS
Big Picture: ${s.bigPicture}
Round: ${s.round}
Phase: ${s.phase}
Lens: ${lens?.name || "None"}
Current Player: ${player?.name || "None"}
Focus: ${s.focus?.text || "None"}`, "info");
    }
  });

  // /scoreboard command
  pi.registerCommand("scoreboard", {
    description: "Show player statistics and creative analytics",
    handler: async (_args, ctx) => {
      const s = state.getState();
      const th = ctx.ui.theme;
      let output = "CREATIVE SCOREBOARD\n\n";
      for (const p of s.players) {
        const st = p.stats;
        output += `${th.bold(p.name)}${p.isHuman ? " (Human)" : ` (${p.model?.modelId || "Default Model"})`}\n`;
        output += `  Cards: ${st.cardsCreated} | ☀ ${st.lightCards} | 🌑 ${st.darkCards}\n`;
        output += `  Periods: ${st.periods} | Events: ${st.events} | Scenes: ${st.scenes}\n\n`;
      }
      ctx.ui.notify(output, "info");
    }
  });

  // /ms-export command
  pi.registerCommand("ms-export", {
    description: "Export timeline to Markdown (md) or JSON (json)",
    handler: async (args, ctx) => {
      const format = args === "json" ? "json" : "md";
      const s = state.getState();

      if (format === "json") {
        const filename = `microscope-save-${Date.now()}.json`;
        const path = resolve(ctx.cwd, filename);
        await writeFile(path, JSON.stringify(s, null, 2));
        ctx.ui.notify(`Game state exported to ${filename}`, "success");
        return;
      }

      let md = `# ${s.bigPicture}\n\n## Timeline\n\n`;
      const periods = s.cards.filter(c => c.type === "period") as Period[];
      periods.sort((a, b) => a.order - b.order);

      for (const p of periods) {
        md += `### ${p.tone === "light" ? "☀" : "🌑"} ${p.name} [${p.tone.toUpperCase()}]\n`;
        if (p.description) md += `*${p.description}*\n\n`;
        
        const events = s.cards.filter(c => c.type === "event" && (c as Event).parentId === p.id) as Event[];
        events.sort((a, b) => a.order - b.order);
        for (const e of events) {
          md += `#### ★ ${e.name} [${e.tone.toUpperCase()}]\n`;
          if (e.description) md += `${e.description}\n\n`;
          
          const scenes = s.cards.filter(c => c.type === "scene" && (c as Scene).parentId === e.id) as Scene[];
          for (const sc of scenes) {
            md += `##### 🎭 ${sc.question} [${sc.tone.toUpperCase()}]\n`;
            md += `**Answer:** ${sc.answer}\n\n`;
          }
        }
      }
      
      const filename = `microscope-${Date.now()}.md`;
      const path = resolve(ctx.cwd, filename);
      await writeFile(path, md);
      ctx.ui.notify(`Timeline exported to ${filename}`, "success");
    }
  });

  // /scene command to open the runner
  pi.registerCommand("scene", {
    description: "Open the scene roleplay runner",
    handler: async (_args, ctx) => {
      const s = state.getState();
      if (s.phase !== "scene_roleplay") {
        ctx.ui.notify("No scene is active.", "info");
        return;
      }

      const scene = s.cards.filter(c => c.type === "scene").pop() as Scene;
      await ctx.ui.custom((_tui, theme, _kb, done) => {
        return new SceneRunnerComponent(scene, theme, () => done(undefined));
      });
    }
  });

  // /ms-undo command
  pi.registerCommand("ms-undo", {
    description: "Undo the last card added",
    handler: async (_args, ctx) => {
      const lastCard = state.getLastAddedCard();
      if (!lastCard) {
        ctx.ui.notify("Nothing to undo", "info");
        return;
      }

      state.removeCard(lastCard.id);
      ctx.ui.notify(`Undone: ${lastCard.name}`, "info");
    }
  });

  // Helper to update the footer status
  function updateFooter(ctx: any) {
    if (state.isActive()) {
      const s = state.getState();
      const lens = s.players[s.currentLensIndex]?.name || "?";
      const focus = s.focus?.text || "None";
      const turn = s.players[s.currentPlayerIndex]?.name || "?";
      
      ctx.ui.setStatus("microscope", `🔬 R${s.round} | Lens: ${lens} | Focus: ${focus} | Turn: ${turn}`);
    } else {
      ctx.ui.setStatus("microscope", undefined);
    }
  }
}
