"""Pre-fab checks for the kicad-project-review skill. Nothing here changes the board it is given.

Run with KiCad's own Python, which has pcbnew:
  "C:/Program Files/KiCad/10.0/bin/python.exe" review.py COMMAND ...

  areas BOARD                 every keepout, in the board and inside footprints, and the copper and parts in it;
                              holes of 2 mm or more and what is nearest to each; parts that cross the board edge
  plane BOARD [NET...]        what the next copper layer has under each net, and where it has nothing; for pairs, the gap
                              along them. NET is the last part of its name, such as USB_D+. Default: every pair, and every net
                              in a net class of its own

Positions are board coordinates in mm, as KiCad shows them, y DOWN. "Adding duplicate image handler" lines are
harmless KiCad noise.
"""
import collections, math, os, sys

import pcbnew

HERE = os.path.dirname(os.path.abspath(__file__))
for skill in ("kicad-schematic", "kicad-placement"):
    sys.path.append(os.path.join(HERE, "..", "..", skill, "scripts"))
from pcb import MM, mm, copper
from sch import natural


def at(p):
    return f"{mm(p.x):.2f},{mm(p.y):.2f}"


def span(bb):
    return f"x {mm(bb.GetLeft()):.1f}..{mm(bb.GetRight()):.1f} y {mm(bb.GetTop()):.1f}..{mm(bb.GetBottom()):.1f}"


def courtyard(f):
    return f.GetCourtyard(pcbnew.B_CrtYd if f.IsFlipped() else pcbnew.F_CrtYd)


def gap(shape, other, limit=20.0):
    """Distance in mm between two shapes, or limit when they are further apart than that."""
    if not shape.Collide(other, MM(limit)):
        return limit
    lo, hi = 0.0, limit
    for _ in range(16):
        h = (lo + hi) / 2
        lo, hi = (lo, h) if shape.Collide(other, MM(h)) else (h, hi)
    return hi


# ---------------------------------------------------------------- areas
def cmd_areas(path):
    b = pcbnew.LoadBoard(path)
    parts = sorted(b.GetFootprints(), key=lambda f: natural(f.GetReference()))
    tracks = list(b.GetTracks())
    pads = [(f, p) for f in parts for p in f.Pads()]
    pours = [z for z in b.Zones() if not z.GetIsRuleArea()]
    found = [(None, z) for z in b.Zones() if z.GetIsRuleArea()] + [(f, z) for f in parts for z in f.Zones() if z.GetIsRuleArea()]
    print(f"{len(found)} keepout areas")
    for f, z in found:
        banned = [n for n, no in (("tracks", z.GetDoNotAllowTracks()), ("vias", z.GetDoNotAllowVias()), ("pads", z.GetDoNotAllowPads()),
                                  ("pours", z.GetDoNotAllowZoneFills()), ("parts", z.GetDoNotAllowFootprints())) if no]
        layers = [l for l in z.GetLayerSet().CuStack() if b.IsLayerEnabled(l)]
        shape = z.Outline()
        print(f"\n{f.GetReference() + ' ' + f.GetValue() if f else 'board'} {z.GetZoneName()} | {' '.join(b.GetLayerName(l) for l in layers) or 'no copper layers'}"
              f" | {span(shape.BBox())} | bans {', '.join(banned) or 'NOTHING'}")
        inside = collections.defaultdict(set)
        for l in layers:
            for t in tracks:
                if t.IsOnLayer(l) and t.GetEffectiveShape(l).Collide(shape, 0):
                    inside["vias" if t.GetClass() == "PCB_VIA" else "tracks"].add(f"{t.GetNetname()} {b.GetLayerName(l)}")
            for g, p in pads:
                if p.IsOnLayer(l) and p.GetEffectiveShape(l).Collide(shape, 0):
                    inside["pads"].add(f"{g.GetReference()}.{p.GetNumber()}")
            for q in pours:
                if q.IsOnLayer(l):
                    both = pcbnew.SHAPE_POLY_SET(q.GetFilledPolysList(l))
                    both.BooleanIntersection(shape)
                    if both.Area() > 1e10:  # 0.01 mm2
                        inside["pours"].add(f"{q.GetNetname()} {b.GetLayerName(l)} {both.Area() / 1e12:.2f} mm2")
        for g in parts:
            if g is not f and courtyard(g).OutlineCount():
                both = pcbnew.SHAPE_POLY_SET(courtyard(g))
                both.BooleanIntersection(shape)
                if both.Area() > 1e10:
                    inside["parts"].add(g.GetReference())
        for kind, items in inside.items():
            print(f"  {'BANNED' if kind in banned else 'allowed'} {kind} inside: {', '.join(sorted(items, key=natural))}")
        if not inside:
            print("  nothing inside")

    print("\nholes of 2 mm or more")
    for f, p in pads:
        if min(p.GetDrillSize().x, p.GetDrillSize().y) < MM(2):
            continue
        ring = pcbnew.SHAPE_CIRCLE(p.GetPosition(), p.GetDrillSize().x // 2)
        near = [(gap(t.GetEffectiveShape(t.GetLayer()), ring), f"{t.GetNetname()} {'via' if t.GetClass() == 'PCB_VIA' else 'track'}") for t in tracks]
        near += [(gap(copper(q), ring), f"{g.GetReference()}.{q.GetNumber()}") for g, q in pads if q is not p and g is not f and q.GetLayerSet().CuStack()]
        near += [(gap(courtyard(g), ring), f"{g.GetReference()} courtyard") for g in parts if g is not f and courtyard(g).OutlineCount()]
        print(f"  {f.GetReference()}.{p.GetNumber()} {mm(p.GetDrillSize().x):g} mm at {at(p.GetPosition())} net {p.GetNetname() or 'none'} |"
              f" from the hole's edge: " + ", ".join(f"{d:.2f} {n}" for d, n in sorted(near)[:4]))

    edge = pcbnew.SHAPE_POLY_SET()
    if not b.GetBoardPolygonOutlines(edge, False) or not edge.OutlineCount():
        print("\nNO CLOSED BOARD OUTLINE")
        return
    print(f"\nboard {span(edge.BBox())}. Parts whose courtyard crosses its edge:")
    for f in parts:
        over = pcbnew.SHAPE_POLY_SET(courtyard(f))
        over.BooleanSubtract(edge)
        for i in reversed(range(over.OutlineCount())):
            if pcbnew.SHAPE_POLY_SET(over.Outline(i)).Area() < 0.25e12:  # a courtyard's corner past a rounded board corner
                over.DeletePolygon(i)
        if over.OutlineCount():
            print(f"  {f.GetReference()} {f.GetValue()} | outside: {span(over.BBox())}")


# ---------------------------------------------------------------- plane
def points(t, step=0.1):
    """(position, direction) every step mm along a track or arc."""
    s, e = t.GetStart(), t.GetEnd()
    n = max(1, math.ceil(mm(t.GetLength()) / step))
    for i in range(n):
        k = (i + 0.5) / n
        if t.GetClass() == "PCB_ARC":
            c, a = t.GetCenter(), math.radians(t.GetAngle().AsDegrees()) * k
            dx, dy = s.x - c.x, s.y - c.y
            x, y = c.x + dx * math.cos(a) - dy * math.sin(a), c.y + dx * math.sin(a) + dy * math.cos(a)
            yield (x, y), math.atan2(x - c.x, c.y - y)
        else:
            yield (s.x + (e.x - s.x) * k, s.y + (e.y - s.y) * k), math.atan2(e.y - s.y, e.x - s.x)


def mate(n):
    return n[:-1] + {"+": "-", "-": "+"}[n[-1]] if n[-1:] in ("+", "-") else n[:-1] + {"P": "N", "N": "P"}[n[-1]] if n[-2:] in ("_P", "_N") else None


def runs(samples):
    """Join neighboring (position, length, value) samples into (length, first position, last position, values), longest first."""
    out = []
    for p, d, v in samples:
        if out and math.dist(out[-1][2], p) < MM(0.5):
            out[-1] = (out[-1][0] + d, out[-1][1], p, out[-1][3] + [v])
        else:
            out.append((d, p, p, [v]))
    return sorted(out, key=lambda o: -o[0])


def cmd_plane(path, *names):
    b = pcbnew.LoadBoard(path)
    by = collections.defaultdict(list)
    for t in b.GetTracks():
        if t.GetClass() != "PCB_VIA":
            by[t.GetNetname()].append(t)
    nets = b.GetNetsByName()
    everything = {n.GetNetname() for n in nets.values()}
    if names:  # by the last part of the name, because Git Bash turns a leading / into a Windows path
        wanted = {n.split("/")[-1] for n in names}
        for n in wanted - {n.split("/")[-1] for n in everything}:
            print("no net", n)
        names = sorted(n for n in everything if n.split("/")[-1] in wanted)
    else:
        names = sorted(n for n in everything if n and (mate(n) in everything or nets[n].GetNetClassName() not in ("Default", "")))
    stack = [l for l in b.GetEnabledLayers().CuStack()]
    pours = [z for z in b.Zones() if not z.GetIsRuleArea()]
    if not names:
        print("no pairs, and no net in a net class of its own")
    for name in names:
        cls = nets[name].GetNetClassSlow()
        print(f"\n{name} | class {nets[name].GetNetClassName()}" + ("" if by[name] else " | NO TRACKS"))
        for l in sorted({t.GetLayer() for t in by[name]}, key=stack.index):
            i = stack.index(l)
            below = stack[i + 1] if i < len(stack) / 2 else stack[i - 1]
            over, holes = collections.Counter(), []
            for t in (t for t in by[name] if t.GetLayer() == l):
                pts = list(points(t))
                d = mm(t.GetLength()) / len(pts)
                for (x, y), a in pts:
                    here = set()
                    for side in (-0.5, 0, 0.5):  # both edges and the middle of the trace
                        q = pcbnew.VECTOR2I(int(x - math.sin(a) * side * t.GetWidth()), int(y + math.cos(a) * side * t.GetWidth()))
                        here.add(next((z.GetNetname() for z in pours if z.IsOnLayer(below) and z.GetFilledPolysList(below).Contains(q)), None))
                    if None in here:
                        over["nothing"] += d
                        holes.append(((x, y), d, None))
                    else:
                        over[" and ".join(sorted(here))] += d
            print(f"  {b.GetLayerName(l)}, {sum(over.values()):.2f} mm, over {b.GetLayerName(below)}: " + ", ".join(f"{n} {d:.2f} mm" for n, d in over.most_common()))
            for d, p, q, _ in runs(holes)[:8]:
                print(f"    no copper under {d:.2f} mm of it, {mm(p[0]):.2f},{mm(p[1]):.2f} to {mm(q[0]):.2f},{mm(q[1]):.2f}")
            other = [t for t in by.get(mate(name) or "", []) if t.GetLayer() == l]
            if other and name[-1] in "+P":
                want, seen, off = mm(cls.GetDiffPairGap()), collections.Counter(), []
                for t in (t for t in by[name] if t.GetLayer() == l):
                    pts = list(points(t))
                    d = mm(t.GetLength()) / len(pts)
                    for (x, y), _ in pts:
                        g = min(gap(o.GetEffectiveShape(l), pcbnew.SHAPE_CIRCLE(pcbnew.VECTOR2I(int(x), int(y)), t.GetWidth() // 2), 5) for o in other)
                        if abs(g - want) < 0.015:
                            seen["on"] += d
                        else:
                            seen["off"] += d
                            off.append(((x, y), d, g))
                print(f"    gap to {mate(name)}: {seen['on']:.2f} mm at the class gap of {want:g}, {seen['off']:.2f} mm not")
                for d, p, q, g in runs(off)[:6]:
                    print(f"      gap {min(g):.2f} to {max(g):.2f} for {d:.2f} mm, {mm(p[0]):.2f},{mm(p[1]):.2f} to {mm(q[0]):.2f},{mm(q[1]):.2f}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    cmds = {k[4:]: f for k, f in globals().items() if k.startswith("cmd_")}
    if len(sys.argv) < 3 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    cmds[sys.argv[1]](*sys.argv[2:])
