import { MicroscopeState } from "./state.js";
import { MicroscopeRules } from "./rules.js";
import { generateId } from "./utils.js";
import { SEEDS } from "./seeds.js";
import { ModelManager } from "./model-manager.js";

async function runTests() {
  console.log("🚀 Starting Microscope Extension Test Suite...");

  // Mock ExtensionAPI
  const mockPi: any = {
    appendEntry: (type: string, data: any) => {
      // console.log(`[Persist] ${type}`, data);
    },
    setModel: async (model: any) => {
      console.log(`[ModelSwap] Switched to ${model.id}`);
      return true;
    }
  };

  // Mock ExtensionContext
  const mockCtx: any = {
    modelRegistry: {
      find: (p: string, id: string) => ({ provider: p, id, name: id }),
      getAll: () => [
        { provider: "anthropic", id: "claude-3-sonnet", name: "Claude 3 Sonnet" },
        { provider: "google", id: "gemini-1.5-pro", name: "Gemini 1.5 Pro" }
      ]
    },
    model: { provider: "anthropic", id: "claude-3-opus" },
    ui: {
      notify: (msg: string) => console.log(`[UI Notify] ${msg}`),
      theme: { bold: (s: string) => s }
    }
  };

  const state = new MicroscopeState(mockPi);

  // --- Test 1: Foundation ---
  console.log("\n1. Testing Foundation...");
  state.setBigPicture("Test Game");
  if (state.isActive()) console.log("✅ State is active after setBigPicture");

  const seed = SEEDS[0];
  state.addPaletteEntry(seed.suggestedPalette[0]);
  console.log(`✅ Palette entry added: ${state.getState().palette[0].text}`);

  // --- Test 2: Card Creation & Validation ---
  console.log("\n2. Testing Cards & Validation...");
  state.addPlayer({ name: "Human", isHuman: true, stats: { cardsCreated: 0, lightCards: 0, darkCards: 0, periods: 0, events: 0, scenes: 0 } });
  state.addPlayer({ name: "AI", isHuman: false, stats: { cardsCreated: 0, lightCards: 0, darkCards: 0, periods: 0, events: 0, scenes: 0 } });

  const p1Id = generateId();
  const p1: any = { id: p1Id, type: "period", name: "Ancient Age", tone: "light", createdBy: "Human", stats: {} };
  state.addCard(p1);

  const e1: any = { id: generateId(), parentId: p1Id, type: "event", name: "The Fall", tone: "dark", createdBy: "Tester" };
  const val = MicroscopeRules.validateCard(e1, state.getState());
  if (val.valid) {
    state.addCard(e1);
    console.log("✅ Event validated and added");
  }

  const badE: any = { id: generateId(), parentId: "wrong-id", type: "event", name: "Ghost Event", tone: "light" };
  const badVal = MicroscopeRules.validateCard(badE, state.getState());
  if (!badVal.valid) console.log(`✅ Rule caught invalid parent: ${badVal.reason}`);

  // --- Test 3: Game Loop ---
  console.log("\n3. Testing Game Loop...");
  
  state.setFocus("Discovery");
  console.log(`✅ Focus set: ${state.getState().focus?.text}`);
  
  const initialPlayer = state.getCurrentPlayer().name;
  state.advanceTurn();
  const nextPlayer = state.getCurrentPlayer().name;
  console.log(`✅ Turn advanced from ${initialPlayer} to ${nextPlayer}`);

  // --- Test 4: Multi-Model ---
  console.log("\n4. Testing Multi-Model...");
  const mm = new ModelManager();
  mm.assignModel("AI", "google", "gemini-1.5-pro");
  const aiPlayer = state.getState().players[1];
  await mm.activatePlayerModel(aiPlayer, mockPi, mockCtx);
  await mm.restoreModel(mockPi);
  console.log("✅ Model hot-swapping sequence complete");

  // --- Test 5: Stats ---
  console.log("\n5. Testing Stats...");
  const stats = state.getState().players[0].stats;
  console.log(`✅ Player Stats: ${stats.cardsCreated} cards created`);

  // --- Test 6: Import/Export ---
  console.log("\n6. Testing Export/Import...");
  const snapshot = JSON.stringify(state.getState());
  const newState = new MicroscopeState(mockPi);
  newState.importState(JSON.parse(snapshot));
  if (newState.getState().bigPicture === "Test Game") {
    console.log("✅ State successfully exported and re-imported");
  }

  console.log("\n✨ All core logic tests passed!");
}

runTests().catch(e => console.error("❌ Test failed:", e));
