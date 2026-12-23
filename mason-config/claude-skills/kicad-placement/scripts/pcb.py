"""KiCad board helpers for the kicad-placement and kicad-routing skills.

Run with KiCad's own Python, which has pcbnew:
  "C:/Program Files/KiCad/10.0/bin/python.exe" pcb.py COMMAND ...

  dump BOARD                    parts, courtyards, pads, nets, zones, net classes
  gaps BOARD U1.5=C1.1 ...      copper gap in mm between pad pairs, worst first
  drc BOARD [--refill]          DRC with schematic parity, summarized (--refill fills zones and saves)
  check BOARD [GRID]            grid, pairs, odd angles, vias near SMD pads, zone fills and what each separate piece touches
  copper BOARD                  per net: track widths and lengths, layers, vias, zones; then each zone's settings
  diff OLD NEW                  what changed between two boards
  shots BOARD OUTDIR [LAYER..]  per copper layer: LAYER.png as plotted and LAYER.nets.png colored by net, plus 3D top and bottom
  install NEW REPO BASE         copy any project file NEW over REPO, only if REPO still matches BASE

A board script imports Board and draws with it. Coordinates are mm relative to the
origin, x right, y DOWN, angles counterclockwise-positive. "Adding duplicate image
handler" lines are harmless KiCad noise.
"""
import atexit, collections, filecmp, json, math, os, shutil, subprocess, sys, tempfile

import pcbnew

MM, mm = pcbnew.FromMM, pcbnew.ToMM
LAYERS = {"F": pcbnew.F_Cu, "In1": pcbnew.In1_Cu, "In2": pcbnew.In2_Cu, "B": pcbnew.B_Cu}
CLI = os.path.join(os.path.dirname(sys.executable), "kicad-cli.exe" if os.name == "nt" else "kicad-cli")


def private_config():
    """kicad-cli saves KiCad's settings when it exits, and writes defaults over a kicad_common.json it could not read.
    Give it a copy to use, so it never touches the user's own. The copy is removed when this script exits."""
    if "KICAD_CONFIG_HOME" in os.environ:
        return
    config, home = pcbnew.SETTINGS_MANAGER.GetUserSettingsPath(), tempfile.mkdtemp(prefix="kicad-config-")
    atexit.register(shutil.rmtree, home, ignore_errors=True)
    if os.path.isdir(config):
        shutil.copytree(config, os.path.join(home, os.path.basename(config)), ignore=shutil.ignore_patterns("*.bak", "*.tmp"))
    os.environ["KICAD_CONFIG_HOME"] = home


def offset(line, d):
    """Polyline shifted d to the right of travel (y down), with mitered corners."""
    n = []
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        l = math.hypot(bx - ax, by - ay)
        n.append((-(by - ay) / l, (bx - ax) / l))
    out = []
    for i, (x, y) in enumerate(line):
        a, c = n[max(i - 1, 0)], n[min(i, len(n) - 1)]
        k = 1 + a[0] * c[0] + a[1] * c[1]
        out.append((x + d * (a[0] + c[0]) / k, y + d * (a[1] + c[1]) / k))
    return out


class Board:
    def __init__(self, path, origin=(150, 100), grid=0.25):
        self.b, self.o, self.grid = pcbnew.LoadBoard(path), origin, grid
        self.parts = {f.GetReference(): f for f in self.b.GetFootprints()}

    def v(self, x, y):
        return pcbnew.VECTOR2I_MM(round(self.o[0] + x, 4), round(self.o[1] + y, 4))

    def rel(self, p):
        return round(mm(p.x) - self.o[0], 4), round(mm(p.y) - self.o[1], 4)

    def pad(self, ref, num):
        """Center of a pad. For a repeated number (exposed pad and its vias), the largest one."""
        pads = [p for p in self.parts[ref].Pads() if p.GetNumber() == str(num)]
        assert pads, f"{ref} has no pad {num}"
        return self.rel(max(pads, key=lambda p: p.GetSize().x * p.GetSize().y).GetPosition())

    def net(self, name):
        hits = [n for n in self.b.GetNetsByName().values() if n.GetNetname() == name] or [
            n for n in self.b.GetNetsByName().values() if n.GetNetname().split("/")[-1] == name]
        assert len(hits) == 1, f"net {name!r}: {[n.GetNetname() for n in hits]}"
        return hits[0]

    def on_grid(self, ref, *xy):
        for c in xy:
            assert abs(c / self.grid - round(c / self.grid)) < 1e-6, f"{ref} is off the {self.grid} mm grid: {c}"

    def show(self, what, item):
        """Print the area an item covers, relative to the origin."""
        bb = item.GetEffectiveTextShape().BBox()
        (x0, y0), (x1, y1) = self.rel(bb.GetPosition()), self.rel(bb.GetEnd())
        print(f"{what}: x {x0:.2f}..{x1:.2f} y {y0:.2f}..{y1:.2f}")

    # placement
    def place(self, table, back=()):
        """table: ref -> (x, y, rotation). Must cover every part. Hides designators, keeps outlines."""
        missing = set(self.parts) ^ set(table)
        assert not missing, f"only on one side: {sorted(missing)}"
        for ref, (x, y, rot) in table.items():
            self.on_grid(ref, x, y)
            f = self.parts[ref]
            f.SetOrientationDegrees(0)
            f.SetPosition(self.v(x, y))
            if f.IsFlipped() != (ref in back):
                f.Flip(f.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
            f.SetOrientationDegrees(rot)
            f.Reference().SetVisible(False)

    def outline(self, x0, y0, x1, y1, r=1.0):
        assert not [d for d in self.b.GetDrawings() if d.GetLayer() == pcbnew.Edge_Cuts], "board already has an outline"
        # Lines and arcs, not one rounded rectangle: KiCad 10 fills zones about 0.003 mm too close to a
        # rounded rectangle's corners, and DRC then reports copper_edge_clearance errors.
        def add(kind, *pts):
            s = pcbnew.PCB_SHAPE(self.b, kind)
            if kind == pcbnew.SHAPE_T_ARC:
                s.SetArcGeometry(*(self.v(*p) for p in pts))
            else:
                s.SetStart(self.v(*pts[0])); s.SetEnd(self.v(*pts[1]))
            s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(MM(0.05)); self.b.Add(s)
        for a, c in (((x0 + r, y0), (x1 - r, y0)), ((x1, y0 + r), (x1, y1 - r)), ((x1 - r, y1), (x0 + r, y1)), ((x0, y1 - r), (x0, y0 + r))):
            add(pcbnew.SHAPE_T_SEGMENT, a, c)
        k = r * (1 - math.sqrt(0.5))
        for cx, cy, sx, sy in ((x1, y0, -1, 1), (x1, y1, -1, -1), (x0, y1, 1, -1), (x0, y0, 1, 1)):
            add(pcbnew.SHAPE_T_ARC, (cx + sx * r, cy), (cx + sx * k, cy + sy * k), (cx, cy + sy * r))

    def text(self, s, x, y, angle=0, align="center", size=1.0, stroke=0.15, back=False):
        """Silkscreen text. align is the side of the text that sits at x: left, center or right."""
        t = pcbnew.PCB_TEXT(self.b)
        t.SetText(s); t.SetLayer(pcbnew.B_SilkS if back else pcbnew.F_SilkS); t.SetMirrored(back)
        t.SetTextSize(pcbnew.VECTOR2I_MM(size, size)); t.SetTextThickness(MM(stroke))
        t.SetHorizJustify({"left": pcbnew.GR_TEXT_H_ALIGN_LEFT, "center": pcbnew.GR_TEXT_H_ALIGN_CENTER,
                           "right": pcbnew.GR_TEXT_H_ALIGN_RIGHT}[align])
        t.SetTextAngleDegrees(angle); t.SetPosition(self.v(x, y)); self.b.Add(t)
        self.show(repr(s), t)

    def footprint(self, pretty, name, ref, x, y, rot=0, back=False):
        """Add a board-only footprint, such as a board label, from a .pretty folder. Prints the area
        each of its texts covers with project variables filled in; the footprint's own size doesn't include that."""
        self.on_grid(ref, x, y)
        f = pcbnew.FootprintLoad(pretty, name)
        assert f, f"no {name} in {pretty}"
        f.SetFPID(pcbnew.LIB_ID(os.path.basename(pretty).removesuffix(".pretty"), name))
        f.SetReference(ref); f.Reference().SetVisible(False); f.Value().SetVisible(False)
        f.SetAttributes(f.GetAttributes() | pcbnew.FP_BOARD_ONLY | pcbnew.FP_EXCLUDE_FROM_BOM | pcbnew.FP_EXCLUDE_FROM_POS_FILES)
        self.b.Add(f); f.SetPosition(self.v(x, y)); f.SetOrientationDegrees(rot)
        if back:
            f.Flip(f.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
        self.parts[ref] = f
        for g in f.GraphicalItems():
            if g.GetClass() == "PCB_TEXT" and "Silk" in g.GetLayerName():
                self.show(f"{ref} {g.GetShownText(False)!r}", g)
                if "${" in g.GetShownText(False):
                    print("  ^ variable not filled in: set it in the .kicad_pro beside the board you load, or this size is wrong")

    # routing
    def unfill(self):
        """Drop old zone fills. A via added inside a stale GND fill is silently given the GND net."""
        for z in self.b.Zones():
            z.UnFill()

    def track(self, net, width, *pts, layer="F"):
        """pts are (x, y) or (ref, pad)."""
        pts = [self.pad(*p) if isinstance(p[0], str) else p for p in pts]
        for a, c in zip(pts, pts[1:]):
            if math.dist(a, c) < 1e-3:
                continue
            t = pcbnew.PCB_TRACK(self.b)
            t.SetStart(self.v(*a)); t.SetEnd(self.v(*c)); t.SetWidth(MM(width))
            t.SetLayer(LAYERS[layer]); t.SetNet(self.net(net)); self.b.Add(t)

    def via(self, net, *pts, size=0.45, drill=0.2):
        for x, y in pts:
            v = pcbnew.PCB_VIA(self.b)
            v.SetPosition(self.v(x, y)); v.SetWidth(MM(size)); v.SetDrill(MM(drill))
            v.SetNet(self.net(net)); self.b.Add(v)

    def pair(self, left, right, center, width, gap, layer="F"):
        """Two nets at a fixed spacing around one center path. left and right are as seen along it."""
        d = (width + gap) / 2
        self.track(left, width, *offset(center, -d), layer=layer)
        self.track(right, width, *offset(center, d), layer=layer)

    def pour(self, net, layers, name, pts=None, priority=1, clearance=0.16, min_width=0.16):
        """Copper pour with Mason's default zone settings. Higher priority wins, so a GND flood is 0 and
        power pours are 1 or more. Leave pts out to cover the whole board: a plain rectangle 1 mm past the
        board edges. The fill stops at the copper-to-edge limit and rounds the corners by itself. Run a power
        pour that reaches the edge past it the same way."""
        if pts is None:
            polys = pcbnew.SHAPE_POLY_SET()
            assert self.b.GetBoardPolygonOutlines(polys, False) and polys.OutlineCount(), "board has no closed outline"
            bb = polys.BBox()
            (x0, y0), (x1, y1) = self.rel(bb.GetPosition()), self.rel(bb.GetEnd())
            pts = [(x0 - 1, y0 - 1), (x1 + 1, y0 - 1), (x1 + 1, y1 + 1), (x0 - 1, y1 + 1)]
        z = pcbnew.ZONE(self.b)
        ls = pcbnew.LSET()
        for l in layers.split():
            ls.AddLayer(LAYERS[l])
        z.SetLayerSet(ls); z.SetNet(self.net(net)); z.SetZoneName(name); z.SetAssignedPriority(priority)
        z.SetLocalClearance(MM(clearance)); z.SetMinThickness(MM(min_width))
        z.SetPadConnection(pcbnew.ZONE_CONNECTION_THT_THERMAL)
        z.SetThermalReliefGap(MM(0.5)); z.SetThermalReliefSpokeWidth(MM(0.5))
        z.SetCornerSmoothingType(pcbnew.ZONE_SETTINGS.SMOOTHING_CHAMFER); z.SetCornerRadius(MM(0.25))
        z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
        o = z.Outline(); o.NewOutline()
        for x, y in pts:
            o.Append(self.v(x, y))
        self.b.Add(z)
        return z

    def save(self, path):
        pcbnew.SaveBoard(path, self.b, True)  # True leaves the .kicad_pro alone


def set_text_vars(pro, **values):
    """Set project text variables, such as BOARD_NAME and BOARD_REV, in a .kicad_pro."""
    raw = open(pro, encoding="utf8", newline="").read()
    d = json.loads(raw)
    d.setdefault("text_variables", {}).update(values)
    out = json.dumps(d, indent=2, ensure_ascii=False) + "\n"
    open(pro, "w", encoding="utf8", newline="").write(out.replace("\n", "\r\n") if "\r\n" in raw else out)


def copper(p):
    return p.GetEffectiveShape(p.GetLayerSet().CuStack()[0])


def cmd_dump(path):
    b = pcbnew.LoadBoard(path)
    print(f"{b.GetCopperLayerCount()} layers, {len(b.GetFootprints())} parts, {len(b.GetTracks())} tracks, {len(b.Zones())} zones")
    pro = os.path.splitext(path)[0] + ".kicad_pro"
    if os.path.exists(pro):
        d = json.load(open(pro, encoding="utf8"))
        print("text variables", d.get("text_variables"))
        ns = d["net_settings"]
        for c in ns["classes"]:
            print("net class", c["name"], {k: c.get(k) for k in ("track_width", "clearance", "via_diameter", "via_drill", "diff_pair_width", "diff_pair_gap")})
    classes = collections.defaultdict(list)
    for n in b.GetNetsByName().values():
        classes[n.GetNetClassName()].append(n.GetNetname())
    for c, nets in classes.items():
        if c != "Default":
            print("nets in", c, sorted(nets))
    for z in b.Zones():
        o = z.Outline()
        print("zone", z.GetNetname(), z.GetZoneName(), [b.GetLayerName(l) for l in z.GetLayerSet().Seq()], "priority", z.GetAssignedPriority(),
              [(round(mm(o.CVertex(i).x), 2), round(mm(o.CVertex(i).y), 2)) for i in range(min(o.TotalVertices(), 12))])
    for f in sorted(b.GetFootprints(), key=lambda f: f.GetReference()):
        bb = f.GetCourtyard(pcbnew.B_CrtYd if f.IsFlipped() else pcbnew.F_CrtYd).BBox()
        p = f.GetPosition()
        print(f"\n{f.GetReference()} | {f.GetValue()} | {f.GetFPIDAsString()} | at {mm(p.x):.2f},{mm(p.y):.2f} rot {f.GetOrientationDegrees():g}"
              f" {'back' if f.IsFlipped() else 'front'} | courtyard x {mm(bb.GetLeft() - p.x):.2f}..{mm(bb.GetRight() - p.x):.2f} y {mm(bb.GetTop() - p.y):.2f}..{mm(bb.GetBottom() - p.y):.2f} | {f.GetSheetname()}")
        for q in f.Pads():
            r, s = q.GetFPRelativePosition(), q.GetSize()
            print(f"  {q.GetNumber() or '(hole)':>6} ({mm(r.x):.2f},{mm(r.y):.2f}) {mm(s.x):.2f}x{mm(s.y):.2f} {q.GetNetname()} [{q.GetPinFunction()}]")


def cmd_gaps(path, *pairs):
    b = pcbnew.LoadBoard(path)
    pads = collections.defaultdict(list)
    for f in b.GetFootprints():
        for p in f.Pads():
            pads[f"{f.GetReference()}.{p.GetNumber()}"].append(p)
    rows = []
    for pr in pairs:
        a, c = pr.split("=")
        assert pads[a] and pads[c], f"no such pad in {pr}"
        best = None
        for p in pads[a]:
            for q in pads[c]:
                lo, hi = 0.0, 200.0
                for _ in range(30):
                    h = (lo + hi) / 2
                    lo, hi = (lo, h) if copper(p).Collide(copper(q), MM(h)) else (h, hi)
                best = min(best, hi) if best is not None else hi
        same = pads[a][0].GetNetname() == pads[c][0].GetNetname()
        rows.append((best, pr, pads[a][0].GetNetname() if same else f"DIFFERENT NETS {pads[a][0].GetNetname()} / {pads[c][0].GetNetname()}"))
    for g, pr, n in sorted(rows, reverse=True):
        print(f"{g:6.2f}  {pr:16} {n}")


def cmd_drc(path, *flags):
    out = os.path.join(os.path.dirname(os.path.abspath(path)), "drc.json")
    cmd = [CLI, "pcb", "drc", "--schematic-parity", "--severity-all", "--format", "json", "-o", out, path]
    if "--refill" in flags:
        cmd[3:3] = ["--refill-zones", "--save-board"]
    private_config()
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode or not os.path.exists(out):
        sys.exit(r.stdout + r.stderr)
    d = json.load(open(out, encoding="utf8"))
    print("unconnected", len(d["unconnected_items"]), "| parity", len(d["schematic_parity"]), "| violations",
          dict(collections.Counter(f"{v['severity']} {v['type']}" for v in d["violations"])))
    seen = collections.Counter()
    quiet = {"silk_overlap", "silk_over_copper", "text_height", "text_thickness", "lib_footprint_issues", "lib_footprint_mismatch"}
    for v in d["violations"] + d["unconnected_items"] + d["schematic_parity"]:
        key = v["type"], v["description"]
        seen[key] += 1
        if v["type"] not in quiet and seen[key] <= 5:
            print(" ", v["type"], "|", v["description"][-90:], "|",
                  "; ".join(f"{i['description'][:60]} @{i['pos']['x']:.2f},{i['pos']['y']:.2f}" for i in v["items"]))
    for (t, desc), n in seen.items():
        if t not in quiet and n > 5:
            print(f"  ... and {n - 5} more {t} | {desc[:90]}")


def cmd_check(path, grid="0.25"):
    b, grid = pcbnew.LoadBoard(path), float(grid)
    off = [f.GetReference() for f in b.GetFootprints() if any(abs(mm(c) / grid - round(mm(c) / grid)) > 1e-3 for c in f.GetPosition())]
    print(f"off the {grid} mm grid:", off or "none")
    length, widths, layers = collections.Counter(), collections.defaultdict(set), collections.defaultdict(set)
    tracks = [t for t in b.GetTracks() if t.GetClass() != "PCB_VIA"]
    vias = [t for t in b.GetTracks() if t.GetClass() == "PCB_VIA"]
    for t in tracks:
        n = t.GetNetname()
        length[n] += mm(t.GetLength()); widths[n].add(round(mm(t.GetWidth()), 3)); layers[n].add(t.GetLayerName())
    for n in sorted(length):
        mate = n[:-1] + "-" if n.endswith("+") else n[:-2] + "_N" if n.endswith("_P") else None
        if mate in length:
            print(f"pair {n}: {length[n]:.2f} mm, {mate}: {length[mate]:.2f} mm, difference {abs(length[n] - length[mate]):.2f} mm,"
                  f" widths {sorted(widths[n] | widths[mate])}, layers {sorted(layers[n] | layers[mate])}, vias {sum(v.GetNetname() in (n, mate) for v in vias)}")
    for t in tracks:
        if t.GetClass() != "PCB_TRACK":
            continue
        s, e = t.GetStart(), t.GetEnd()
        a = math.degrees(math.atan2(e.y - s.y, e.x - s.x)) % 45
        if min(a, 45 - a) > 0.5:
            print(f"odd angle: {t.GetNetname()} {t.GetLayerName()} {mm(s.x):.3f},{mm(s.y):.3f} -> {mm(e.x):.3f},{mm(e.y):.3f}")
    for v in vias:
        for f in b.GetFootprints():
            for p in f.Pads():
                if p.GetAttribute() == pcbnew.PAD_ATTRIB_SMD and p.GetLayerSet().CuStack() and min(p.GetSize().x, p.GetSize().y) < MM(2) \
                        and copper(p).Collide(v.GetPosition(), v.GetDrill() // 2 + MM(0.05)):
                    print(f"via hole on or near SMD pad {f.GetReference()}.{p.GetNumber()}: {v.GetNetname()} {mm(v.GetPosition().x):.2f},{mm(v.GetPosition().y):.2f}")
    print(len(tracks), "track segments,", len(vias), "vias")
    for z in b.Zones():
        for l in z.GetLayerSet().Seq():
            fp = z.GetFilledPolysList(l)
            print(f"zone {z.GetNetname()} {z.GetZoneName()} {b.GetLayerName(l)}: {fp.OutlineCount()} filled pieces, {fp.Area() / 1e12:.1f} mm2")
            if fp.OutlineCount() < 2:
                continue
            mine = [(f"{f.GetReference()}.{p.GetNumber()}", p) for f in b.GetFootprints() for p in f.Pads() if p.GetNetname() == z.GetNetname() and p.IsOnLayer(l)]
            for i in range(fp.OutlineCount()):
                one = pcbnew.SHAPE_POLY_SET(fp.Outline(i))
                for h in range(fp.HoleCount(i)):
                    one.AddHole(fp.Hole(i, h))
                bb, near = one.BBox(), MM(0.01)
                pads = sorted({n for n, p in mine if p.GetEffectiveShape(l).Collide(one, near)})
                nv = sum(v.GetNetname() == z.GetNetname() and v.IsOnLayer(l) and v.GetEffectiveShape(l).Collide(one, near) for v in vias)
                print(f"  piece {i + 1}: {one.Area() / 1e12:.1f} mm2, x {mm(bb.GetLeft()):.1f}..{mm(bb.GetRight()):.1f} y {mm(bb.GetTop()):.1f}..{mm(bb.GetBottom()):.1f},"
                      f" {nv} vias, pads {' '.join(pads) or 'none'}" + ("" if pads or nv else "  FLOATING"))


def cmd_copper(path):
    b = pcbnew.LoadBoard(path)
    widths, vias, zones, pads = (collections.defaultdict(collections.Counter) for _ in range(4))
    for t in b.GetTracks():
        if t.GetClass() == "PCB_VIA":
            vias[t.GetNetname()][f"{mm(t.GetWidth(pcbnew.F_Cu)):g}/{mm(t.GetDrill()):g}"] += 1
        else:
            widths[t.GetNetname()][t.GetLayerName(), round(mm(t.GetWidth()), 3)] += mm(t.GetLength())
    for z in b.Zones():
        for l in z.GetLayerSet().Seq():
            zones[z.GetNetname()][b.GetLayerName(l)] += 1
    for f in b.GetFootprints():
        for p in f.Pads():
            pads[p.GetNetname()][f.GetReference()] += 1
    for n in sorted(set(widths) | set(vias) | set(zones) | {n for n in pads if sum(pads[n].values()) > 1} - {""}):
        print(f"{n or '(no net)'}: {sum(pads[n].values())} pads | tracks",
              ", ".join(f"{l} {w:g} wide {d:.1f} long" for (l, w), d in sorted(widths[n].items())) or "none",
              "| vias", ", ".join(f"{c}x {s}" for s, c in vias[n].items()) or "none", "| zones", " ".join(sorted(zones[n])) or "none")
    connect = {v: k[16:].lower() for k, v in vars(pcbnew).items() if k.startswith("ZONE_CONNECTION_")}
    smooth = {v: k[10:].lower() for k, v in vars(pcbnew.ZONE_SETTINGS).items() if k.startswith("SMOOTHING_")}
    island = {v: k[20:].lower() for k, v in vars(pcbnew).items() if k.startswith("ISLAND_REMOVAL_MODE_")}
    for z in b.Zones():
        if z.GetIsRuleArea():
            print("rule area", z.GetZoneName(), [b.GetLayerName(l) for l in z.GetLayerSet().Seq()]); continue
        print(f"zone {z.GetNetname()} {z.GetZoneName()}: clearance {mm(z.GetLocalClearance() or 0):g}, min width {mm(z.GetMinThickness()):g},"
              f" pads {connect.get(z.GetPadConnection(), z.GetPadConnection())}, relief gap {mm(z.GetThermalReliefGap()):g}, spoke {mm(z.GetThermalReliefSpokeWidth()):g},"
              f" corners {smooth.get(z.GetCornerSmoothingType(), z.GetCornerSmoothingType())} {mm(z.GetCornerRadius()):g}, islands {island.get(z.GetIslandRemovalMode(), z.GetIslandRemovalMode())}")


def cmd_diff(old, new):
    def load(p):
        b = pcbnew.LoadBoard(p)
        parts = {f.GetReference(): {
            "at": (round(mm(f.GetPosition().x), 4), round(mm(f.GetPosition().y), 4), f.GetOrientationDegrees(), "back" if f.IsFlipped() else "front"),
            "part": (f.GetValue(), f.GetFPIDAsString()), "nets": sorted((q.GetNumber(), q.GetNetname()) for q in f.Pads())} for f in b.GetFootprints()}
        tr = {(t.GetClass(), t.GetNetname(), t.GetLayerName(), t.GetStart().x, t.GetStart().y, t.GetEnd().x, t.GetEnd().y, t.GetWidth(pcbnew.F_Cu) if t.GetClass() == "PCB_VIA" else t.GetWidth()) for t in b.GetTracks()}
        return parts, tr, len(b.Zones()), sorted((d.GetClass(), d.GetLayerName()) for d in b.GetDrawings())
    (a, ta, za, da), (c, tc, zc, dc) = load(old), load(new)
    for r in sorted(set(a) | set(c)):
        if r not in a or r not in c:
            print(r, "added" if r in c else "removed"); continue
        for k in a[r]:
            if a[r][k] != c[r][k]:
                print(r, k, a[r][k] if k != "nets" else "", "->", c[r][k] if k != "nets" else sorted(set(c[r][k]) - set(a[r][k])))
    print(f"tracks and vias: {len(tc - ta)} added, {len(ta - tc)} removed | zones {za} -> {zc} | drawings {len(da)} -> {len(dc)}")


def net_picture(path, layer, png, size=1600):
    """Draw one copper layer with a color per net, so pours can be told apart. GND is gray."""
    from PIL import Image, ImageDraw
    b = pcbnew.LoadBoard(path)
    lid, bb = b.GetLayerID(layer), b.GetBoardEdgesBoundingBox()
    if not bb.GetWidth():
        return False
    k = size / max(bb.GetWidth(), bb.GetHeight())
    key = 18
    shapes = []
    for z in b.Zones():
        if z.IsOnLayer(lid) and not z.GetIsRuleArea():
            shapes.append((z.GetNetname(), z.GetFilledPolysList(lid)))
    for t in list(b.GetTracks()) + [p for f in b.GetFootprints() for p in f.Pads()]:
        if t.IsOnLayer(lid):
            ps = pcbnew.SHAPE_POLY_SET()
            t.TransformShapeToPolygon(ps, lid, 0, MM(0.01), pcbnew.ERROR_INSIDE)
            shapes.append((t.GetNetname(), ps))
    nets = sorted({n for n, _ in shapes})
    palette = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#00a5b5", "#d4b000", "#f032e6", "#7a9e00", "#9a6324", "#800000", "#000075"]
    others = [n for n in nets if n and n != "GND"]
    color = {n: palette[i % len(palette)] for i, n in enumerate(others)} | {"GND": "#b8b8b8", "": "#000000"}
    im = Image.new("RGB", (int(bb.GetWidth() * k), int(bb.GetHeight() * k) + key * (len(others) + 1)), "white")
    d = ImageDraw.Draw(im)
    for n, ps in shapes:
        for i in range(ps.OutlineCount()):
            for j, line in enumerate([ps.Outline(i)] + [ps.Hole(i, h) for h in range(ps.HoleCount(i))]):
                pts = [((line.CPoint(q).x - bb.GetX()) * k, (line.CPoint(q).y - bb.GetY()) * k) for q in range(line.PointCount())]
                if len(pts) > 2:
                    d.polygon(pts, fill="white" if j else color[n])
    for i, n in enumerate(others + ["GND"]):
        y = int(bb.GetHeight() * k) + key * i
        d.rectangle((4, y + 3, 24, y + key - 3), fill=color[n]); d.text((30, y + 3), n, fill="black")
    im.save(png)
    return True


def cmd_shots(path, outdir, *layers):
    os.makedirs(outdir, exist_ok=True)
    private_config()
    b = pcbnew.LoadBoard(path)
    for l in layers or [b.GetLayerName(i) for i in b.GetEnabledLayers().CuStack()]:
        svg = os.path.join(outdir, l + ".svg")
        extra = ",F.Mask,F.Silkscreen,F.Courtyard,B.Courtyard" if l == "F.Cu" else ""
        subprocess.run([CLI, "pcb", "export", "svg", "--mode-single", "--page-size-mode", "2", "--exclude-drawing-sheet",
                        "--layers", l + extra + ",Edge.Cuts", "-o", svg, path], check=True, capture_output=True)
        # KiCad's Python has no PDF or SVG renderer, so use pymupdf from the system Python
        r = subprocess.run([shutil.which("python") or "python", "-W", "ignore", "-c", "import pymupdf,sys;p=pymupdf.open(sys.argv[1])[0];s=1600/max(p.rect.width,p.rect.height);"
                            "p.get_pixmap(matrix=pymupdf.Matrix(s,s)).save(sys.argv[2])", svg, svg[:-3] + "png"], capture_output=True, text=True)
        print(svg[:-3] + "png" if r.returncode == 0 else svg + "  (no PNG: pip install pymupdf)")
        if net_picture(path, l, svg[:-3] + "nets.png"):
            bb = b.GetBoardEdgesBoundingBox()
            print(svg[:-3] + f"nets.png  ({1600 / mm(max(bb.GetWidth(), bb.GetHeight())):.1f} px per mm, top left is {mm(bb.GetX()):.2f},{mm(bb.GetY()):.2f})")
    for side in ("top", "bottom"):
        png = os.path.join(outdir, side + ".png")
        subprocess.run([CLI, "pcb", "render", "--side", side, "-w", "1500", "--height", "1400", "-o", png, path], check=True, capture_output=True)
        print(png)


def cmd_install(new, repo, base):
    if not filecmp.cmp(repo, base, shallow=False):
        sys.exit("STOP: the repo file changed since your base copy. Take a fresh base copy and rerun your script on it.")
    shutil.copyfile(new, repo)
    lock = os.path.join(os.path.dirname(os.path.abspath(repo)), "~" + os.path.basename(repo) + ".lck")
    print("installed" + (". KiCad has this file open: the user must reopen it before saving" if os.path.exists(lock) else ""))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    cmds = {k[4:]: f for k, f in globals().items() if k.startswith("cmd_")}
    if len(sys.argv) < 3 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    cmds[sys.argv[1]](*sys.argv[2:])
