---
name: game-sound
description: "Find, make or change any audio for a game: sound effects, ambience, music, interface sounds. Covers choosing between free downloads, code and local AI generation, and checking the result without hearing it."
---

# Game sound

You can't hear, so measure and look at every sound, and list the ones Mason should listen to.

## Plan first

Write one sound direction before collecting anything: the materials and space sounds should suggest, how dense and loud the mix is, and what the music does. Then list every action, state, menu and place that needs a sound. A set that fits together beats a set of good single sounds.

## Choose the source

1. **Free downloads.** The default for effects, ambience and music. Prefer several sounds from one pack or author, since they already match.
2. **Code.** Sounds that follow the simulation, such as pitch or volume driven by speed or damage. Unity's audio filters and mixer also turn one source into many.
3. **Local AI generation.** For what downloads don't cover, or for more variations of a sound that works.

Layer and edit freely. `ffmpeg` is installed for trimming, fading, filtering, pitching and mixing.

### Free downloads

- Good places to start: Kenney, OpenGameArt, Freesound, Pixabay, and the Sonniss GDC packs. Read the license on the asset's own page.
- Skip anything behind a sign-in or a payment.
- Judge by the page's description, tags and rating before downloading, then by the checks below.

### AI generation

`comfy.mjs` in the `game-art` skill's `scripts` folder drives ComfyUI:

```bash
node <game-art folder>/scripts/comfy.mjs sound --prompt "<text>" --out <file.wav> --seconds 2 --seed 7
node <game-art folder>/scripts/comfy.mjs music --prompt "<text>" --out <file.ogg> --seconds 120 --seed 7
node <game-art folder>/scripts/comfy.mjs free
```

- Name the source, the material, the action and the space: "a wet, soft pop underwater, close, short, no music".
- For music, name the genre, instruments, mood and tempo.
- Make several seeds, compare them with the checks below, and keep the best.
- The shortest length is 1 second. Trim shorter sounds.

## Check it

```bash
node <this folder>/scripts/sound-check.mjs <file> <picture.png>
```

Read the numbers, then look at the picture.

| Check | Want |
| --- | --- |
| Length and silence | An effect starts within about 0.02 s of the file's start. No long silent tail. |
| Peak | Below -1 dB, with no clipped samples. |
| Loudness | Sounds of the same kind sit close together. Set the final balance in the mixer. |
| Shape | A hit has a sharp start and a tail. Ambience is even. A flat block, a hum line or a sudden cut is a bad take. |
| Loop | Nearly no jump at the seam, and the same level at both ends. If not, crossfade the end into the start. |

Then check it in the game: the right event plays it, at the right moment and volume, and ten at once don't clip or turn to noise. Give sounds that repeat often three or more variations, with small random pitch changes.

List in the report which sounds matter most for Mason to listen to, and what you couldn't judge.
