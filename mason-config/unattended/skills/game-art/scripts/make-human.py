"""Makes one realistic, rigged person with MPFB and exports it for Unity. No window needed.

"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup \
    --python-exit-code 1 --python .claude/skills/game-art/scripts/make-human.py -- <out.fbx> [key=number ...]

Keys are MPFB's own shape settings, each from 0 to 1: gender (1 is male), age, muscle, weight, height,
proportions, asian, caucasian, african. All start at 0.5, or a third for the last three. Check the height it
prints: 0.5 made a man of 1.72 m, and 0.7 one of 1.99 m. The result is a bare body with no skin, hair or clothes, about
27,000 triangles, on MPFB's "game_engine" skeleton. MPFB also has skeletons named "mixamo_unity" and
"cmu_mb", which match Mixamo's and the CMU motion capture library's. Set RIG to use one.
"""
import os
import sys

import addon_utils
import bpy

RIG = "game_engine"

arguments = sys.argv[sys.argv.index("--") + 1:]
out = os.path.abspath(arguments[0])
shape = {key: float(value) for key, value in (pair.split("=") for pair in arguments[1:])}

bpy.ops.wm.read_factory_settings(use_empty=True)
# default_set must be True: MPFB reads its preferences as it loads, and fails without them.
addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

settings = TargetService.get_default_macro_info_dict()
settings["gender"] = 1.0
for key, value in shape.items():
    group = settings["race"] if key in settings["race"] else settings
    if key not in group:
        raise SystemExit(f"Unknown setting: {key}")
    group[key] = value

body = HumanService.create_human(macro_detail_dict=settings)
rig = HumanService.add_builtin_rig(body, RIG)

os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.fbx(
    filepath=out, apply_unit_scale=True, apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z",
    axis_up="Y", bake_space_transform=True, add_leaf_bones=False)
print(f"HUMAN {out} height={body.dimensions.z:.2f}m bones={len(rig.data.bones)}")
