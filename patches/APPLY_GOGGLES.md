# Apply goggles fixes

Run these commands in the taskforce repo:

```bash
git pull origin main

# Restore complete soldiers.js (current main copy is truncated from an earlier large-file write)
git checkout 85f680346f87e5e5ebdaf0df85bec5b2772a49df -- src/soldiers.js

# Apply realistic goggles model + third-person put-on animation
git apply patches/goggles.patch
```

Then start the game as usual (`npm run dev` or equivalent).

## What this adds

- More realistic ballistic goggles (frame, dual lenses, nose bridge, foam padding, strap, buckle)
- Correct scale/attachment on the head (`WIDER` for `PV.GOG`)
- Third-person hands animation for putting the goggles on (`POSE` index 8 / `DID.goggles`)
- First-person put-on act is already on `main` in `src/acts.js`
- `DID.goggles = 8` is already on `main` in `src/actors.js`
