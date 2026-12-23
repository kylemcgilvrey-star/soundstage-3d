# Soundstage 3D

A Windows app that plays your music through a speaker room you build yourself, heard on headphones.

**Install:** open the newest successful run under [Actions](../../actions/workflows/windows.yml), scroll to Artifacts, download `Soundstage-3D-Setup-1.3.0.exe` and run it. Builds are kept for 90 days. The app is unsigned, so Windows may warn about an unknown publisher: choose "More info", then "Run anyway".

## Build it

1. `npm install` (set `ONNXRUNTIME_NODE_INSTALL=skip` first)
2. `bash tools/get-parts.sh` downloads FFmpeg, Node and the separation model, and checks them.
3. `npm run dist`

Every push to `main` also builds the installer on Windows, installs it and opens it as a test.

`npm start` runs it without packaging. `npm test` checks the song splitter.

## How a song is prepared

It opens at once with a quick split, then an AI model (HTDemucs, run on the graphics card if that is faster, otherwise on the processor) separates vocals, bass, drums and the rest in the background and takes over without a gap. Results are kept in the app's data folder, up to 3 GB. The model runs in `separator/`, a small Node program of its own, because its runtime crashes inside Electron.

## Live PC sound and receivers

"Live PC sound" picks up whatever other programs play (Windows' process loopback, leaving this app's own sound out), splits it as it arrives in `live.js`, and plays it through the room. "7.1 receiver" sends the room to 8 or 6 real channels in Windows order: front left, front right, centre, subwoofer, rear left, rear right, side left, side right. The capture itself is stereo. `test/windows-live.mjs` checks all of this on a virtual 7.1 device.

## Credits

Song separation: HTDemucs by Meta (MIT), converted by StemSplitio, run with ONNX Runtime (MIT) and DirectML. Ear measurements: TH Köln (Neumann KU 100, CC BY-SA 3.0), MIT Media Lab (KEMAR), IRCAM (LISTEN). They were equalised and resampled for this app. Headphone corrections: AutoEq (MIT). Also three.js, music-metadata, Electron and FFmpeg (GPLv3). Licences are in `licenses/`.
