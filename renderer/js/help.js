// What every setting does, in plain words. Shown right under the setting, so nobody has to guess.
// Each entry is the explanation, and for sliders also what the two ends stand for: [text, left end, right end].
const VOLUME = 'Louder or quieter. 0 is normal, and 10 more sounds about twice as loud.';
const TONE = { Clarity: ['Brings out detail in voices and cymbals. Too much gets harsh.', 'Softer', 'Crisper'], 'Deep bass': ['The lowest notes and rumble of everything together.', 'Lighter', 'Heavier'] };
const part = (what, low = 'Quieter', high = 'Louder') => [what, low, high];
export const HELP = {
  speaker: {
    Model: 'The kind of speaker. It changes how the speaker sounds and how it looks.', Cabinet: 'How the box is built. That decides how deep the bass goes and how tight it is.',
    Mute: 'Silences this speaker.', Solo: 'Plays only this speaker, so you can hear what it adds.', 'Hear it': 'Plays a short test sound from this speaker.',
    Volume: [VOLUME, 'Quieter', 'Louder'], Source: 'Which part of the music comes out of this speaker. “Its own share” picks what suits its place in the room.',
    'Driver size': 'How wide the cone is. A bigger one plays deeper and louder, and needs a bigger box.', 'Number of drivers': 'Each doubling plays about 6 dB louder, and reaches just as deep. They share one cabinet.', 'Plays up to': ['The highest note the subwoofer plays. Above it the other speakers take over.', 'Only the deepest', 'More punch'],
    ...Object.fromEntries(['Port tuned to', 'Radiator tuned to', 'Tunnel tuned to'].map(n => [n, ['Low reaches deeper with less punch. High is louder and boomier, and drops off faster below.', 'Deep', 'Boomy']])), 'Box tuned to': ['A big box is tuned low: smooth and even. A small box is tuned high: more punch, less depth.', 'Big box', 'Small box'], 'Band centred on': ['Where it plays loudest. High is loud and boomy, low is deeper and wider.', 'Deep', 'Boomy'],
    'Bass reaches to': ['The deepest note this speaker can play. A lower number means deeper bass.', 'Deep bass', 'No bass'], 'Treble reaches to': ['The highest note it can play. Lower it for a duller, more distant sound.', 'Dull', 'Bright'],
    'Distance from you': ['Further away sounds quieter, and you hear more of the room.', 'Close', 'Far'], Direction: ['Where it stands around you. 0 is straight ahead, 90 is your right, −90 is your left and 180 is behind you.', 'Left', 'Right'], Height: ['How high it is above the floor. Your ears are at about 1.2 m, or 4 feet.', 'Floor', 'Ceiling'],
    'Always point at me': 'Keeps the speaker turning towards you wherever you move it. Off, it keeps the direction you gave it.', 'Point at me now': 'Turns it to face you once. After that it keeps that direction.', Turn: ['Which way it faces, left or right.', 'Left', 'Right'], Tilt: ['Points it at the floor or at the ceiling.', 'Down', 'Up'],
    Spread: ['How widely it sprays its sound. Narrow sounds direct, wide fills the room and adds echo.', 'Narrow beam', 'All around'],
    Path: 'Makes the speaker move by itself while the music plays, and you hear it move.', Speed: ['How many times a minute it goes round, or there and back.', 'Slow', 'Fast'], 'Distance covered': ['How far it travels from its place.', 'A little', 'A lot'],
    'Extra delay': ['Makes this speaker play slightly late. Use it to line up a near speaker with a far one. Above about 30 it turns into an echo.', 'On time', 'Late'], 'Flip polarity': 'Makes the cone move in when it should move out. Try it if the bass gets weaker when two speakers play together. Otherwise leave it off.',
    Duplicate: 'Makes a copy next to this one.', 'Reset tuning': 'Puts tone, volume, delay, aim and movement back to how this model starts.', Remove: 'Takes this speaker out of the room. Ctrl+Z brings it back.',
  },
  mixer: { 'Amp volume': ['How far the amplifier is turned up. Speakers sound different at every level: turned down, deep notes fade first, as they do for your ears. Turned up, small speakers strain, warm up and distort long before big ones do.', 'Whisper', 'Too much'], 'Test each in turn': 'Plays a short sound from every speaker, one after another. Press again to stop.', 'Even out': 'Sets volumes and delays so that every speaker reaches your seat at the same time and equally loud.', 'Share the parts out again': 'Gives each part of the song to the speaker nearest its natural spot.' },
  room: {
    Width: 'Wall to wall, left to right.', Length: 'Wall to wall, front to back. Bigger rooms echo for longer.', 'Ceiling height': 'Floor to ceiling. A low ceiling adds a quick reflection from above.',
    'Echo strength': ['How much of the room you hear. 100% is a real room, but songs and games already carry echo of their own, so a little less often sounds more natural.', 'No room', 'Extra room'], 'Bass build-up': ['Real rooms make some deep notes boom and others vanish, depending on their size and your seat. 100% is lifelike.', 'Even bass', 'Lifelike'],
    'Put speakers where games expect them': 'Moves each channel’s speaker to the exact angle games are mixed for, all equally far from you.',
    'Space around you': ['Moves the sound out of your head and into the air around you. 0% is completely dry.', 'Dry', 'Open'], 'Keep the original tone': 'Rooms add bass and soften the treble. This takes most of that out and leaves the echo. Off is the full room.',
    'Turn your head': ['Which way you are facing. The sound turns around you, as in a real room.', 'Left', 'Right'], 'Ear height': ['How high your ears are above the floor.', 'Low', 'High'], 'Speakers follow when I change seats': 'On: the speakers keep their places around you. Off: they stay where they stand, and only you move.', 'Centre my seat': 'Puts you back in the middle of the room, facing the front.',
    'Start this room over': 'Puts back the size, walls and furniture this room had at first. Your speakers stay. Ctrl+Z undoes it.',
    'Remove all': 'Takes out every piece of furniture. Ctrl+Z brings it back.',
  },
  thing: {
    'Made of': 'Soft materials soak up echo, hard ones bounce it back.', Turned: ['Which way the piece faces.', 'Right', 'Left'], Colour: 'Only changes the look, not the sound.', Duplicate: 'Makes a copy next to this one.', Remove: 'Takes this piece out of the room. Ctrl+Z brings it back.',
    'Sit here': 'Moves you to this seat, facing the way it faces.', 'Sit left': 'Moves you to the left end.', 'Sit right': 'Moves you to the right end.',
  },
  song: {
    'Rebuild treble': ['Fills in the high notes that MP3s and streams throw away. Leave it at 0 for songs in full quality.', 'As recorded', 'Sparkling'], ...TONE,
    'Download the best models': 'Gets the three larger models once. They are kept on this PC, and work without the internet after that.',
    'Separate the instruments with AI': 'Splits the song into clean parts, so each speaker can play its own instrument. This can take a few minutes the first time you open a song, and the music keeps playing meanwhile.',
    Vocals: part('Singing and speech.'), 'Bass line': part('The bass guitar or bass synth.'), Instruments: part('Guitars, piano, strings and everything else that carries the tune.'), Drums: part('Kick, snare and cymbals.'), Ambience: part('The echo and air already in the recording. More of it sounds wider and further away.'),
    'Level the song at your seat': 'Matches a full surround setup to the volume of the untouched song. Small, few or distant speakers still sound weaker.', Reset: 'Puts everything in this tab back to normal.',
  },
  live: {
    ...TONE, 'Speech and centre': part('Voices, and whatever is in the middle.'), 'Deep bass in the centre': part('Bass that comes from straight ahead, such as explosions and bass lines.'), 'Bangs and hits': part('Short, sharp sounds, such as drums, shots and doors.'), 'Left and right sounds': part('Whatever is clearly on one side.'), Surroundings: part('Wind, crowds and echo. More of it wraps around you.'), Reset: 'Puts everything in this tab back to normal.',
  },
  game: {
    ...TONE, 'Voices and centre': part('Speech, and sounds right in front of you.'), Front: part('The left and right front channels: music, and what you are looking at.'), Sides: part('Sounds beside you. Raise it to hear steps next to you sooner.'), Rear: part('Sounds behind you. Raise it to hear who sneaks up on you.'), Rumble: part('The subwoofer channel: explosions and engines.'),
    'Spread out stereo sound too': 'Gives music, video and older games with only two channels a place all around you. Off leaves them in front.', Reset: 'Puts everything in this tab back to normal.', 'Test all around': 'Plays a sound from each of the eight places in turn.',
  },
  phones: {
    'Play through': 'Which headphones, speakers or receiver the sound comes out of.', Camera: 'Which camera watches your head.', 'Turn strength': ['How far the sound turns when you turn. 100% is lifelike. Higher lets you hear further round while your eyes stay on the screen.', 'Less', 'More'], 'Sound turns the wrong way': 'Turn this on if sounds move with your head instead of staying put. Some cameras mirror their picture.', Recentre: 'Look straight ahead and press this whenever the front feels off.',
    Bass: ['Makes up for headphones with too little or too much bass.', 'Lighter', 'Heavier'], Treble: ['Makes up for headphones that sound dull or sharp.', 'Darker', 'Brighter'],
    'Position strength': ['How clearly you hear where each speaker stands. 100% is lifelike. Higher makes places more obvious, lower sounds more natural.', 'Natural', 'Obvious'], 'Head size': ['A wider head hears more difference between left and right. Raise it if sounds at the side seem too close to the front.', 'Narrow', 'Wide'],
    'Swap the side and rear speakers': 'Turn this on if the side buttons above come from behind you.',
  },
};
// The buttons and switches around the room explain themselves when you point at them.
export const TIPS = {
  '#source [data-v=song]': 'Play your own music files.', '#source [data-v=live]': 'Turn whatever your PC is playing into 3D sound: YouTube, Spotify, films.', '#source [data-v=game]': 'Catch real 7.1 surround from games and place every channel around you.',
  '#output [data-v=phones]': 'Simulate the whole room on headphones.', '#output [data-v=receiver]': 'Send each speaker to a real speaker on your 5.1 or 7.1 receiver.', '#libBtn': 'Show or hide your list of songs.', '#layout': 'Ready-made speaker setups, and the ones you saved.', '#saveSetup': 'Keep this room and its speakers under a name, or as a file to share. (Ctrl+S)', '#openSetup': 'Open a room that was saved as a file.', '#export': 'Save this song in 3D as a file that plays anywhere, on any headphones.',
  '#undo': 'Undo your last change. (Ctrl+Z)', '#redo': 'Bring back what you undid. (Ctrl+Y)',
  '#addSpk': 'Put another speaker in the room.', '#addItem': 'Add a couch, table, door, window and more. Each one changes the sound.', '#mirrorChip': 'When you move a left speaker, the matching right one moves too.', '#namesChip': 'Show the name of each speaker and piece of furniture.', '#roomChip': 'On: speakers in the room you designed, with its echo. Off: no room, only full 3D sound around you, as if you were in the game.', '#echoChip': 'Draw how sound bounces off the walls on its way to you.', '#headChip': 'Your camera follows your head, so the room stays still when you turn.', '#recentre': 'Look straight ahead, then press. (Ctrl+Alt+Home, also in games)',
  '#views [data-v=corner]': 'See the whole room from a corner.', '#views [data-v=top]': 'Look straight down, best for placing things.', '#views [data-v=front]': 'Look from the front wall.', '#views [data-v=seat]': 'See the room from where you sit.',
  '#views [data-v=walk]': 'Walk through the room yourself. Sit in any chair, pick things up and move them, and hear it all change around you.', '#ampChip': 'How far the amplifier is turned up, and how loud that would be at your seat. Double-click for normal. Your headphones never get dangerously loud from this.',
  '#gfxChip': 'How detailed the room looks. It never changes the sound. Automatic lowers the detail by itself if your PC can’t keep up. Light suits older PCs and gaming.',
  '#prev': 'Previous song', '#next': 'Next song', '#loop': 'Repeat this song', '#ab [data-c="1"]': 'Hear the untouched song, to compare. (C)', '#ab [data-c=""]': 'Hear it in your room. (C)', '#volume': 'Volume of everything', '#meter': 'How loud it is right now. Red means too loud: turn the volume down.',
  '[data-k=speaker]': 'Tune the speaker you clicked.', '[data-k=mixer]': 'All speakers together: volume, mute and test.', '[data-k=room]': 'Size, walls, furniture and your seat.', '[data-k=song]': 'Balance and repair the sound before it reaches the speakers.', '[data-k=phones]': 'What you listen on, head tracking and fitting it to your ears.',
};
// How a wall material treats sound, in a word or two, from how much of it is soaked up.
export const soaks = a => { const v = (a[0] + a[1] * 2 + a[2]) / 4; return v > .95 ? 'no echo at all' : v > .6 ? 'very little echo' : v > .3 ? 'some echo' : v > .09 ? 'lively echo' : 'strong echo'; };
