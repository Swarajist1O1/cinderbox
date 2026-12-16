# Cinderbox

A tiny falling-sand alchemy sandbox. Pour sand, water, lava, fire, acid, oil, gunpowder and more into a
procedurally generated world and watch them react.

Everything runs in the browser. There's no build step: open `index.html`.

## Features

- A small set of materials that all react with each other: lava cools into stone in water, acid eats through sand,
  plants spread through water, seeds grow into flowers, gunpowder detonates in chain reactions
  that throw debris, and a drop of acid turns a whole lake into acid. Also:
  - **Wet sand.** Sand soaks up water and wicks it along. Damp sand sticks, so you can pour steep
    towers and sandcastles by a pool. It dries slowly, or at once next to fire.
  - **Damp gunpowder.** Flood a charge and it's a dud: water seeps through the heap and puts out lit fuses.
    Blasts don't set it off; fire dries it first, then it goes up.
  - **Heat.** Lava boils lakes before it crusts over, slowly melts down through rock and sand, flashes oil
    into spitting fire, and bursts violently when acid hits it. Fire at the shore boils water away.
  - **Steam and ice.** Steam melts ice and condenses back into water on it.
  - **Moss and seeds.** Plants fed by water creep up damp rock faces as moss. Seeds on wet sand sprout
    sooner and grow taller.
- Seeded worlds built procedurally: 10 landform styles (including open ocean with coral and volcanic
  islands), 3 climates, caves, buried caches, seas and lakes,
  and features such as volcanoes, trees, ruins, floating islands and springs. The same seed always builds
  the same world, so you can share a world by sharing its seed. The **land** menu forces a landform for
  new worlds.
- **Skies and light.** Nine skies (starry night, aurora, sunset, dawn, clear day, storm, blood moon,
  nebula, toxic haze), each with its own light that tints the whole world. The seed picks one to suit
  the climate, or choose one from the **sky** menu. Caves get a dark rock backdrop that fades in away
  from their openings, and it follows the world live: dig, melt or blast terrain and the shadows shift with it.
- **Volcanoes erupt.** Active volcanoes erupt by themselves every 30 to 120 seconds. Press **erupt**
  (or `B`) to set off every volcano in the world, or blow up gunpowder in a crater.
- **Fills any screen, at any detail.** A new world matches the window's shape and is sized so each cell is
  about 4 screen pixels (160 to 256 rows), so big screens get finer grain instead of bigger blocks. Terrain,
  trees, explosions and the brush all scale with it, so a world keeps its shape at any detail. Seed links
  include the size (`#seed=abc&w=395&h=255`) so they rebuild the exact same world on any screen.
- **Multiplayer for up to 4 players.** One player hosts a room and the others join with a 5-letter code or
  an invite link. Everyone paints in the same world at the same time and sees each other's cursors.

## Controls

All shortcuts sit under the left hand. Materials use their first letter where it's free:

| Key | Action |
| --- | --- |
| `S` sand · `W` water · `R` stone (rock) · `F` fire · `D` seed · `A` acid · `G` gunpowder · `T` steam · `C` cloner · `V` void · `E` eraser | pick a material |
| `1` oil · `2` lava · `3` ice · `4` wood · `5` plant | pick a material |
| drag / hold right-click | paint / erase (the cursor turns into an eraser) |
| `Z` / `X` (or scroll) | smaller / bigger brush |
| `B` | erupt volcanoes |
| `Space` | pause |
| `Q` | mute |
| `Shift`+`R` | new random world |
| `Shift`+`C` | clear |

## Multiplayer: how it works

- **Peer-to-peer first.** Browsers connect directly over WebRTC using [PeerJS](https://peerjs.com).
  PeerJS's free public server is used only to introduce players to each other.
- **Relay fallback.** When the game is served by `server.js`, that server also relays game traffic over a
  WebSocket. A joining player tries both at once: a direct link wins if it opens within about 3 seconds,
  otherwise the relay carries the game. This covers networks that block peer-to-peer (mobile data, campus
  and office Wi-Fi, two players behind one router). Everyone must open the game from the same
  `server.js` address. On a plain static host there is no relay, so only direct links work.
- **Host-driven lockstep.** The host runs the world at 60 ticks/s. Every player's edits go to the host,
  which applies them at the start of a tick and broadcasts that tick's list of edits. Each client replays the
  same edits and steps on its own copy of the world.
- **Bandwidth.** The simulation is fully deterministic (one seeded PRNG, and no browser-dependent maths
  inside the sim), so roughly 10 KB/s travels per player. The full world is sent only when someone joins
  or a new world starts.
- **Drift check.** Every 90 ticks the host sends a hash of its world. A client whose copy has drifted
  automatically gets a fresh snapshot.
- **The host's tab runs the room.** If the host closes it, the room ends and everyone keeps playing solo
  in the current world. Switching to another tab is fine: a background worker keeps the world ticking.
- **Who controls what.** Only the host can pause, clear, start a new world or change the land and sky.
  Those controls are greyed out for everyone else, and the host ignores such requests from clients.
  Anyone can paint and erupt volcanoes.
- **World shape.** The room uses the host's world size. Players with other screen shapes see it scaled to fit.

**Running the relay.** `node server.js` serves the game on http://127.0.0.1:8080 with the relay at
`/relay` (Node 18+, no packages needed). To let friends in, expose that port through a tunnel (for example
`ssh -p 443 -R0:127.0.0.1:8080 free@a.pinggy.io`) or run it on any Node host with `HOST=0.0.0.0 PORT=...`.
It only ever serves `index.html` and `vendor/`. To use a relay running elsewhere from a static copy of the
game, set `RELAY_URL` in `index.html` (e.g. `'wss://your-host.example/relay'`).

**TURN instead.** Alternatively, put a TURN server in `index.html`
(`const TURN={urls:[...],username:'...',credential:'...'}`), e.g. from a free
[Metered](https://www.metered.ca/stun-turn) account. Those credentials ship inside the page, so anyone who
opens the game could read them.

## Hosting

The game is a static site (`index.html` plus the `vendor/` folder: PeerJS and the Pixelify Sans font). Upload it to any static host or
game platform. For multiplayer that also works on networks that block peer-to-peer, run `server.js` instead
(see above).

- **itch.io:** zip `index.html` and the `vendor/` folder, create a project with *Kind of project: HTML*,
  upload the zip, and tick *This file will be played in the browser*. A viewport of 1100 × 860 fits well.
  Inside itch's frame the invite button copies the room code instead of a link.
- **Netlify Drop, GitHub Pages and similar hosts:** upload the folder as-is. Invite links (`#room=CODE`)
  and seed links (`#seed=...`, plus `&land=` and `&sky=` when you picked one) work there.

```sh
zip -r cinderbox.zip index.html vendor
```

## Credits

- [PeerJS](https://peerjs.com) (MIT), `vendor/peerjs.min.js`.
- [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) by the Pixelify Sans Project Authors, SIL Open Font License 1.1 (`vendor/fonts/`).
