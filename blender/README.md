# The town and characters

Blender 5.2 builds the town, lightmaps, characters and props. The processed files ship in `public/game` and `public/ph`; the raw kits are not in the repository.

## Rebuilding the town

`blender/town3.py` assembles the village, bakes Cycles lightmaps and exports the GLB. It expects the CC0 Quaternius kits unzipped in `%TEMP%/np_assets` (paths at the top of the script).

```bash
blender -b -P blender/town3.py -- --preview
blender -b -P blender/town3.py -- --samples 256 --res 2048
node scripts/town.mjs
```

`node scripts/town.mjs` converts the lightmaps to WebP, compresses the GLB and writes the files into `public/game/town`. Do not run `gltf-transform optimize` or `prune` on `town.glb`: they drop `uv1` and `COLOR_1`, which carry the baked light. In `town3.py`, do not add `pack_islands` after `smart_project`.

The Aurora Line and square geometry live in `src/game/CityRail.tsx` and `src/game/RailSquare.tsx`; the map heights and anchors are read from `public/game/town/layout.json`. Keep the platform, signage and colliders aligned when moving the street.

## Characters and props

```bash
node scripts/cast.mjs          # retarget the Grab3D CC0 characters to the shared rig
node scripts/lod.mjs           # rebuild the distant character mesh index
node scripts/market.mjs        # repack the market props
blender -b -P blender/sack.py  # build the sack and render the shop image (Cycles)
node scripts/pack-sack.mjs     # publish the optimized sack model and image
```

Review the staged GLBs in `blender/cast/output` before copying them into `public/game/chars`. The cast and market sources use CC0 assets from Grab3D, Quaternius and Poly Haven.

## Phones and lighter devices

Phones and tablets load the `lite` texture and model sets. After changing a model, lightmap or tile:

```bash
node scripts/phone-assets.mjs
npm run build
```

## Textures

`node scripts/masonry.mjs` fetches the CC0 Poly Haven source maps and `blender/terrace.py` renders the terrace atlas. `public/ph/tex` and `public/ph/hdri` hold the runtime textures and sky; `public/ph/models/street_lamp_01` is the only Poly Haven model loaded at runtime. `public/ph/CREDITS.txt` lists the sources.
