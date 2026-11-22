#!/usr/bin/env bash
# Builds a pure-LGPL libavcodec WASM decoder (no libavformat, no GPL).
# Runs inside the emscripten/emsdk container. Usage: ./build.sh <decoders,comma,separated>
#   docker run --rm -v "$PWD:/w" -w /w emscripten/emsdk:3.1.50 bash build.sh mpeg2video,dnxhd,h264,hevc
# VARIANT=st (default) writes libavcodec.{js,wasm} without pthreads.
# VARIANT=mt writes libavcodec-mt.{js,wasm,worker.js} with pthreads for frame-threaded decoding;
#   it needs SharedArrayBuffer (a cross-origin isolated page) and its own WORK and PREFIX:
#   docker run --rm -e VARIANT=mt -e WORK=/tmp/build-mt -e PREFIX=/opt/ffmpeg-mt -v "$PWD:/w" -w /w emscripten/emsdk:3.1.50 bash build.sh
# Without the container: activate emsdk 3.1.50, put its upstream/bin (llvm-nm) on PATH and set
#   HOST_CC=gcc WORK=<dir> PREFIX=<dir> OUTDIR=<this folder>.
set -euo pipefail
VARIANT="${VARIANT:-st}"
case "$VARIANT" in
  st) NAME=libavcodec; THREAD_CONFIG=--disable-pthreads; THREAD_FLAGS=""; THREAD_LINK=() ;;
  mt) NAME=libavcodec-mt; THREAD_CONFIG=--enable-pthreads; THREAD_FLAGS=" -pthread"
      # The pool is sized by the caller (createLibavcodec({ pthreadPoolSize })): a thread that is
      # not preloaded would need the blocked decode worker's event loop to start.
      THREAD_LINK=(-pthread -sMAXIMUM_MEMORY=2GB "-sPTHREAD_POOL_SIZE=Module[\"pthreadPoolSize\"]||1" "-sEXPORTED_RUNTIME_METHODS=[\"wasmMemory\"]") ;;
  *) echo "Unknown VARIANT '$VARIANT' (st or mt)" >&2; exit 1 ;;
esac
DECODERS="${1:-mpeg2video,dnxhd,h264,hevc}"
PARSERS="${2:-h264,hevc,mpegvideo}"
FFMPEG_TAG="${FFMPEG_TAG:-n7.1.1}"  # commit db69d06eeeab4f46da15030a80d539efb4503ca8
WORK="${WORK:-/tmp/build}"; mkdir -p "$WORK"; cd "$WORK"
[ -d ffmpeg ] || git clone --depth 1 --branch "$FFMPEG_TAG" https://github.com/FFmpeg/FFmpeg.git ffmpeg
cd ffmpeg
git rev-parse HEAD > "${OUTDIR:-/w}/FFMPEG_REVISION"
# configure is run directly (emconfigure cannot exec shell scripts on Windows); needs a host clang for C11 probing.
# Windows/Git Bash: put emsdk upstream/emscripten + upstream/bin + GNU make on PATH, set TMPDIR to a writable dir.
./configure --prefix="${PREFIX:-/opt/ffmpeg}" --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=llvm-nm --host-cc="${HOST_CC:-clang}" \
  --target-os=none --arch=x86_32 --enable-cross-compile \
  --disable-everything --disable-all --disable-gpl --disable-nonfree --disable-version3 \
  --disable-programs --disable-doc --disable-network --disable-autodetect --disable-asm "$THREAD_CONFIG" --disable-debug \
  --enable-avcodec --enable-avutil --enable-decoder="$DECODERS" --enable-parser="$PARSERS" \
  --extra-cflags="-O3 -msimd128$THREAD_FLAGS" --extra-ldflags="$THREAD_FLAGS"
make -j"$(nproc)" install
I="${PREFIX:-/opt/ffmpeg}"
cd "${OUTDIR:-/w}"
mkdir -p out
EXP='["_dec_open","_dec_send","_dec_receive","_dec_flush","_dec_close","_dec_threads","_dec_width","_dec_height","_dec_pix_fmt","_dec_pts","_dec_interlaced","_dec_tff","_dec_plane","_dec_stride","_dec_malloc","_dec_free"]'
emcc -O3 -msimd128 "${THREAD_LINK[@]}" shim.c -I"$I/include" -L"$I/lib" -lavcodec -lavutil \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker,node -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB \
  -sEXPORTED_FUNCTIONS="$EXP" -sEXPORT_NAME=createLibavcodec -sFILESYSTEM=0 -o "out/$NAME.js"
# Emscripten 3.1.50 importiert das Node-Modul sonst auch im Browser statisch.
python3 - "out/$NAME.js" <<'PY_GLUE'
import sys
from pathlib import Path
p = Path(sys.argv[1])
s = p.read_text()
before = s
s = s.replace("import { createRequire } from 'module';\nconst require = createRequire(import.meta.url);",
    "// Node-Abhängigkeiten nur unter Node laden; Browser-Worker brauchen sie nicht.\n"
    "const require = typeof process === 'object' && process.versions?.node\n"
    "  ? (await import('module')).createRequire(import.meta.url) : undefined;")
if s == before: sys.exit('Node-only module import not found in the glue: check the Emscripten version')
p.write_text(s)
PY_GLUE
ls -la out
