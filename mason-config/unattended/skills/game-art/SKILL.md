---
name: game-art
description: "Make or change any visual asset for a game: models, textures, materials, sprites, icons, effects, skies. Covers choosing between code, shaders, Blender scripts and local AI generation, and checking the result by looking at it."
---

# Game art

## Choose the method first

Work down this list and stop at the first one that can meet the need. Mason prefers the first two.

1. **Code and shaders.** Procedural meshes, Shader Graph or HLSL, particles, UI Toolkit styling, gradients, noise. Best for anything that repeats, animates, reacts to the simulation or has many variations.
2. **Blender scripts.** Modeled props, hard-surface objects, modular kits, anything with clear dimensions or moving parts.
3. **Assets that already exist.** The project's own, or free downloads. Recolor, recombine or extend them until they match.
4. **Local AI generation.** Only for something organic, painterly or one-off that the first three can't reach.

Before generating anything with AI, write a row in `.run/DECISIONS.md` that says what the asset is, why code, shaders and Blender don't suit it, and how it will match the game's look. If you can't fill in the middle part convincingly, use Blender. A generated asset that clashes with the rest of the game is worse than a plain one.

A whole game should share one art direction. Read the project's art or design doc first. If it has none, write a short one (palette, shape language, level of detail, lighting) before making assets.

## Blender

Blender runs without a window, so several agents can use it at once. Write a Python script, keep it in the repo under `tools/art/`, and rebuild the asset from it. The script is the source, and the exported file is the output.

```bash
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python-exit-code 1 --python tools/art/<asset>.py -- <args>
```

- Start scripts with `bpy.ops.wm.read_factory_settings(use_empty=True)`.
- Work in meters. Apply transforms, set the origin where the game needs the pivot, and name objects and materials properly.
- For Unity, export FBX with `apply_unit_scale=True, apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y", bake_space_transform=True`. Check the scale and facing once in Unity before making a batch.
- Set random seeds, so a rebuild gives the same asset.

## People

Realistic people come from MPFB, a Blender add-on that's installed here. `.claude/skills/game-art/scripts/make-human.py` makes a rigged body and exports it for Unity. **Tested 2026-12-24.**

```bash
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python-exit-code 1 --python .claude/skills/game-art/scripts/make-human.py -- <out.fbx> muscle=0.7 age=0.6
```

- It gives you a bare body. Skin, hair, clothes and armor are separate work, and they're what people will notice. MPFB's own asset packs have skins, hair and some helmets, free and with no sign-in: `https://static.makehumancommunity.org/assets/assetpacks/index.html`. Read each pack's license. Model any other clothing in Blender around the body.
- Dress the body, then delete the skin the clothes hide.
- `HumanService` in the add-on's `services/humanservice.py` can also set a skin and fit clothes. It's the add-on's own code, so read it rather than guess.
- Make many people by varying the shape settings, faces, clothes and colors. Keep one skeleton, so they all share animations.
- Animation: free motion capture beats hand-keyed movement. MPFB can use a skeleton that matches the CMU library's. Mixamo needs a sign-in, so it's out.
- A mesh from AI generation can't be animated, so never use one for a person or creature that moves.
- Look at a face and hands up close, not only the whole figure from afar.

## Surfaces and surroundings

Poly Haven (`https://api.polyhaven.com`, no key needed, CC0) and ambientCG (CC0) have realistic textures, models and skies. Use their published APIs, never scrape their pages, and download only what you need.

## AI generation

`scripts/comfy.mjs` drives the ComfyUI on this machine and starts it if needed. Jobs from several agents queue up on one GPU.

```bash
node <this folder>/scripts/comfy.mjs image --prompt "<text>" --out <file.png> --seed 7
node <this folder>/scripts/comfy.mjs mesh --image <file.png> --out <file.glb> --faces 8000 --texture 1024 --seed 7
node <this folder>/scripts/comfy.mjs free
```

Measured on this machine: about 15 seconds for a 1024 px image, 30 seconds with Qwen, and 2 minutes for a mesh. The first use of a model takes a little longer.

Sound and music use the same script. See the `game-sound` skill.

- **Only use this script,** so every file gets a `.source.json` naming its model and license.
- Z-Image Turbo is the default for images. `--model qwen` uses Qwen-Image 2.1, which can also edit an image (`--image`). It's slower, and its license is for research only, so use it only where the project's rules allow that.
- **Mesh input:** one whole subject, three-quarter view, away from the edges, on a plain flat white background, with soft even light and no shadow.
- A generated mesh is triangle soup in one piece. It can't be rigged or animated well, and it's about 1 m across whatever it shows. Scale it in Blender. Use it for static props only.
- Commit the `.source.json` written beside each file, and list the asset in `THIRD_PARTY.md` if the project has one.
- Run `free` when you finish a batch, so Unity gets the GPU memory back.

## Look at it

An asset isn't done until you've looked at it twice:

1. **On its own.** Render four sides and read the image:

   ```bash
   "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python-exit-code 1 --python <this folder>/scripts/preview.py -- <model> <out.png>
   ```

   It also prints the triangle count, size in meters and open edges. Open edges on a solid object mean holes.
2. **In the game,** with a Unity capture at the camera distance players will see it from, beside the assets around it.
