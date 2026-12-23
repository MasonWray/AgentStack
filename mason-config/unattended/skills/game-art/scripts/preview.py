"""Render a contact sheet of a model from four sides, so an agent can look at it.

Usage:
  blender --background --factory-startup --python-exit-code 1 --python preview.py -- <model> <out.png>

<model> is a .blend, .glb, .gltf, .fbx or .obj file. Prints the triangle count,
size in meters, material count and whether the mesh is closed.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

model, out = sys.argv[sys.argv.index("--") + 1:][:2]
model, out = os.path.abspath(model), os.path.abspath(out)
kind = os.path.splitext(model)[1].lower()

if kind == ".blend":
    bpy.ops.wm.open_mainfile(filepath=model)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if kind in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=model)
    elif kind == ".fbx":
        bpy.ops.import_scene.fbx(filepath=model)
    elif kind == ".obj":
        bpy.ops.wm.obj_import(filepath=model)
    else:
        sys.exit(f"unsupported model type: {kind}")

scene = bpy.context.scene
for stray in [o for o in scene.objects if o.type in {"CAMERA", "LIGHT"}]:
    bpy.data.objects.remove(stray)
meshes = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
if not meshes:
    sys.exit("no visible meshes")
bpy.context.view_layer.update()

depsgraph = bpy.context.evaluated_depsgraph_get()
low, high = Vector((math.inf,) * 3), Vector((-math.inf,) * 3)
triangles, open_edges = 0, 0
for o in meshes:
    evaluated = o.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    triangles += len(mesh.loop_triangles)
    # Match corners by position, because exporters split vertices at texture seams.
    place = [tuple(round(c, 5) for c in v.co) for v in mesh.vertices]
    uses = {}
    for polygon in mesh.polygons:
        for a, b in polygon.edge_keys:
            key = tuple(sorted((place[a], place[b])))
            uses[key] = uses.get(key, 0) + 1
    open_edges += sum(1 for n in uses.values() if n == 1)
    for v in mesh.vertices:
        p = evaluated.matrix_world @ v.co
        low = Vector(map(min, low, p))
        high = Vector(map(max, high, p))
    evaluated.to_mesh_clear()

size, center = high - low, (low + high) / 2
radius = max(size.length / 2, 1e-4)
materials = {s.material.name for o in meshes for s in o.material_slots if s.material}
print(f"PREVIEW triangles={triangles} size_m=({size.x:.3f}, {size.y:.3f}, {size.z:.3f}) "
      f"objects={len(meshes)} materials={len(materials)} open_edges={open_edges}")

world = scene.world or bpy.data.worlds.new("Preview")
scene.world = world
world.use_nodes = True
background = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
if background:
    background.inputs["Color"].default_value = (0.32, 0.34, 0.38, 1)
    background.inputs["Strength"].default_value = 0.8


def aim(obj, direction):
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


camera = bpy.data.objects.new("PreviewCamera", bpy.data.cameras.new("PreviewCamera"))
camera.data.type = "ORTHO"
camera.data.ortho_scale = radius * 2.1
camera.data.clip_start, camera.data.clip_end = radius * 0.01, radius * 20
scene.collection.objects.link(camera)
scene.camera = camera
sun = bpy.data.objects.new("PreviewSun", bpy.data.lights.new("PreviewSun", "SUN"))
sun.data.energy = 3
scene.collection.objects.link(sun)

tile = 512
scene.render.resolution_x = scene.render.resolution_y = tile
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"

views = [(35, 20), (125, 20), (215, 20), (35, 65)]
sheet = [0.0] * (tile * 2 * tile * 2 * 4)
for index, (turn, tilt) in enumerate(views):
    a, b = math.radians(turn), math.radians(tilt)
    away = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    camera.location = center + away * radius * 6
    aim(camera, -away)
    aim(sun, -(away + Vector((-away.y, away.x, 0)) * 0.6 + Vector((0, 0, 0.7))))
    path = f"{out}.{index}.png"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    data = list(image.pixels)
    column, row = index % 2, 1 - index // 2
    for y in range(tile):
        start = ((row * tile + y) * tile * 2 + column * tile) * 4
        sheet[start:start + tile * 4] = data[y * tile * 4:(y + 1) * tile * 4]
    bpy.data.images.remove(image)
    os.remove(path)

result = bpy.data.images.new("Sheet", tile * 2, tile * 2)
result.pixels = sheet
result.filepath_raw, result.file_format = out, "PNG"
result.save()
print("PREVIEW saved", out)
