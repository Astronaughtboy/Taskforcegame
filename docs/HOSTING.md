# Hosting a match for friends

1. Double-click `Host with friends.cmd`. It builds the game, starts the server and opens the game in your browser.
2. First time only: Tailscale prints an address asking you to allow Funnel. Open it, approve, return to the window. A brand-new link can take up to ten minutes to work.
3. In the game: **Play online > Co-op with friends > Open lobby > Copy invite link**. Send the link.
4. Friends open the link in Chrome or Edge, type a name and press Join. They install nothing.
5. Press **Start match**. A friend may see the menu first: they press Resume.

Leave the server window open while you play. Ctrl+C there closes the server and the link.

- Co-op puts up to five people on VIPER against bots; a sixth to tenth player goes to RAVEN. "Host a private match" splits people over both sides.
- Friendly fire is on unless you turn it off when you set up the match.
- The host's browser runs the bots. Keep that tab in front: switching away hands hosting to somebody else.
- Anyone with the link can open the game while the server runs. The match itself needs its six-character code.
- Online matches use the two small maps (Depot Yard, Container Terminal).

## How it works

`server/host.mjs` serves `dist/` and passes messages between players (`src/protocol.js` has the kinds and limits). It has no dependencies, keeps nothing on disk and listens on this computer only; `--share` publishes it with `tailscale funnel`. `npm run host` runs it without the public link. `PORT` and `PUBLIC_URL` can be set for another host or tunnel.
