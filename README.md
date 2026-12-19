# ENERGIA

An energy-grid strategy game for UN Sustainable Development Goal 7. Every game generates a new city with its own climate, coastline, rivers and demand. Read the land, drag producers onto the map, and keep the lights on with power that is reliable, affordable and clean. Volta, the AI companion, analyses the city and explains every decision, and the Energy Academy teaches how each producer works.

Open `index.html` in a modern browser. No build step or server is needed.

Costs and outputs are illustrative game values. The Academy's real-world ranges are typical published figures.


## Modes

- **Basic** and **Advanced**: ten-day games graded A to E.
- **Endless Mode**: Advanced rules with no day limit. Demand growth speeds up after day 10, events arrive more often after day 15, and losing too much habitat to power plants triggers a public backlash. Survive as long as you can, or retire to see your score.
- **Meltdown Mode**: Endless with every dial turned up. Less starting money, a 75% clean target and a stricter public (you lose below 20% approval or $−100M). A threat level rises every five days, raising demand growth, the carbon charge and upkeep. Plants break down at random (older ones more often), so you need enough spare capacity to lose your biggest plant, which grid engineers call N-1. Meltdown adds fuel embargoes, cyberattacks that lock batteries, heat domes and superstorms that trip your biggest plant. Each day scores points, worth more at higher threat levels and for clean, reliable days.
- **Ultra Mode**, the hardest: Meltdown with every dial turned up again. Even less starting money, an 80% clean target, and you lose below 25% approval or $−50M. The threat level starts at II and rises every four days, demand grows faster, a city event arrives every day or two (mostly the Meltdown disasters, the first on day 2), plants break down 50% more often (up to three a day), blackout fines are higher and a perfect day earns the public's approval only slowly. It keeps its own high score and has its own achievement.
- **Cheat code**: type `MONEYBAGS` in the City code box (or `MONEYBAGS 22` for city 22), then pick any mode. You start with $10,000,000M instead of the usual budget. After that everything works as normal: money goes up and down, you can still go bankrupt, and scores and achievements count.
- **Sandbox Mode** (extra, free play): build your own world. Press **Edit map** to paint deep or shallow sea, beaches, plains, forest, desert, hills, mountains, rivers, lakes, geothermal vents, homes, the city centre and industry, and to make tiles sunnier, cloudier, windier or calmer. You can also set the climate or start from a blank map. **Import a real place**: search for any town on a free OpenStreetMap map (Leaflet + Nominatim), fit the area in the frame, and the game fetches its coastline, rivers, lakes, parks and forests, land use, streets, summits and real power plants from the free Overpass API and turns them into a map, with the real plants shown in the preview. No API keys or accounts. Offline, **import a map picture** instead (a screenshot from any web map): it is decoded on your device into water, parks and forest, city, sand and open land, ignoring the map's buttons, panels, labels and logo. You see a preview before using either one. Sandbox also has unlimited money, all ten producers, no losing, no day limit and a weather picker. Sandbox games don't count towards best scores or achievements.
- **Power Arcade** (extra, minigames): seven short energy games, each under a minute, opened from the title screen or Menu › Minigames. **Frequency Keeper** (ramp a gas plant to hold the grid at 50 Hz), **Sun Catcher** (catch sunlight on a solar panel, dodge smog, clouds block it), **Wire Up** (turn power line pieces to connect every home, boards grow), **Battery Trader** (charge when power is cheap, sell in the evening peak, even get paid at negative prices), **Lights Out** (switch off lights in empty rooms before the waste adds up), **Storm Watch** (pause wind turbines before gusts over 25 m/s break them) and **Quiz Blitz** (rapid energy questions from the Academy). Each has bronze, silver and gold medals, keeps a best score, ends with a real-world fact, works with mouse, touch or keyboard, and has a portrait layout for phones. Gold in five games unlocks the Arcade ace achievement. The arcade never touches the city or its random numbers.
- **Map size**: pick **Normal** (32 × 20, the default and the classic map), **Large** (40 × 25) or **Huge** (48 × 30) on the title screen before choosing a mode. Bigger maps have more land and a bigger city with more homes, so demand, income and starting money all grow by about the extra area (1.6× for Large, 2.3× for Huge) and the challenge stays fair. A city code on Normal always gives the same city as before; shared results name the map size.
- **Pseudo-3D map**: the light comes from the top left. Biomes blend gradually into each other, with trees, sand and grass spilling over the borders; hill-shading gives the land relief; the coast stands above the sea on a small cliff; and trees, hills, mountains, houses, towers and factories have lit and shaded sides and cast shadows. The terrain is drawn once into a cache, so it costs nothing per frame.
- **2D / 3D view**: the switch beside the overlay buttons shows the map as the flat 2D map or as a 3D block diorama seen at an angle. In 3D, drag to move around, scroll or pinch to zoom, and use the buttons in the corner to turn the map a quarter at a time or show the whole map again. Building, dragging cards, hovering, inspecting, power flow, night and blackouts all work in 3D. It is drawn on the same canvas without WebGL, the terrain is cached, and the Quality slider applies as in 2D (Low and Still also draw the 3D terrain at a lower resolution). The map editor switches back to 2D. The choice is remembered; 2D is the default. In 3D every producer is its own block model (solar arrays, turbines with spinning rotors, a dam, gas, coal and biomass plants with stacks, a nuclear cooling tower and dome, geothermal wells and battery containers), drawn back to front so houses, trees and hills in front of a plant hide it properly. A plant built on a city tile blends in: solar panels go on the factory roof, batteries sit in a yard among the homes, shops or factories, and heavy plants on industry keep a warehouse at the back. The 3D cursor is a glass box that wraps whatever stands on the tile and tucks behind anything in front of it.
- **Recommended order**: Basic → Advanced → Endless → Meltdown → Ultra. The title screen numbers the modes and marks the next one to try. Every mode stays open.
- **Simple layout**: the header has one Menu (New city, How to play, Tutorial, Energy Academy, Sound). The side panel puts Run day first, shows the three key projection numbers with the rest behind More stats, keeps Volta's two main buttons with the others behind More…, and folds the goals into a panel that says how many you are meeting. On phones the header shrinks to two short lines.
- **First-day guide**: in a player's first game, Volta first shows the 2D | 3D switch and how to move, zoom and turn the 3D map, then walks them through day 1 in three moves: build, check the chart for red, run the day. It points at one part of the screen at a time without dimming or blocking anything, and moves on by itself when the player does each step. Skip it (or press Esc) any time; it doesn't come back once finished or skipped. How to play offers "Walk me through day 1" to replay it on day 1.
- **Basic Mode tutorial**: Volta's first-day guide starts by itself in every new Basic Mode game, walking through build, check and run on day 1. Skip it any time. Games started from a typed city code (replays and the live demo) only show it to brand-new players, like the other modes.
- **Tutorial**: a step-by-step guided tour of every part of the screen. New players can open it from the first-day guide ("Full tour instead"), and it no longer starts by itself. It explains each meter, overlay, producer, Volta's buttons, the chart, the weather outlook, running a day and the scoring, with extra steps in Endless and Meltdown. Use Next and Back (or the arrow keys) and Skip tutorial (or Esc). Replay it any time from the Tutorial button or How to play.

## CodeFest 2026 notes

- SDG: **Goal 7, Affordable and Clean Energy** (with links to Goal 13, Climate Action). The end screen shows an SDG 7 scorecard: access (7.1), clean share (7.2), efficiency (7.3), affordability and CO₂ avoided.
- Runs offline from `index.html` (fonts fall back to system fonts without internet). For the Web Builders category, push these files to a GitHub repository and turn on GitHub Pages, with `index.html` at the root.
- Real-place import uses only free, keyless OpenStreetMap services and follows their usage policies: the attribution "© OpenStreetMap contributors" is always shown, place search (Nominatim) runs only when you press Search and at most once a second, and each import makes one Overpass request. Map data © OpenStreetMap contributors, available under the Open Database License. The rest of the game works without internet. OpenStreetMap refuses map tiles to pages opened straight from a file (they send no web address), so for the real-place import serve the folder over http: GitHub Pages, or `npm start` (which runs `npx serve`) or `python -m http.server` in this folder, then open the address it prints. It also can't run inside a Claude artifact, which blocks outside maps.
- No API keys are in the code. Volta, the grid companion, answers only through its quick buttons, using the game's built-in simulation rules. "How Volta works" in the game explains where its advice comes from and its limits.

## Code structure

| File | What it does |
|---|---|
| `data.js` | Producer stats, climates, weather, city names and all Energy Academy text |
| `engine.js` | Pure simulation with no DOM: seeded city generation, placement rules, hour-by-hour dispatch, environment and scoring |
| `sprites.js` | Canvas drawing for terrain and every producer |
| `mapimport.js` | Sandbox map import: turns OpenStreetMap data, or a map picture, into a game map (pure code, no network, unit-tested) |
| `vendor/leaflet/` | Leaflet 1.9.4 map viewer (BSD-2-Clause), loaded only when the real-place importer opens |
| `game/` | The interface, in fourteen files loaded in order (each starts with a note on what it holds): |
| `game/core.js` | The game state `S`, formatting, saved settings, sound and small helpers |
| `game/map.js` | The map canvas: terrain and overlay caches and the per-frame drawing |
| `game/effects.js` | Map animations (weather, dust, sparks, birds), the day banner, confetti and weather icons |
| `game/life.js` | Cars on the streets, people on the pavements and animals in the fields, in 2D and 3D, scaled by the Quality slider. Decoration only: it never touches the game's random numbers |
| `game/build.js` | The producer tray, drag and drop, keyboard building, the tooltip, building and selling |
| `game/panels.js` | The projection and side panels: header meters, stats, chart, forecast and goals |
| `game/day.js` | Running a day, the day report, the end of the game and achievements |
| `game/volta.js` | Volta, the rule-based grid companion |
| `game/academy.js` | The Energy Academy |
| `game/minigames.js` | The Power Arcade: seven energy minigames with medals and best scores |
| `game/tutorial.js` | The guided tutorial |
| `game/firstday.js` | Volta's short first-day guide for new players |
| `game/editor.js` | The Sandbox map editor |
| `game/import.js` | Importing a real place from OpenStreetMap, or a picture of a map |
| `game/main.js` | Save and resume, starting a game, the title screen, menus and keyboard shortcuts |
| `tests/engine.test.js` | Automated tests for the engine |

Run the tests with Node 18 or newer: `node --test tests/engine.test.js` (or `npm test`). They check that city codes are deterministic and portable, energy balances in every hour, no producer exceeds its capacity, batteries stay within their limits, placement rules hold, heatwaves derate steam plants, Endless Mode keeps generating, Meltdown's threat level, breakdowns, events and points behave as described, and the scoring rewards clean, reliable grids.

City generation uses a seeded random number generator and a seeded shuffle (never a random sort comparator), so a city code builds the same city in every browser.
