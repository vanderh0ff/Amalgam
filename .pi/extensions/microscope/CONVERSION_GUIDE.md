# Converting LLM Chat Games to the Microscope Extension

If you have an existing game of Microscope played in a standard LLM chat (like ChatGPT, Claude.ai, or Gemini), you can convert it into the structured JSON format required by the pi extension. 

## The Conversion Prompt

Copy and paste the following prompt into your existing chat. It will instruct the LLM to analyze the history and produce the valid JSON schema.

---

### Copy/Paste this Prompt:

> Act as a data parser. Analyze our Microscope game history and extract the current state into a structured JSON object. 
>
> Follow this exact schema:
>
> ```json
> {
>   "version": "1.0.0",
>   "bigPicture": "The one-sentence summary",
>   "palette": [
>     { "type": "yes" or "no", "text": "The rule", "addedBy": "Player name" }
>   ],
>   "players": [
>     { 
>       "name": "Name", 
>       "isHuman": true/false, 
>       "personality": "Optional archetype", 
>       "stats": { "cardsCreated": 0, "lightCards": 0, "darkCards": 0, "periods": 0, "events": 0, "scenes": 0 } 
>     }
>   ],
>   "currentLensIndex": 0,
>   "currentPlayerIndex": 0,
>   "round": 1,
>   "focus": { "text": "Current focus", "setBy": "Lens name", "round": 1 },
>   "phase": "round_turns",
>   "arenaMode": false,
>   "cards": [
>     {
>       "id": "uuid-v4",
>       "type": "period",
>       "name": "Period Title",
>       "tone": "light" or "dark",
>       "description": "Optional details",
>       "createdBy": "Player name",
>       "round": 1,
>       "order": 0
>     },
>     {
>       "id": "uuid-v4",
>       "type": "event",
>       "parentId": "id-of-period",
>       "name": "Event Title",
>       "tone": "light" or "dark",
>       "description": "Details",
>       "createdBy": "Player name",
>       "round": 1,
>       "order": 0
>     },
>     {
>       "id": "uuid-v4",
>       "type": "scene",
>       "parentId": "id-of-event",
>       "name": "Scene Question",
>       "question": "The question",
>       "answer": "The answer",
>       "tone": "light" or "dark",
>       "createdBy": "Player name",
>       "round": 1,
>       "order": 0,
>       "dialogue": [],
>       "characters": []
>     }
>   ]
> }
> ```
>
> **Requirements:**
> 1. Assign a unique UUID to every card.
> 2. Ensure `parentId` on Events correctly points to their Period `id`.
> 3. Ensure `parentId` on Scenes correctly points to their Event `id`.
> 4. Order the cards chronologically according to our timeline.
> 5. If dialogue for a scene is missing, leave the `dialogue` array empty.
> 6. Set `phase` to "round_turns" if we are currently playing, or "round_focus" if a new focus is needed.

---

## How to Import

1. **Save as File**: Copy the JSON output from the LLM and save it as a file (e.g., `my-game.json`) in your project directory.
2. **Run Pi**: Open pi in that same directory.
3. **Run Import Command**:
   ```bash
   /microscope import my-game.json
   ```
4. **Resume Playing**: Your timeline, palette, and players will be restored. Use `/timeline` to verify the state.

## Schema Tips

- **IDs**: If you don't have UUIDs, any unique string will work as long as the `parentId` references match.
- **Tones**: Tones must be lowercase `"light"` or `"dark"`.
- **Phases**: Valid phases are `setup_palette`, `setup_first_pass`, `round_focus`, `round_turns`, and `scene_roleplay`.
