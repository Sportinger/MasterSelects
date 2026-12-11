#!/bin/sh
# Builds scene_cuts_8shots.mp4: a 12 s film of eight shots (seven hard cuts) from the Effect Lab footage
# and stills, for the scene-cut picture of docs/Features/Proxy-System.md (scripts/ui-shots/proxy-system.json).
# Run from this folder: sh make-scene-cuts.sh (needs ffmpeg with libx264).
set -e
ffmpeg -v error -y \
  -ss 0 -t 1.5 -i dancer_stage_motion.mp4 -loop 1 -t 1.5 -i ../images/harbor_town.jpg \
  -ss 0 -t 1.5 -i opera_house_dolly.mp4 -loop 1 -t 1.5 -i ../images/neon_rain_street.jpg \
  -ss 3 -t 1.5 -i dancer_stage_motion.mp4 -loop 1 -t 1.5 -i ../images/greenscreen_dancer.jpg \
  -ss 3 -t 1.5 -i opera_house_dolly.mp4 -loop 1 -t 1.5 -i ../images/dancer_stage.jpg \
  -filter_complex "[0:v][1:v][2:v][3:v][4:v][5:v][6:v][7:v]concat=n=8:v=1:a=0[c];[c]scale=960:540,fps=24,format=yuv420p,setsar=1[out]" \
  -map "[out]" -c:v libx264 -preset slow -crf 30 -an -movflags +faststart scene_cuts_8shots.mp4
