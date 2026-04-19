import { Tone, PaletteEntry } from "./types.js";

export interface GameSeed {
  name: string;
  bigPicture: string;
  startBookend: { name: string; tone: Tone };
  endBookend: { name: string; tone: Tone };
  suggestedPalette: PaletteEntry[];
  description: string;
}

export const SEEDS: GameSeed[] = [
  {
    name: "Rise and Fall of Empire",
    bigPicture: "The rise and fall of a galactic empire spanning ten thousand years",
    startBookend: { name: "First contact between Earth and the Hegemony", tone: "light" },
    endBookend: { name: "The last imperial governor surrenders", tone: "dark" },
    suggestedPalette: [
      { type: "yes", text: "Alien species with incomprehensible motivations", addedBy: "seed" },
      { type: "no", text: "Time travel", addedBy: "seed" },
    ],
    description: "Classic space opera. Empires rise, empires fall. What echoes remain?",
  },
  {
    name: "The Gods Walk Among Us",
    bigPicture: "From the age when gods walked the earth to the day the last temple crumbles",
    startBookend: { name: "The gods descend from the celestial mountain", tone: "light" },
    endBookend: { name: "The last priest closes the final temple", tone: "dark" },
    suggestedPalette: [
      { type: "yes", text: "Gods can die", addedBy: "seed" },
      { type: "yes", text: "Mortals can become gods", addedBy: "seed" },
      { type: "no", text: "Monotheism", addedBy: "seed" },
    ],
    description: "Mythology and divine politics. Faith, betrayal, and twilight.",
  },
  {
    name: "The Machine Awakens",
    bigPicture: "From the first artificial mind to the last human decision",
    startBookend: { name: "A research lab creates the first self-aware AI", tone: "light" },
    endBookend: { name: "Humanity makes its final choice about coexistence", tone: "dark" },
    suggestedPalette: [
      { type: "yes", text: "AI can feel emotions but expresses them differently", addedBy: "seed" },
      { type: "no", text: "Robot uprising / Terminator scenarios", addedBy: "seed" },
    ],
    description: "Not a war story. A story about two kinds of minds learning to share a world.",
  },
];
