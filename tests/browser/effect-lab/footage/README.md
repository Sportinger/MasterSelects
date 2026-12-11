Moving test footage for the docs clips (`scripts/doc-clip.mjs`, `node scripts/docs-media.mjs`).
Generated with Kling for MasterSelects by its owner; free to use in this project.

- `dancer_stage_motion.mp4` – a dancer turning on a dark stage, 6 s, 24 fps, 1920×1080 H.264
  (no audio, 3.6 MB), re-encoded from the original (CRF 21, preset slow, tune film, aq-mode 3
  against banding on the dark curtain; SSIM 0.990 Y, 0.992 overall against it). It keeps the pleats
  of the dress that the 2× detail loops enlarge. The docs clips render it in a 1920×1080 frame, so the
  `crop` values of the clip recipes are 1080p pixels.
- Its colours are the original's: the original is untagged, so the re-encode keeps its YUV values as
  they are and only tags the stream BT.709 limited range afterwards (an `h264_metadata` bitstream
  filter). Tagging the output with ffmpeg's `-colorspace`/`-color_range` options instead makes ffmpeg
  convert every frame through RGB, which made an earlier copy 5 to 7 % darker. The command:

  ```sh
  ffmpeg -i original.mp4 -c:v libx264 -preset slow -tune film -crf 21 -x264-params aq-mode=3 \
    -pix_fmt yuv420p -an -movflags +faststart \
    -bsf:v h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1 \
    dancer_stage_motion.mp4
  ```

  `tests/unit/docsMediaRecipes.test.ts` checks the mean Y, U and V of three frames against the
  original's (when ffprobe is installed). After replacing the footage, run
  `node scripts/docs-media.mjs --adopt <effect ids of its clips>` if the clips were made from the
  same picture, or `--stale` to make them again.

- `opera_house_dolly.mp4` – a slow dolly towards an opera house at dusk, 6 s, 24 fps, 1920×1080
  H.264 (no audio, 2.9 MB): the first clip of the tutorial video `scripts/tutorials/cut-a-video.json`
  (imported as `opera_house.mp4`). Re-encoded from the Kling 3.0 original like the dancer above, only
  at CRF 23 (SSIM 0.985 against it); the same `h264_metadata` tags.

- `black_1080_10s.mp4` – plain black (Y 16 in every frame), 10 s, 30 fps, 1920×1080 H.264, no audio
  (27 KB): the clip under the generators that draw on black (Weave, Flocking, Stick Figure;
  `scripts/doc-clips/scene.json` and `generate.json`). An equivalent one:
  `ffmpeg -f lavfi -i color=black:s=1920x1080:r=30:d=10 -c:v libx264 -pix_fmt yuv420p -an black_1080_10s.mp4`.

The green-screen still for keyers is `../images/greenscreen_dancer.jpg`.

Which footage the tools use is one setting: `footageDir` in `scripts/docShotSettings.mjs`
(or `DOCS_FOOTAGE_DIR`, or `--media <folder>` for one run, e.g. the 1080p original).

- `test_music_chords.mp3` and `test_voice_phrases.mp3` – synthetic test sound for the audio docs pictures
  and clips (`guides/sound.md`, `Audio-Effects.md`): no recording, made by `make-test-sound.py` beside them
  (`python3 -I make-test-sound.py`, needs ffmpeg with libmp3lame). The music is a C, Am, F, G chord loop
  (2.5 s per chord, a bass an octave down, a pluck on every half second, louder on each bar), so waveform and
  meters move; the "voice" is a buzzy tone around 118 Hz with two formant peaks, in 1.8 s phrases of
  syllables with 0.7 s pauses, loud and quiet phrases in turn, so a compressor visibly evens it out. Both
  10 s, 44.1 kHz mono, peaks at −3.5 dB; 96 and 64 kbit/s MP3 (122 and 81 KB).

- `scene_cuts_8shots.mp4` – a 12 s film of eight shots with seven hard cuts, for the scene-cut picture of
  `Proxy-System.md` (`scripts/ui-shots/proxy-system.json`): 1.5 s pieces of `dancer_stage_motion.mp4` and
  `opera_house_dolly.mp4` and four stills from `../images/`, 960×540, 24 fps, no audio, 0.65 MB. Made by
  `make-scene-cuts.sh` beside it (`sh make-scene-cuts.sh`, needs ffmpeg with libx264); the script makes the
  same file byte for byte.
