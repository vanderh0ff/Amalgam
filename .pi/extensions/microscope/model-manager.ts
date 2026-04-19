import { ExtensionAPI, ExtensionContext, Model } from "@mariozechner/pi-coding-agent";
import { Player, PlayerModelConfig } from "./types.js";

export class ModelManager {
  private playerModels: Map<string, PlayerModelConfig> = new Map();
  private savedModel: Model | null = null;

  /**
   * Assign a model to a player
   */
  public assignModel(playerName: string, provider: string, modelId: string): void {
    this.playerModels.set(playerName, { provider, modelId });
  }

  /**
   * Called before an AI player's turn — swaps the active model
   */
  public async activatePlayerModel(player: Player, pi: ExtensionAPI, ctx: ExtensionContext): Promise<void> {
    const config = player.model || this.playerModels.get(player.name);
    if (!config) return;

    const model = ctx.modelRegistry.find(config.provider, config.modelId);
    if (!model) {
      ctx.ui.notify(`Model ${config.provider}/${config.modelId} not found for ${player.name}`, "warning");
      return;
    }

    this.savedModel = ctx.model;
    const success = await pi.setModel(model);
    if (success) {
      ctx.ui.notify(`${player.name} is thinking (${config.modelId})...`, "info");
    } else {
      ctx.ui.notify(`No API key for ${config.provider}/${config.modelId}`, "error");
      this.savedModel = null;
    }
  }

  /**
   * Called after an AI player's turn — restores the original model
   */
  public async restoreModel(pi: ExtensionAPI): Promise<void> {
    if (this.savedModel) {
      await pi.setModel(this.savedModel);
      this.savedModel = null;
    }
  }

  public getSavedModel(): Model | null {
    return this.savedModel;
  }

  /**
   * Get available models grouped by provider for the setup UI
   */
  public getAvailableModels(ctx: ExtensionContext): Map<string, Model[]> {
    const models = ctx.modelRegistry.getAll();
    const grouped = new Map<string, Model[]>();
    
    for (const m of models) {
      const list = grouped.get(m.provider) || [];
      list.push(m);
      grouped.set(m.provider, list);
    }
    
    return grouped;
  }

  /**
   * Auto-assign different providers to AI players
   */
  public async setupArenaMode(players: Player[], ctx: ExtensionContext): Promise<void> {
    const available = ctx.modelRegistry.getAll();
    // Simple round-robin assignment for now
    let modelIdx = 0;
    for (const p of players) {
      if (!p.isHuman) {
        const m = available[modelIdx % available.length];
        p.model = { provider: m.provider, modelId: m.id, displayName: m.name };
        modelIdx++;
      }
    }
  }

  /**
   * Configure players from imported state.
   * For each player with a model config, verify the provider/model is available
   * and update the internal playerModels map.
   * Players without a model config are skipped (they'll use the default).
   */
  public configurePlayersFromImport(players: Player[], ctx: ExtensionContext): void {
    const available = ctx.modelRegistry.getAll();
    const availableMap = new Map<string, Model>();
    for (const m of available) {
      availableMap.set(`${m.provider}/${m.id}`, m);
    }

    for (const p of players) {
      if (p.isHuman) continue;

      if (p.model) {
        const key = `${p.model.provider}/${p.model.modelId}`;
        const model = availableMap.get(key);
        if (model) {
          // Valid model — register it for this player
          this.assignModel(p.name, p.model.provider, p.model.modelId);
          // Also persist the displayName if available
          p.model.displayName = model.name;
        } else {
          // Model not available — clear the config so it falls back to default
          console.warn(`Imported model ${key} not available for player ${p.name}. Falling back to default.`);
          p.model = undefined;
        }
      }
    }
  }
}
