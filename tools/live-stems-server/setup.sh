#!/usr/bin/env bash
# Installs the live stems server (about 8 GB: PyTorch with CUDA and two models). Needs uv and an NVIDIA GPU.
set -euo pipefail
cd "$(dirname "$0")"
[ -x venv/bin/python ] || uv venv --python 3.12 venv
uv pip install --python venv/bin/python --index-strategy unsafe-best-match -r requirements.txt
mkdir -p models
fetch() { # file, sha256, url
  [ -f "models/$1" ] || { curl -fL --retry 3 -o "models/$1.part" "$3"; mv "models/$1.part" "models/$1"; }
  echo "$2  models/$1" | sha256sum -c -
}
# HT-Demucs (MIT, Meta): the file name ends with the start of its SHA-256.
fetch 955717e8-8726e21a.th 8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4 https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th
# CED-mini audio tagging, exported by sherpa-onnx.
fetch ced-mini.tar.bz2 bec8bfa0af2c20ec3a9e7c6dd6c92d0fb6e96d6b25370ebe7a48e7283a60a02c https://github.com/k2-fsa/sherpa-onnx/releases/download/audio-tagging-models/sherpa-onnx-ced-mini-audio-tagging-2024-04-19.tar.bz2
[ -d models/ced ] || { mkdir models/ced; tar -xjf models/ced-mini.tar.bz2 -C models/ced --strip-components=1 --no-same-owner; }
echo "Ready. Start with: npm run live-stems"
