# Co-op on OpenGame

OpenGame does **not** run the match relay. It hosts the game page and gives **invite links** so friends open the same lobby on opengame.io.

## What OpenGame provides

| Piece | Role |
|-------|------|
| `players.mode: "private"` in `opengame.json` | Game page shows private lobbies (friends, not matchmaking) |
| `og.invite.link(code)` | `https://opengame.io/g/<id>?join=CODE` |
| `og.invite.code` | Friend opened an invite; game joins that room |
| `og.player.handle` | Display name in lobby |

## What TASKFORCE still provides

| Piece | Role |
|-------|------|
| WebSocket relay (`VITE_RELAY`) | Actual netcode between host and guests |
| Room code (6 chars) | Same code goes in OpenGame `?join=` |
| Co-op teams | Host **Teams → Co-op** puts friends on VIPER |

## Player flow (target)

1. Host opens TASKFORCE on **OpenGame** (or local with relay set).
2. **Play online** → host → **Teams: Co-op** → Open lobby.
3. Lobby shows **Copy invite link** (OpenGame URL with `?join=CODE`), not only the raw code.
4. Friend opens the link on opengame.io → game boots → `og.invite.code` is set → auto-join that lobby.
5. All humans sit on VIPER; bots fill RAVEN (and empty VIPER seats).

## Already wired in the client

- `src/main.js`: if `og.invite.code` and relay exist, join at menu.
- `src/ui.js` lobby: prefers `og.invite.link(code)` for the share button.
- `src/game.js`: `this.coop` + `seatPlayer` prefers team 0.

## Deploy checklist

1. Relay online and `VITE_RELAY=wss://…` in the **production** build that OpenGame serves.
2. `opengame.json` has `"players": { "mode": "private", "min": 1, "max": 10 }` (done).
3. Publish/redeploy so the OpenGame page badge and invites match.
4. Host with **Co-op** selected; share the **invite link**, not a random URL.

## Honest limit

Without a relay, invite links still open the game, but join fails with “Online play is not set up”. OpenGame invites + co-op teams are the **product surface**; the relay is the **pipe**.
