# Co-op same-team option

The client already supports co-op. Online play still needs a relay (`VITE_RELAY`).

## How to use (once a relay is up)

1. Run with `VITE_RELAY=wss://your-relay...`
2. Main menu → **Play online** → host a match
3. On host setup, under **Teams**, choose **Co-op (same team)** (or **Together**)
4. Open lobby → share the 6-character code
5. Friends join → they fill **VIPER** first; **RAVEN** stays bots until VIPER has 5 humans

## Already in the code

| File | What it does |
|------|----------------|
| `src/ui.js` | Host **Teams** pick: split / coop; `opts().coop` |
| `src/game.js` | `this.coop = o.coop`; `seatPlayer()` prefers team 0 when coop |
| `src/main.js` | Saves `team: 'split' \| 'coop'`; validates both |
| `src/net.js` | Room codes, host authority |

## Optional polish (if not already applied)

**`src/game.js`** — send and receive `coop` on join so every client shows the lobby note:

In the host `hello` / `init` JSON, include `coop: !!this.coop` next to `ff: this.ff`.

On guest `init` handling, before `setup(...)`:

```js
this.coop = !!m.coop;
```

**`src/ui.js`** — clearer labels:

- Teams: `Co-op (same team)` / `All friends on VIPER; RAVEN is bots`
- Online lead: mention co-op
- Lobby lead: if `g.coop`, prefix with a short co-op sentence
