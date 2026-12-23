#!/usr/bin/env node
// Generate images and meshes with the local ComfyUI. Run with no arguments for help.
// Only models whose licenses allow use in a game we sell are wired up here.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOME = process.env.COMFY_HOME ?? "D:/ComfyUI/ComfyUI_windows_portable";
const URL_BASE = "http://127.0.0.1:8188";
const HERE = dirname(fileURLToPath(import.meta.url));
const PYTHON = join(HOME, "python_embeded/python.exe");
const LICENSES = {
  "Z-Image Turbo": "Apache-2.0, https://huggingface.co/Comfy-Org/Z-Image-Turbo",
  "TRELLIS.2": "MIT, https://huggingface.co/Comfy-Org/TRELLIS.2 (image encoder: DINOv3 License)",
};

const HELP = `Usage: node comfy.mjs <command>

  start                         start ComfyUI if it isn't running
  image --prompt <text> --out <file.png> [--width 1024] [--height 1024] [--seed n]
  mesh  --image <file.png> --out <file.glb> [--faces 12000] [--texture 1024] [--seed n]
  free                          unload models and give the GPU memory back
  stop                          stop the ComfyUI this tool started

mesh needs one subject on a plain background that doesn't touch the image edge.
image and mesh also write <out>.source.json with the prompt, seed, model and license.
Set COMFY_HOME if ComfyUI isn't at ${HOME}.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (message) => { console.error(message); process.exit(1); };

async function api(path, options) {
  const response = await fetch(URL_BASE + path, options);
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${(await response.text()).slice(0, 1500)}`);
  return response;
}
const post = (path, body) =>
  api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const isUp = () => fetch(`${URL_BASE}/system_stats`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);

const PID_FILE = join(tmpdir(), "agentstack-comfy.pid");

async function start() {
  if (await isUp()) return;
  if (!existsSync(PYTHON)) fail(`ComfyUI not found at ${HOME}. Set COMFY_HOME.`);
  const log = join(tmpdir(), "agentstack-comfy.log");
  const out = openSync(log, "w");
  const child = spawn(PYTHON, ["-s", "ComfyUI/main.py", "--windows-standalone-build", "--offline", "--disable-auto-launch"], {
    cwd: HOME, detached: true, windowsHide: true, stdio: ["ignore", out, out],
  });
  child.unref();
  writeFileSync(PID_FILE, String(child.pid));
  // It loads from a hard drive, so a cold start can take a few minutes.
  for (let waited = 0; waited < 300; waited += 2) {
    if (await isUp()) return;
    await sleep(2000);
  }
  fail(`ComfyUI didn't start within 5 minutes. Log: ${log}`);
}

async function stop() {
  if (!existsSync(PID_FILE)) fail("This tool didn't start a ComfyUI, so it won't stop one.");
  const pid = readFileSync(PID_FILE, "utf8").trim();
  const owner = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8" }).stdout;
  if (owner.includes("python")) spawnSync("taskkill", ["/PID", pid, "/T", "/F"]);
  rmSync(PID_FILE);
  console.log("stopped");
}

async function run(graph) {
  await start();
  const { prompt_id: id } = await (await post("/prompt", { prompt: graph })).json();
  const began = Date.now();
  while (Date.now() - began < 30 * 60_000) {
    const entry = (await (await api(`/history/${id}`)).json())[id];
    if (entry?.status?.status_str === "error") {
      const error = entry.status.messages.find(([name]) => name === "execution_error")?.[1];
      fail(`ComfyUI failed in ${error?.node_type}: ${error?.exception_message ?? "unknown error"}`);
    }
    if (entry?.status?.completed) {
      const files = Object.values(entry.outputs).flatMap((o) => Object.values(o).flat()).filter((f) => f?.filename);
      return { files, seconds: Math.round((Date.now() - began) / 1000) };
    }
    await sleep(1000);
  }
  fail("Gave up after 30 minutes. The job may still be in ComfyUI's queue.");
}

async function save(files, extension, out, source) {
  const file = files.find((f) => f.filename.toLowerCase().endsWith(extension));
  if (!file) fail(`ComfyUI returned no ${extension} file`);
  const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? "", type: file.type ?? "output" });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(await (await api(`/view?${query}`)).arrayBuffer()));
  writeFileSync(`${out}.source.json`, JSON.stringify({ ...source, license: LICENSES[source.model], made: new Date().toISOString() }, null, 2) + "\n");
}

async function upload(path) {
  const form = new FormData();
  form.append("image", new Blob([readFileSync(path)]), basename(path));
  form.append("overwrite", "true");
  return (await (await api("/upload/image", { method: "POST", body: form })).json()).name;
}

const node = (class_type, inputs) => ({ class_type, inputs });
const sampler = (model, positive, negative, latent, seed, steps, cfg, sampler_name, scheduler) =>
  node("KSampler", { model, positive, negative, latent_image: latent, seed, steps, cfg, sampler_name, scheduler, denoise: 1 });

const imageGraph = ({ prompt, width, height, seed }) => ({
  unet: node("UNETLoader", { unet_name: "z_image_turbo_int8_convrot.safetensors", weight_dtype: "default" }),
  clip: node("CLIPLoader", { clip_name: "qwen_3_4b_fp8_mixed.safetensors", type: "lumina2", device: "default" }),
  vae: node("VAELoader", { vae_name: "ae.safetensors" }),
  shift: node("ModelSamplingAuraFlow", { model: ["unet", 0], shift: 3 }),
  positive: node("CLIPTextEncode", { clip: ["clip", 0], text: prompt }),
  negative: node("ConditioningZeroOut", { conditioning: ["positive", 0] }),
  empty: node("EmptySD3LatentImage", { width, height, batch_size: 1 }),
  sample: sampler(["shift", 0], ["positive", 0], ["negative", 0], ["empty", 0], seed, 8, 1, "res_multistep", "simple"),
  decode: node("VAEDecode", { samples: ["sample", 0], vae: ["vae", 0] }),
  save: node("SaveImage", { images: ["decode", 0], filename_prefix: "agentstack/image" }),
});

// Follows ComfyUI's bundled 3d_pixal3d_trellis2_image_to_model template, with a
// smaller upsample target for a 10 GB GPU and a triangle budget fit for a game.
const meshGraph = ({ image, mask, faces, texture, seed }) => ({
  unet: node("UNETLoader", { unet_name: "trellis_2_int8_convrot.safetensors", weight_dtype: "default" }),
  dino: node("CLIPVisionLoader", { clip_name: "dino_v3_vit_l.safetensors" }),
  shapeVae: node("VAELoader", { vae_name: "trellis_2_shape_vae_bf16.safetensors" }),
  textureVae: node("VAELoader", { vae_name: "trellis_2_texture_vae_bf16.safetensors" }),
  image: node("LoadImage", { image }),
  mask: node("LoadImageMask", { image: mask, channel: "red" }),
  crop: node("ImageCropToMask", { images: ["image", 0], masks: ["mask", 0], width: 1024, height: 1024, pad_factor: 1.1, grow_mask: 0, background: "#000000" }),
  cond: node("Trellis2Conditioning", { clip_vision_model: ["dino", 0], image: ["crop", 0] }),

  structureCfg: node("CFGOverride", { model: ["unet", 0], cfg: 1, start_percent: 0.667, end_percent: 1 }),
  structureRescale: node("RescaleCFG", { model: ["structureCfg", 0], multiplier: 0.7 }),
  structureModel: node("ModelSamplingSD3", { model: ["structureRescale", 0], shift: 5 }),
  structureEmpty: node("EmptyTrellis2LatentStructure", { batch_size: 1 }),
  structure: sampler(["structureModel", 0], ["cond", 0], ["cond", 1], ["structureEmpty", 0], seed, 12, 7.5, "euler", "normal"),
  voxel: node("VaeDecodeStructureTrellis2", { samples: ["structure", 0], vae: ["shapeVae", 0], resolution: "32" }),

  shapeCfg: node("CFGOverride", { model: ["unet", 0], cfg: 1, start_percent: 0.769, end_percent: 1 }),
  shapeModel: node("RescaleCFG", { model: ["shapeCfg", 0], multiplier: 0.5 }),
  shapeStage: node("Trellis2ShapeStage", { positive: ["cond", 0], negative: ["cond", 1], voxel: ["voxel", 0] }),
  shapeLow: sampler(["shapeModel", 0], ["shapeStage", 0], ["shapeStage", 1], ["shapeStage", 2], seed, 20, 7.5, "euler", "normal"),
  upsample: node("Trellis2UpsampleStage", { positive: ["shapeStage", 0], negative: ["shapeStage", 1], shape_latent: ["shapeLow", 0], vae: ["shapeVae", 0], target_resolution: 1024 }),
  shapeHigh: sampler(["shapeModel", 0], ["upsample", 0], ["upsample", 1], ["upsample", 2], seed, 12, 7.5, "euler", "simple"),
  shape: node("VaeDecodeShapeTrellis", { samples: ["shapeHigh", 0], vae: ["shapeVae", 0] }),

  textureStage: node("Trellis2TextureStage", { positive: ["upsample", 0], negative: ["upsample", 1], shape_latent: ["shapeHigh", 0] }),
  textureSample: sampler(["unet", 0], ["textureStage", 0], ["textureStage", 1], ["textureStage", 2], seed, 12, 1, "euler", "normal"),
  colors: node("VaeDecodeTextureTrellis", { samples: ["textureSample", 0], vae: ["textureVae", 0], shape_subdivides: ["shape", 1] }),

  high: node("RemeshMesh", { mesh: ["shape", 0], resolution: 512, sign_mode: "solid", "sign_mode.fill": 20, "sign_mode.qef": false, band: 1, project_back: 0, fix_poles: false, smooth_iters: 10, drop_small_components: 0.01, precluster_max_verts: 20000000 }),
  low: node("DecimateMesh", { mesh: ["high", 0], target_face_count: faces, placement_mode: "midpoint" }),
  smooth: node("MeshSmoothNormals", { mesh: ["low", 0], crease_angle: 180 }),
  unwrap: node("UnwrapMesh", { mesh: ["smooth", 0], segmenter: "pec", resolution: texture, padding: 2, weld_distance: 0.0002 }),
  bake: node("BakeTextureFromVoxel", { mesh: ["unwrap", 0], voxel_colors: ["colors", 0], reference_mesh: ["shape", 0], texture_size: texture }),
  normals: node("BakeNormalMapFromMesh", { low_poly: ["unwrap", 0], high_poly: ["high", 0], resolution: texture, cage_distance: 0.05, ignore_backfaces: true }),
  textured: node("ApplyTextureToMesh", { mesh: ["unwrap", 0], base_color: ["bake", 0], metallic: ["bake", 1], roughness: ["bake", 2], normal_map: ["normals", 0] }),
  save: node("SaveGLB", { mesh: ["textured", 0], filename_prefix: "agentstack/mesh" }),
});

const [command, ...rest] = process.argv.slice(2);
const { values: o } = parseArgs({
  args: rest,
  options: Object.fromEntries(["prompt", "out", "width", "height", "seed", "image", "faces", "texture"].map((k) => [k, { type: "string" }])),
});
const number = (name, fallback) => {
  const value = o[name] === undefined ? fallback : Number(o[name]);
  return Number.isInteger(value) && value >= 0 ? value : fail(`--${name} must be a whole number`);
};
const seed = number("seed", Math.floor(Math.random() * 2 ** 31));

if (command === "start") {
  await start();
  console.log(`ready at ${URL_BASE}`);
} else if (command === "stop") {
  await stop();
} else if (command === "free") {
  await post("/free", { unload_models: true, free_memory: true });
  console.log("models unloaded");
} else if (command === "image") {
  if (!o.prompt || !o.out?.endsWith(".png")) fail(HELP);
  const settings = { prompt: o.prompt, width: number("width", 1024), height: number("height", 1024), seed };
  const { files, seconds } = await run(imageGraph(settings));
  await save(files, ".png", resolve(o.out), { model: "Z-Image Turbo", ...settings });
  console.log(`saved ${o.out} (seed ${seed}, ${seconds}s)`);
} else if (command === "mesh") {
  if (!o.image || !o.out?.endsWith(".glb")) fail(HELP);
  const work = join(tmpdir(), `agentstack-${process.pid}`);
  mkdirSync(work, { recursive: true });
  const tag = `${process.pid}-${Date.now()}`;
  const [rgb, mask] = [join(work, `${tag}-rgb.png`), join(work, `${tag}-mask.png`)];
  const cut = spawnSync(PYTHON, ["-s", join(HERE, "cutout.py"), resolve(o.image), rgb, mask], { encoding: "utf8" });
  if (cut.status !== 0) fail(`${cut.stdout ?? ""}${cut.stderr || cut.error}`);
  console.log(cut.stdout.trim());
  await start();
  const settings = { faces: number("faces", 12000), texture: number("texture", 1024), seed };
  const { files, seconds } = await run(meshGraph({ image: await upload(rgb), mask: await upload(mask), ...settings }));
  rmSync(work, { recursive: true });
  await save(files, ".glb", resolve(o.out), { model: "TRELLIS.2", image: basename(o.image), ...settings });
  console.log(`saved ${o.out} (seed ${seed}, ${seconds}s)`);
} else {
  console.log(HELP);
  process.exit(command ? 1 : 0);
}
