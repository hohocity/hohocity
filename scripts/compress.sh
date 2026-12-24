#!/usr/bin/env bash
# Lightmaps: the bake writes PNG; the site ships WebP.
cd "$(dirname "$0")/../public/np"
for f in lm_*.png; do ffmpeg -v error -y -i "$f" -c:v libwebp -quality 90 -compression_level 6 "${f%.png}.webp"; done
ls -la lm_*.webp village.glb
