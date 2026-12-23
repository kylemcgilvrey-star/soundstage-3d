# Soundstage 3D

A Windows app that plays your music through a speaker room you build yourself, heard on headphones.

**Install:** open the newest successful run under [Actions](../../actions/workflows/windows.yml), scroll to Artifacts, download `Soundstage-3D-Setup-1.0.0.exe` and run it. Builds are kept for 90 days. The app is unsigned, so Windows may warn about an unknown publisher: choose "More info", then "Run anyway".

## Build it

1. `npm install`
2. Put FFmpeg for Windows at `vendor-win/ffmpeg.exe` ([ffmpeg-static b6.1.1](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1), `ffmpeg-win32-x64`).
3. `npm run dist`

Every push to `main` also builds the installer on Windows, installs it and opens it as a test.

`npm start` runs it without packaging. `npm test` checks the song splitter.

## Credits

Ear measurements: TH Köln (Neumann KU 100, CC BY-SA 3.0), MIT Media Lab (KEMAR), IRCAM (LISTEN). They were equalised and resampled for this app. Headphone corrections: AutoEq (MIT). Also three.js, music-metadata, Electron and FFmpeg (GPLv3). Licences are in `licenses/`.
