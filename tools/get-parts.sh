#!/bin/bash
# Downloads the large files the Windows installer needs and checks each is exactly the expected one.
set -euo pipefail
mkdir -p vendor vendor-win
get() { [ -f "$2" ] || curl -sSfL --retry 4 -o "$2" "$1"; echo "$3  $2" | sha256sum -c -; }
get https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz vendor-win/ffmpeg.gz 8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77
gunzip -c vendor-win/ffmpeg.gz > vendor-win/ffmpeg.exe
get https://nodejs.org/dist/v22.24.0/win-x64/node.exe vendor-win/node.exe f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825
get https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/d54ed9eb60e258ea82131c6ee14578628816456a/htdemucs_fp16weights.onnx vendor/htdemucs.onnx d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a
