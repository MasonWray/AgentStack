"""Footprint helpers for the kicad-schematic skill. Run with KiCad's own Python:
  "C:/Program Files/KiCad/10.0/bin/python.exe" fp.py COMMAND ...

  clean FILE.kicad_mod...              tidy an imported footprint: drop stray "Designator" and repeated texts,
                                       put Reference above the courtyard and Value (the footprint's name) below
  render LIB.pretty NAME OUTDIR        place it alone on a board and render top, bottom, front and left
  model FILE.kicad_mod PATH OX OY OZ RX RY RZ
                                       point it at a 3D model, with offset in mm and rotation in degrees
"""
import os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sch import CLI, eda, private_config, quote, span_end


def spans(s, head):
    i = 0
    while (i := s.find(head, i)) != -1:
        e = span_end(s, i)
        yield i, e
        i = e


def write(path, s):
    with open(path, "w", encoding="utf8", newline="\n") as f:
        f.write(s)


def cmd_clean(*paths):
    for p in paths:
        s = open(p, encoding="utf8").read()
        name = re.match(r'\((?:footprint|module) "([^"]+)"', s)[1]
        seen, drop = set(), []
        for i, e in spans(s, "(fp_text user "):
            key = re.sub(r'\s*\((uuid "[^"]*"|unlocked yes)\)', "", s[i:e])
            if key in seen or key.startswith('(fp_text user "Designator'):
                drop.append((s.rfind("\n", 0, i), e))
            seen.add(key)
        for i, e in reversed(drop):
            s = s[:i] + s[e:]
        ys = [float(y) for i, e in spans(s, "(fp_") if '(layer "F.CrtYd")' in s[i:e]
              for y in re.findall(r"\((?:start|end|xy|mid) [-\d.]+ ([-\d.]+)\)", s[i:e])]
        if not ys:
            sys.exit(f"{name} has no front courtyard. Draw one first")
        for key, value, y, layer in (("Reference", "REF**", min(ys) - 0.7, "F.SilkS"), ("Value", name, max(ys) + 0.7, "F.Fab")):
            i, e = next(spans(s, f'(property "{key}" '))
            block = re.sub(r'^\(property "\w+" "[^"]*"', lambda m: f'(property "{key}" {quote(value)}', s[i:e])
            block = re.sub(r"\(at [^)]*\)", f"(at 0 {round(y / 0.05) * 0.05:g} 0)", block, count=1)
            s = s[:i] + re.sub(r'\(layer "[^"]*"\)', f'(layer "{layer}")', block, count=1) + s[e:]
        write(p, s)
        print(f"{name}: removed {len(drop)} texts, courtyard y {min(ys):g}..{max(ys):g}")


def cmd_model(path, model, *transform):
    ox, oy, oz, rx, ry, rz = map(float, transform)
    s = open(path, encoding="utf8").read()
    for i, e in reversed(list(spans(s, "(model "))):
        s = s[:s.rfind("\n", 0, i)] + s[e:]
    block = (f"\t(model {quote(model)}\n\t\t(offset (xyz {ox:g} {oy:g} {oz:g}))\n\t\t(scale (xyz 1 1 1))\n\t\t(rotate (xyz {rx:g} {ry:g} {rz:g}))\n\t)\n")
    end = s.rindex(")")
    write(path, s[:end].rstrip() + "\n" + block + s[end:])


def cmd_render(pretty, name, outdir):
    import pcbnew
    os.makedirs(outdir, exist_ok=True)
    mm = pcbnew.FromMM
    b, f = pcbnew.BOARD(), pcbnew.FootprintLoad(pretty, name)
    assert f, f"no {name} in {pretty}"
    f.SetReference("X1")
    box = f.GetCourtyard(pcbnew.F_CrtYd).BBox()
    f.SetPosition(pcbnew.VECTOR2I(mm(100), mm(100)) - box.GetCenter())
    b.Add(f)
    edge = pcbnew.PCB_SHAPE(b, pcbnew.SHAPE_T_RECT)
    half = pcbnew.VECTOR2I(box.GetWidth() // 2 + mm(3), box.GetHeight() // 2 + mm(3))
    edge.SetStart(pcbnew.VECTOR2I(mm(100), mm(100)) - half)
    edge.SetEnd(pcbnew.VECTOR2I(mm(100), mm(100)) + half)
    edge.SetLayer(pcbnew.Edge_Cuts)
    edge.SetWidth(mm(0.05))
    b.Add(edge)
    board = os.path.join(outdir, name + ".kicad_pcb")
    b.Save(board)
    private_config()
    for side in ("top", "bottom", "front", "left"):
        png = os.path.join(outdir, f"{name}.{side}.png")
        subprocess.run([CLI, "pcb", "render", "--side", side, "-w", "1200", "--height", "900", "-o", png, board],
                       check=True, capture_output=True, env=os.environ | {"ES_EDA_DIR": eda()})
        print(png)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    cmds = {k[4:]: f for k, f in globals().items() if k.startswith("cmd_")}
    if len(sys.argv) < 3 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    cmds[sys.argv[1]](*sys.argv[2:])
