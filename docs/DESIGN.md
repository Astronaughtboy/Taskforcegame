# TASKFORCE: design and pass criteria

One page that the build, and the three checkers, are held to. Change this page first, then the code.

## The game in one paragraph

You drop into one square kilometre with four other people and almost nothing. Three sectors pay whoever holds
them, one of them pays double, and that one moves. Money buys rifles, plates, cover, vehicles and food, and all of it is on your
back: when you die, it stays where you fell and somebody else picks it up. Between the fights the zone works on you.
You bleed, you get thirsty, you get cold in the snow and the rain. Every round you fire falls, slows and
drifts, and the grass tells you which way.

From survival games: scavenging that matters, wounds that keep costing you, hunger, thirst, cold, the shock of a big hit,
and the fear of losing what you carry. From large-scale warfare games: a contested zone everybody is drawn to, pay for
every useful act, buying your way up, building cover, vehicles, destruction. No names, text, art or code are taken from any other game.

## Rules of the design

1. **Wind is one thing.** The same vector moves grass, trees, smoke, rain and bullets. A player who looks can shoot.
2. **Everything has a price and a payoff.** A useful act pays at once, with the reason on screen.
3. **Needs are slow, wounds are fast.** Needs shape a 12 or 25 minute match and are nearly silent in a 5 minute one.
4. **Realism must be readable.** If something realistic kills you, the screen has already told you why.
5. **The fight is never far.** Anyone may drop 110 to 160 m short of the ground that pays double, on their own side of it. Nobody drops onto it, not even its holder: both sides walk in, so taking it never settles a match. A short match opens there; the longer ones open at base.
6. **Power is delivered, or bought sooner.** The tank and the helicopter reach each base a third of the way into a match. Cash brings them early.
7. **The zone does not forget.** In the longer matches thirst, hunger and cold carry over from one life to the next.
8. **Behind is not beaten.** The further a side trails, the more its ground pays, up to 60 % more. A Campaign's target is set so that most of them last their 25 minutes.
9. **Frame rate comes before fidelity.** A lower tier loses effects and pixels, never cover, sight lines or people.

## Engine: Ridgeline (`src/engine/`)

Our own WebGPU renderer, written for this game. three.js stays as a maths and mesh-building library; none of its
renderers run when WebGPU is available. Browsers without WebGPU get the older WebGL 2 renderer by themselves.

| Stage | What it does |
| --- | --- |
| Cull (compute) | Every wall, rock, tree and bush is one row in a buffer. A compute pass picks the visible ones for the eye and for each shadow map, and writes the indirect draws, so the whole zone is about a dozen draws |
| Grass (compute) | Blades are scattered, thinned with distance and culled on the graphics card |
| Sun shadows | Three nested maps. People, guns and vehicles cast into the near two; the far one is redrawn only when it has to be |
| Sky (compute) | Lit clouds marched into a panorama, a small part of it per frame. Fog, reflections and shade read the same panorama |
| Scene | Linear HDR, 4x multisampling, one lighting model: GGX sun, sky light, point lights, bounce |
| Resolve | Weighted by brightness. Contact shade and light shafts go in here |
| Effects | Soft particles, tracers, rain and snow over the resolved picture |
| Finish | Bloom, exposure that adapts, one tone curve, grade per zone, sharpening, grain |

Surfaces are scans of real ones from Poly Haven (CC0; list in TEXTURES.md): 16 materials, cloth, leather, gun wood, and a leaf atlas. `tools/pack.js` shrinks the originals in `art/` to 40 files, 14.7 MB, in `public/tex/`, graded to the colours the game was lit for. They ship with the game, so no other site is asked for anything. They are fetched at low priority after the renderer's own code; a surface that is not there 4.5 s later is painted by a compute shader instead and changed for the scan when it arrives. Rust in sheets, plaster fallen from brick and damp in concrete are drawn at the size of the wall in `wgsl/world.js`, because a small tile cannot hold them. Budget: 20 MB for all pictures.

### Finding what is near (`src/spatial.js`)

Searches around one spot look only in the squares around it. They are built to give the same answer as looking everywhere.

- Colliders sit in an 8 m grid (`W.grid`). A square with more than 8 of them is cut again into 2 m squares, which walking, standing, sight lines and route finding read.
- Cover points have a 16 m grid of their own; cover the squads build moves in it when it goes up or comes down.
- A sight line (`W.clear`) tests colliders first and stops at the first thing in the way. It leaves `W.hit` alone.
- People and loot stay plain lists: with under 30 people and about 100 things on the ground, a grid for them saves nothing. The loops that run every frame pass over distant ones with one cheap comparison.

## Pass criteria

A checker marks each line PASS, FAIL or CANNOT TELL, with the evidence. Test machine: this one (say which GPU). Numbers name the renderer and tier.

### A. Picture and frame time
- A1. The WebGPU path draws with code in `src/engine/`; no `THREE.WebGLRenderer` is created on it. The console line at boot names renderer, tier, scale and buffer.
- A2. At 1920 x 1080 on High, in play on every map: graphics-card time for a frame has a median of 6 ms or less, script time 3 ms or less.
- A3. In play on every map, 110 draws or fewer for the eye and 60 or fewer for shadows.
- A4. No pipeline is built after the first shown frame, through fire, explosion, death, vehicle, tier change excepted.
- A5. The sun casts shadows from terrain, trees, buildings, people and vehicles; shadow edges do not crawl when the camera turns.
- A6. Lit linearly in HDR with exactly one tone curve. Only lamps, sun, fire and glints bloom. A sunlit wall has no halo.
- A7. Far ground dissolves into the sky's own colour in every weather. No hard line at the horizon.
- A8. No surface shows a repeating grid from standing height, looking across 40 m of ground.
- A9. Materials differ under the same light: wet ground, steel, cloth, bark, plaster and skin can each be told apart in one still.
- A10. The dark is readable: inside a building by day, a doorway and a standing person can both be made out.
- A11. The lowest tier hides and shows exactly what the highest does: the same trees, brush, smoke and fog distance.

### B. Play
- B1. Drop, speed loss and drift come from one drag model. Against published tables: 5.56 and 7.62 x 51 speed at 300 m within 8 %, drop at 300 m from a 100 m zero within 15 %, drift at 300 m in a 4.5 m/s crosswind within 25 %.
- B2. Wind changes with the weather and over time, is the same for every player in a match, and is shown on the HUD. Grass, smoke and rain lean the same way.
- B3. Sights can be zeroed in steps, and a round fired in still air lands on the mark at the zeroed range within 5 cm per 100 m.
- B4. A round loses killing power with speed. Bots hold over and into the wind, and miss more when it is strong.
- B5. Distant shots are heard after the round arrives when the round is faster than sound.
- B6. Wounds bleed until treated; more wounds bleed faster. A big hit can knock you down. Both are readable on screen.
- B7. Water, food and warmth fall at a rate that makes one resupply worth it in 12 minutes, and never kill a player inside a 5 minute match.
- B8. At least eight different acts pay cash, each with its reason on screen. Cash buys weapons, supplies, cover and vehicles; a player with nothing can still get a working rifle.
- B9. A dead player's own weapon can be looted from where they fell.
- B10. One sector is contested at a time, pays double, moves, and the bots go for it.
- B11. Cover can be built, blocks bullets and bodies, and can be destroyed.
- B12. Input to camera is applied in the same frame; no action needs two presses; movement has no stall when changing stance, weapon or speed.
- B13. The rules hold online: the host decides cash, damage and building, and a guest's claim is checked.
- B14. The medical kit (`src/medic.js`) gives each injury its own answer: a tourniquet stops all bleeding fast, a splint mends limbs and is the only cure for a fracture, morphine masks pain for a while, epinephrine gives a burst of speed and wind and gets a knocked-down player up, saline brings back the most health over time. Effects that last show their time left, and each has a cost. I opens the kit, X uses the dressing, picks the tourniquet for heavy bleeding and the splint for a fracture, and falls back on the kit when dressings run out. F gives a squadmate whatever fits. Supplies are bought on their own shelf, found in the zone and taken off the dead.

### C. Ready for OpenGame
- C0. The store text in `opengame.json` promises only what this build does. Online play is offered nowhere until the build has a relay address.
- C1. `opengame check . --build` reports no blocking finding.
- C2. First download under 50 MiB, playable within 10 s of navigation on this machine with a cold cache, no request to any other site.
- C3. With WebGPU missing (`?gl=webgl`) the game boots and plays in WebGL 2 with every rule in B.
- C4. If the graphics device is lost the player is told and can carry on by reloading; settings survive.
- C5. No uncaught error or WebGPU validation error through menu, all four maps, a full short match, results and back.
- C6. Memory after four map changes is within 15 % of after the first.
- C7. Fullscreen, pause and mute go through the OpenGame SDK when framed. Keyboard focus and Escape behave.
- C8. Text is readable and nothing overlaps at 1024 x 640, 1366 x 768 and 1920 x 1080, with the new HUD parts showing.
- C9. No secret, no private detail and no other game's name or art in the build.

## Interface

- Two faces, both self-hosted under the Open Font License: Oswald 400 for the name, headings and big numbers, Inter 400 and 600 for everything read. Sentence case, no wide-tracked capitals.
- One accent, gold: the way forward, money, and the sector that pays double. Ours is blue and round, theirs is orange and a diamond, nobody's is white and square; shape always repeats what colour says.
- Every size comes from the root font size in `index.html`, so the layout is the same picture at every window size.
- In the match, each corner has one job (left top: objective, left bottom: you, right bottom: weapon, right top: kills) and the middle stays clear. The map, scores and pause hide the rest of the display.
- No `backdrop-filter`, SVG filters or `clip-path` over the canvas: they cost frames.
- Display keys are read with `input.tapped()`, never `input.pressed()`: on a frame slower than 20 ms the simulation runs in steps and the first step uses `pressed` up.

### Loadout screen

- A gun workbench (`src/bench.js`): one very large side view of the gun in a dark room with blurred lights, square part slots above and below it, a thin line from each slot to a dot on the gun, tick boxes for what to show. The reference is for layout and mood only; names, icons and models are ours.
- Opening a slot shows the parts for it with the change in numbers beside them (`better`, `worse`) before anything is chosen. Drag turns the gun, the wheel zooms.
- The room light comes from above and behind (`benchLight()` in `src/game.js`, `studio()` in `engine/wgsl/lib.js`): the front stays dark so the edges carry the shape.

- Two kinds of round per gun. The second ammo slot sets what K swaps to in a match (`change()` in `src/player.js`); the rounds left in the old magazine go back to the reserve. Choosing the round already in the gun swaps the two.
- Tracers (`w.trace`): red for VIPER, green for RAVEN, amber for MILITIA. Every fourth round of machine guns and vehicle guns is one. Other bullets keep only a faint streak. A tracer has a glowing head with a minimum size, so it still shows when it flies straight away from you.
- Zoom ring (`ring()` and `RINGS` in `src/kit.js`): only sights sold as variable zoom, 1-6x, 3-9x and the built-in sniper scopes. Wheel or + and - while aiming. Look speed follows the zoom.
- Scopes on the gun: at every zoom the gun stays in view and the reticle sits in its eyepiece. Eyepieces are measured in `eyepieceOf` (`src/parts.js`); both renderers clear the gun from that disc. The full-screen scope is left only for a scope with no measured eyepiece.
- Barrel in the glass (`lowZoom` in `src/kit.js`, 3x and below as printed): a second camera looks along the front of the gun (`barrelView` in `src/guncamo.js`) and both renderers lay that picture, slightly soft, into the bottom of the glass. The middle stays clear. More zoom pushes the barrel down, and past 3x it slides out of the glass.
- Eleven slots (`SLOTS` in `src/kit.js`): optic, muzzle, underbarrel, magazine, side rail, barrel, stock, pistol grip, ammunition, second sight, second ammo. A gun only offers what the real one could take (no buffer-tube stock on a fixed-stock rifle, no coupled magazines on a belt gun), and `clash()` drops pairs that cannot sit together.
- Parts trade: every gain costs weight, handling or noise. Weight counts, so a fully dressed gun is slower to raise.
- A gun with two sights (magnifier, 1-6x, side mount, canted sight) switches with the `sight` key; each has its own eye point and must land in the middle of the screen.
- Fitted parts travel as one number (`packAtt`), old saves are read by `oldAtt`. Add new choices at the end of a slot's list so saved guns keep their parts.
- Redeploy screen: number keys 6 to 0 are the guns, so a class with more than five is dealt out over pages with key 5. No key may mean two things.

## Guns in hand

- Look: near-black worn steel and polymer, brighter only on edges and scratches, dust in the low places. Darkness comes from low reflectance, not from black paint; a small lift keeps the shaded side from going solid black. Both renderers carry the same recipe (`heldF` in `engine/wgsl/world.js`, `heldMat` in `src/shaders.js`): change both.
- Ready stance (`stanceOf` in `src/player.js`, setting `aimStyle`): a gun is carried against the chest and does not fire there. Holding the right mouse button brings it up to fire from the hip, and letting go lowers it. A click, shorter than a quarter second and with no shot in it, brings the sights up and leaves them up; another click, sprinting or changing guns lowers them. The crosshair shows only with the gun up, and pulling the trigger with it down says how to raise it. Settings keep the plain hold and toggle; a gamepad, melee and mounted guns work as before.
- Hold: low right, muzzle pointing toward the middle. Out of the sights every gun sits a little lower still (`SINK` in `src/player.js`). Bounds for every gun: nothing nearer than 12 cm, at most 22% of the picture. Sights stay centred when aimed.
- Chest carry (`CHEST` in `src/player.js`): a carried gun is drawn in close and lies flat across the chest, its side toward the body and its muzzle to the left, low in the picture. It is placed by the two hands on it, so a short gun and a long one sit alike, and both forearms come from the body. Sprinting keeps it there with a little more sway. Raising it swings the muzzle forward and out in one arc, and the gun points ahead before the first round leaves. Reloads and other work of the hands take it back out to the hip; looking around freely shows it still held at the chest.
- 46 guns. All but the KS-12 and FS-58P stand on a model of their own; list and artists in MODELS.md. No maker name or marking may be readable on any of them.
- Ten fittings are real models too (sights, grip, suppressor, weapon light). Drawn ones stand in until the files arrive, and on other soldiers.
- Weapon light: side rail, key L. It uses the fourth point light, which always exists, so switching it on builds nothing.
- Parts are placed by measured mounts in `src/real.js`; a grip or lamp may not float more than a few millimetres off the gun.

## Animations

- Throwing, healing, plates, building, looting, reloading, steering, mounted gun and getting in and out all have hands that do the work, and other soldiers show the same actions from outside.
- Healing (`src/acts.js`): the dressing is measured off the forearm of the hand model and rides on its wrist joint, so it hugs the sleeve in every pose. The roll goes round that same axis, each turn is laid down as the roll passes, the loose strip leaves the dressing along its surface, and the flat hand presses down on it at the end.
- Medical kit (`src/acts.js`): injectors are uncapped and pressed into the forearm, a tourniquet is strapped on and its rod twisted, a splint is laid along the forearm and strapped down, and a saline bag is held up with its line running to the arm. Whatever stays on the arm is fitted to the same measured sleeve as the dressing.
- Sunglasses at the start of a match (`src/glasses.js`): life-size aviators with a thin polished frame, nose pads and hinged temples. The left hand lifts them from below by one temple in an arc, flicks the other temple open, turns them once to look through the lenses, brings them to the face and seats them, then opens its fingers and drops away. The hand stays closed on the frame throughout, and the head dips a little to meet them. With reduced motion they simply stand in view.
- Their lenses are see-through on both renderers: one pass tints what lies behind (darker at the top), a second adds the reflection of the sky and the sun. They are drawn after everything solid and write no depth (`LENS` in `engine/wgsl/world.js`, `lensMats` in `src/shaders.js`). The frame is drawn in the same place, so that the whole pair can melt into the tint over the picture as it is seated.
- An animation never delays the key press that started it, except that a gun has to come up before it fires (below). Eases are closed form, so they are the same at 30 and 144 frames a second.
