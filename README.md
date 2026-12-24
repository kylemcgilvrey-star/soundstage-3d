# Soundstage 3D

A Windows app that plays your music through a speaker room you build yourself, heard on headphones.

**Install:** open the newest successful run under [Actions](../../actions/workflows/windows.yml), scroll to Artifacts, download `Soundstage-3D-Setup-1.14.0.exe` and run it. Builds are kept for 90 days. The app is unsigned, so Windows may warn about an unknown publisher: choose "More info", then "Run anyway".

## Build it

1. `npm install` (set `ONNXRUNTIME_NODE_INSTALL=skip` first)
2. `bash tools/get-parts.sh` downloads FFmpeg, Node and the separation model, and checks them.
3. `npm run dist`

Every push to `main` also builds the installer on Windows, installs it and opens it as a test.

`npm start` runs it without packaging. `npm test` checks the song splitter.

## How a song is prepared

It opens at once with a quick split, then AI models separate vocals, bass, drums and the rest in the background and take over without a gap. They run on the graphics card if that is faster, otherwise on the processor. Results are kept in the app's data folder, up to 6 GB. If the graphics card fails while it works, that model is tried once more in a fresh program and then runs on the processor. What went wrong is written to `separator.log` in the same folder.

- **Standard** is one model (HTDemucs), which comes with the app.
- **Best** finds the voices with a larger model (Mel-Band RoFormer), then the drums and bass with two specialists (HTDemucs FT) in what is left. The app downloads these three once, when asked (0.8 GB, exact versions and checksums in `main.cjs`).

The voice's own echo and width goes to the ambience layer, so no singing is left in the instruments. "Live PC sound" has a mode that does the same as the sound arrives (`live-studio.js`): it measures how fast the PC is, picks the models and the delay to match, and falls back to the quick split for any moment that comes late. The models run in `separator/`, a small Node program of its own, because their runtime crashes inside Electron.

## The speakers

`speakers.js` holds every model and cabinet: where its bass ends and how steeply, how wide each range spreads, and what is particular to its sound. `test/speakers.test.mjs` checks them against published figures:

- Studio monitors: Genelec 8030C (47 Hz at -6 dB by its maker, 56 and 51 Hz at -3 and -6 dB on spinorama.org), Neumann KH 80 (57 Hz at -3 dB, 48 Hz at -10 dB, Erin's Audio Corner), Genelec 8050B (32 Hz at -6 dB).
- Classic nearfield: the Yamaha NS10M paper by Newell, Holland and Newell (sealed, 12 dB per octave, raised middle).
- Bookshelf and tower: Monoprice Encore B6 and Revel F226Be (Erin's Audio Corner), KEF Reference 5 (Stereophile).
- Satellite: Gallo Micro SE. Centre bar: Definitive Technology Mythos Ten and Klipsch RP-500C II. Ceiling: JBL Control 426C/T. Stage horn: JBL SRX815. Subwoofer: SVS PB-1000 and SB-1000 Pro. Old radio: measurements at qsl.net/sm5dff.
- Cabinets: ported falls at 24 dB per octave, sealed at 12 (Audioholics), a passive radiator slightly steeper than a port with a dip at its own note, a transmission line less steeply (Wikipedia), an open back at 6 and then 18 with a figure-of-eight spread (Linkwitz Lab).

Where no figure was published, such as how much deeper one cabinet reaches than another in the same size, the value is an estimate.

## The room designer

Set the exact size in feet or metres, choose what each surface is made of, and add furniture. Furniture (`furniture.js`) blocks and dulls sound that has to pass through it, reflects some of it, soaks up echo, and changes how the room rings; seats set where your ears are. `brir.js` works out the sound from this. Rooms are rectangular. Everything is saved with the setup.

`amp.js` works out how loud the setup would be at the seat, in dB, and how close each speaker is to its limit. `amp-core.js` runs on every speaker and adds what pushing it does: the coil heats up and loses up to 5 dB (Sound on Sound measured 3 to 5 dB for small speakers), deep notes at the end of the cone's travel disturb everything else, and the amplifier runs out. Real changes in level are kept within a safe range, and the rest is hinted at with the ear's own loudness curves (after ISO 226). `test/amp.test.mjs` prints the distortion.

The two concerts (`CONCERTS` in `setups.js`) bring their own speakers. A line array counts as one tall source: close by it fades 3 dB per doubling of the distance instead of 6 (`carry` in `speakers.js`). In rooms above 5,200 cubic metres the first echoes get 3.5 times as much time (`stretch` in `brir.js`), and sound from more than 12 m away passes through a plain delay first (`leadOf`). `walk.js` is the walking view: while you walk, the exact paths are redone at once and the rays every half metre.

Walls send sound back depending on the angle it arrives at, and scatter part of it. The amount of lasting echo follows the standard formula for the room's size, its surfaces and how narrowly each speaker aims; `test/furniture.test.mjs` checks this. Everything after the first exact echoes comes from `rays.js`: 256 rays per speaker leave it as strongly as it really plays in each direction, bounce and scatter off walls and furniture in three bands, and report how much reaches the seat, when and from where (`test/rays.test.mjs` compares this with room acoustics). Close by, speakers get 7.5 dB quieter for every doubling of the distance (6 is real life; `LAW` in `brir.js`), and from 2 m on 6 dB, and `nearness` in `engine.js` keeps the automatic loudness from undoing that. New furnished rooms start at 80% echo.

Speakers keep the direction you give them (`face` in `brir.js` turns one towards you once), and one that faces away is duller and quieter, with or without a room. "Always point at me" makes one follow you.

## Head tracking

`head-worker.js` finds the face in the camera picture with MediaPipe's face landmarker, on this PC only, and `head.js` turns that into how far the head is turned from its resting position. While it is on, `engine.js` splits each speaker into its straight sound, redone for every camera picture, and its echoes, which follow a little later. The window is blocked from going online, which also stops MediaPipe from reporting usage. `test/app-head.mjs` plays a drawn head turning by known angles as the camera. Headphones only. The camera is opened by its exact id: a mere preference let the browser hand over another one, such as a phone camera app's empty picture. `test/app-camera.mjs` checks that, and that a speaker moves from ear to ear as the head turns in live mode.

## Without the room, and keeping the tone true

With "Room simulation" on, the room is left exactly as it comes out, unless "Keep the original tone" is on. Off (`bare` in `engine.js`) there is no echo, no furniture and no speaker character. Every speaker still plays from where it stands, and "Put speakers where games expect them" (`gameSpots`) moves them to the exact angles games mix for. "Space around you" adds seven faint reflections within 25 ms, which put the sound outside your head. `tone.js` compares the processed sound with the original in half-octave steps and takes out the broad difference (all of it without a room, 65% with the option on). `test/app-tone.mjs` prints the deviation and `test/app-raw.mjs` checks the rest.

## The picture and the explanations

`scene.js` draws the room, `textures.js` makes its materials in code, and `picture.js` adds soft shading and film-like colour. Graphics on Automatic drops to Light by itself on a slow PC. `help.js` holds what every setting does; `test/app-explain.mjs` fails if a setting has no explanation.

## Live PC sound and receivers

"Live PC sound" picks up whatever other programs play (Windows' process loopback, leaving this app's own sound out), splits it as it arrives in `live.js`, and plays it through the room. "7.1 receiver" sends the room to 8 or 6 real channels in Windows order: front left, front right, centre, subwoofer, rear left, rear right, side left, side right. The capture itself is stereo. `test/windows-live.mjs` checks all of this on a virtual 7.1 device.

## 7.1 from games, and hearing only the processed sound

`surround/surround.cpp` is a small Windows helper. While "7.1 games" or "Live PC sound" is on, the Windows default output is VB-CABLE, a silent virtual device (set to 7.1 for games, stereo for live), the helper records it, and the app plays the result on the real headphones. The Games tab also names a game that started too early and so still plays elsewhere (`players` in the helper). BeamNG.drive needs this: it has no 7.1 setting and picks its output once, at launch. The earlier output and format are put back on stop, on exit, or at the next start after a crash. `renderer/js/game.js` evens out the two sound clocks and spreads stereo sources. `test/fake-surround.mjs` stands in for the helper on Linux; `test/windows-game.mjs` checks the real thing.

VB-CABLE is made by VB-Audio (vb-cable.com) and is donationware. It is included unchanged and only installed when asked for.

## Credits

Song separation: HTDemucs by Meta (MIT), converted by StemSplitio, and Mel-Band RoFormer vocals by Kimberley Jensen (MIT), converted by audiojs, run with ONNX Runtime (MIT) and DirectML. Ear measurements: TH Köln (Neumann KU 100, CC BY-SA 3.0), MIT Media Lab (KEMAR), IRCAM (LISTEN). They were equalised and resampled for this app. Headphone corrections: AutoEq (MIT). Face finder: MediaPipe by Google (Apache 2.0). Also three.js, music-metadata, Electron and FFmpeg (GPLv3). Licences are in `licenses/`.

## Subwoofers

`sub.js` works out a subwoofer from its driver (8 to 21 inch, one to four of them), its cabinet and its tuning with the Thiele-Small equations, and turns the result into two exact filter stages, so a badly tuned port booms and a small sealed box thumps like the real thing. The app's own bass levelling is measured with a standard subwoofer, so it never undoes your design. Driver data are typical values for each size, not one product. `test/speakers.test.mjs` and `test/app-sub.mjs` check it.
