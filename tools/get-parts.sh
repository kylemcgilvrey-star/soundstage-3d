#!/bin/bash
# Downloads the large files the Windows installer needs and checks each is exactly the expected one.
set -euo pipefail
mkdir -p vendor vendor-win
get() { [ -f "$2" ] || curl -sSfL --retry 4 -o "$2" "$1"; echo "$3  $2" | sha256sum -c -; }
get https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz vendor-win/ffmpeg.gz 8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77
gunzip -c vendor-win/ffmpeg.gz > vendor-win/ffmpeg.exe
get https://nodejs.org/dist/v22.24.0/win-x64/node.exe vendor-win/node.exe f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825
get https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/d54ed9eb60e258ea82131c6ee14578628816456a/htdemucs_fp16weights.onnx vendor/htdemucs.onnx d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a
# Finds faces for head tracking (MediaPipe, by Google). The program comes from npm, the model is fetched here.
mkdir -p renderer/vendor/face && cp node_modules/@mediapipe/tasks-vision/vision_bundle.mjs node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.{js,wasm} renderer/vendor/face/
get https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task renderer/vendor/face/face_landmarker.task 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff
# The virtual 7.1 device games play to. VB-Audio allows it to be passed on unchanged with other programs, as donationware.
if get https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack43.zip vendor-win/vbcable.zip 66fd0a4d9f4896ff41632b7e3d53892c085c4561f53e8ae8d0f0bc10eedd1cdd; then rm -rf vendor-win/vbcable && mkdir -p vendor-win/vbcable && { if command -v unzip >/dev/null; then unzip -q vendor-win/vbcable.zip -d vendor-win/vbcable; else 7z x -y -bso0 -ovendor-win/vbcable vendor-win/vbcable.zip; fi; }
elif [ -n "${CI:-}" ]; then exit 1; else rm -f vendor-win/vbcable.zip; mkdir -p vendor-win/vbcable; echo "VB-CABLE could not be downloaded here. The app will link to its web page instead."; fi
CXX=$(command -v x86_64-w64-mingw32-g++ || command -v g++); "$CXX" -O2 -std=c++17 -static -s -o vendor-win/surround.exe surround/surround.cpp -lole32 -loleaut32 -lksuser -lwinmm -lshell32 -luuid -ladvapi32
