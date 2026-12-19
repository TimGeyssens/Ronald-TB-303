# TB-303 Bass Line

A browser synthesizer and 16-step sequencer inspired by the Roland TB-303. The first time you open it, press **Space** to hear a recreation of the acid riff from Daft Punk’s *Da Funk* at 111 BPM. The browser synthesizes every note in real time.

[![The TB-303 interface with the Da Funk sequence, 111 BPM display, filter controls, oscilloscope and pitch keys](./tb-303-da-funk.jpg)](./tb-303-da-funk.jpg)

## Run locally

From the repository folder, start a static server with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost on port 8000](http://127.0.0.1:8000/) and press **Run / Stop**. The app uses native JavaScript modules and the Web Audio API. There are no packages to install or build steps to run.

For a hosted version, serve the repository root over HTTPS. Keep the JavaScript files alongside `index.html` so the audio processor can load its modules.

## Try a filter sweep

1. Start **DF** and slowly drag **Cutoff Freq** up and down. Raise **Resonance** to bring out the sweep.
2. Select step **3**. Toggle **Slide** to hear the difference between two separate notes and a glide into step **4**.
3. Pick a pitch on the keyboard. Click the selected step again to switch between a note and a rest.
4. Click **WAV exporteren** to save one bar as a 48 kHz, 16-bit mono WAV file.

Hold **Shift** while dragging a knob for finer adjustments. Double-click a knob to restore its starting value.

## Patterns and storage

Click the **Pattern** display to switch between **DF** and the eight editable slots **A1–B4**. DF has its own tempo, filter settings and overdrive. A1–B4 share a separate sound and tempo. Volume carries across all slots.

**Random** generates a new phrase in the current slot. **Clear** turns every step into a rest after confirmation. Use **Ongedaan maken** to undo an edit, or choose **Herstel Da Funk** in the pattern menu to restore the starting riff and its sound.

The app saves edits and the last selected slot in your browser’s local storage. They stay on the same device, browser profile and site address. A WAV export captures the sound of the pattern.

## Keyboard controls

| Key | Action |
| --- | --- |
| Space | Start or stop the loop |
| Left / Right | Select the previous or next step |
| A S D F G H J K | Play the white keys from C to the next C |
| W E T Y U | Play the black keys |
| − / + | Move the selected note down or up an octave |
| R / V / B | Toggle rest, accent or slide |
| Ctrl or Cmd + Z | Undo |
| Ctrl or Cmd + Shift + Z | Redo |

## Audio engine

[`voice.js`](./voice.js) generates a saw or pulse wave, passes it through a resonant four-stage filter and shapes the gain and pitch of each note. A slide carries the envelopes across a step boundary. Accents change both brightness and level.

[`processor.js`](./processor.js) runs the voice in an AudioWorklet. [`player.js`](./player.js) manages playback and uses the same voice for WAV export. It renders a warm-up bar before recording, so a slide from step 16 into step 1 survives the loop boundary.

The presets live in [`patterns.js`](./patterns.js). A pattern contains 16 space-separated steps. For example, `G2!~` accents G2 and slides into the next note. A dash marks a rest.

## Tests

With Node.js 20 or newer, run the test suite from the repository root.

```sh
node --test test.mjs
```

The tests cover sequencer timing, rests, accents, slides, filter controls, WAV output and migration of saved patterns.

## Credits

An independent project by [Tim Geyssens](https://github.com/TimGeyssens), inspired by the Roland TB-303. The DF preset is a programmed interpretation of Daft Punk’s *Da Funk*. The project contains no audio from the record.

The [303 pattern notes](https://germs.dev/acid/) and [Reverb Machine’s breakdown of the synth sounds on *Homework*](https://reverbmachine.com/blog/daft-punk-homework-synth-sounds/) informed the preset.
