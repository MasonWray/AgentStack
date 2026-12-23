"""KiCad schematic helpers for the kicad-schematic skill. Plain Python 3; only shots and pages need a package, pymupdf.

  python sch.py COMMAND ...

  find WORD...                  datasheets, symbols and footprints whose name contains every word, EDA repo first
  sym LIB:NAME                  a symbol's default fields and pins: number, name, type, position
  fp LIB:NAME                   a footprint's mounting type, pads and 3D model
  pages PDF OUTDIR N...         datasheet pages as PNGs, to read figures and tables that text extraction garbles
  new TEMPLATE FOLDER           make a project from an EDA template; the folder's name becomes the project's name
  check SCH                     ERC, plus what ERC misses: fields, DNP, footprints, pin-to-pad match, 3D models, text collisions
  nets SCH [EXPECT]             list nets, or compare them with a file of "NAME: R1.1 U1.3" lines
  diff OLD NEW                  what changed between two schematics: parts, fields and nets
  bom SCH                       parts grouped by value and part number, with DNP ones apart
  shots SCH OUTDIR [ZOOM]       a PNG of every sheet (ZOOM 2 by default; more to read small text)
  install NEW REPO [BASE]       copy NEW over REPO, only if REPO is absent or still matches BASE

SCH is always the root schematic. A sheet script imports Project. Coordinates are mm, x right, y DOWN, on the
1.27 mm grid. Symbols keep the same ID when the script reruns, so a board stays linked to them.
"""
import atexit, collections, filecmp, functools, glob, json, math, os, re, shutil, subprocess, sys, tempfile, uuid

GRID = 1.27
VERSION = max((os.path.basename(p) for p in glob.glob("C:/Program Files/KiCad/*") if re.fullmatch(r"[\d.]+", os.path.basename(p))), key=float)
SHARE, CLI = f"C:/Program Files/KiCad/{VERSION}/share/kicad", f"C:/Program Files/KiCad/{VERSION}/bin/kicad-cli.exe"
CONFIG = f"{os.environ.get('APPDATA', '')}/kicad/{VERSION}"
NS = uuid.UUID("6f1d2c4e-8a3b-4c55-9e21-3b7a5c0d4e10")


# ---------------------------------------------------------------- s-expressions
def span_end(s, i):
    """Index just past the parenthesis that closes the one at s[i]."""
    depth, quoted = 0, False
    while True:
        c = s[i]
        if quoted:
            if c == "\\":
                i += 1
            elif c == '"':
                quoted = False
        elif c == '"':
            quoted = True
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if not depth:
                return i + 1
        i += 1


def parse(s):
    """Nested lists of strings."""
    stack = [[]]
    for m in re.finditer(r'"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)', s):
        if m[2] == "(":
            stack.append([])
        elif m[2] == ")":
            done = stack.pop()
            stack[-1].append(done)
        else:
            stack[-1].append(m[3] if m[3] is not None else re.sub(r"\\(.)", lambda e: "\n" if e[1] == "n" else e[1], m[1]))
    return stack[0][0]


def kids(node, name):
    return [c for c in node if isinstance(c, list) and c and c[0] == name]


def kid(node, name):
    return next(iter(kids(node, name)), None)


def children(block):
    """Text of each item directly inside a block."""
    out = []
    i = re.match(r'\(\w+\s+"(?:[^"\\]|\\.)*"', block).end()  # past the block's own name, which may hold parentheses
    while (j := block.find("(", i)) != -1:
        i = span_end(block, j)
        out.append(block[j:i])
    return out


def quote(s):
    return '"' + str(s).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'


# ---------------------------------------------------------------- libraries
@functools.lru_cache(None)
def variables():
    n = VERSION.split(".")[0]
    v = {f"KICAD{n}_SYMBOL_DIR": SHARE + "/symbols", f"KICAD{n}_FOOTPRINT_DIR": SHARE + "/footprints", f"KICAD{n}_3DMODEL_DIR": SHARE + "/3dmodels"}
    v |= json.load(open(CONFIG + "/kicad_common.json", encoding="utf8"))["environment"]["vars"] or {}
    return v | {k: os.environ[k] for k in v if k in os.environ}


def expand(uri):
    return re.sub(r"\$\{(\w+)\}", lambda m: variables().get(m[1], m[0]), uri).replace("\\", "/")


def eda():
    return expand("${ES_EDA_DIR}")


@functools.lru_cache(None)
def libraries(kind):
    """Library nickname -> path, from KiCad's own global table. kind is sym or fp."""
    out = {}

    def walk(path):
        for lib in kids(parse(open(path, encoding="utf8").read()), "lib"):
            name, typ, uri = (kid(lib, k)[1] for k in ("name", "type", "uri"))
            if typ == "Table":
                walk(expand(uri))
            else:
                out[name] = expand(uri)
    walk(f"{CONFIG}/{kind}-lib-table")
    return out


@functools.lru_cache(None)
def library_text(nick):
    if nick not in libraries("sym"):
        sys.exit(f"no symbol library {nick!r}")
    return open(libraries("sym")[nick], encoding="utf8").read()


@functools.lru_cache(None)
def symbol_block(lib_id):
    """A symbol's text, with a derived symbol merged into its parent as KiCad does when it places one."""
    nick, name = lib_id.split(":", 1)
    text = library_text(nick)
    m = re.search(r"\(symbol " + re.escape(quote(name)) + r"(?=[\s)])", text)
    if not m:
        sys.exit(f"no symbol {lib_id!r}")
    block = text[m.start():span_end(text, m.start())]
    ext = re.search(r'\(extends "((?:[^"\\]|\\.)*)"\)', block)
    if not ext:
        return block
    prop_name = lambda c: re.match(r'\(property (?:private )?("(?:[^"\\]|\\.)*")', c)[1]
    own = {prop_name(c): c for c in children(block) if c.startswith("(property")}
    out = []
    for c in children(symbol_block(f"{nick}:{ext[1]}")):
        if c.startswith("(property"):
            c = own.pop(prop_name(c), c)
        elif c.startswith("(symbol"):
            out += own.values()
            own = {}
            c = c.replace(f'(symbol "{ext[1]}_', f'(symbol "{name}_', 1)
        out.append(c)
    return f"(symbol {quote(name)}\n\t\t" + "\n\t\t".join(out) + "\n\t)"


Pin = collections.namedtuple("Pin", "number name type x y angle unit hidden")


@functools.lru_cache(None)
def symbol(lib_id):
    """(default fields {name: (text, x, y)}, [Pin], unit count). Library coordinates have y UP."""
    node = parse(symbol_block(lib_id))
    fields = {p[1]: (p[2], *map(float, kid(p, "at")[1:3])) for p in kids(node, "property")}
    pins, units = [], 1
    for sub in kids(node, "symbol"):
        unit, style = map(int, sub[1].rsplit("_", 2)[1:])
        units = max(units, unit)
        if style > 1:
            continue
        for p in kids(sub, "pin"):
            hide = kid(p, "hide")
            pins.append(Pin(kid(p, "number")[1], kid(p, "name")[1], p[1], *map(float, kid(p, "at")[1:4]), unit, "hide" in p or bool(hide and hide[1] == "yes")))
    return fields, pins, units


@functools.lru_cache(None)
def body(lib_id, unit):
    """(x0, y0, x1, y1) around a symbol's drawing without its pins, or None. Library coordinates."""
    pts = []
    for sub in kids(parse(symbol_block(lib_id)), "symbol"):
        if int(sub[1].rsplit("_", 2)[1]) not in (0, unit) or int(sub[1].rsplit("_", 1)[1]) > 1:
            continue
        for g in sub[2:]:
            pts += [tuple(map(float, q[1:3])) for part in [g, *kids(g, "pts")] for key in ("xy", "start", "mid", "end") for q in kids(part, key) if g[0] != "pin"]
            if g[0] == "circle":
                cx, cy, r = *map(float, kid(g, "center")[1:3]), float(kid(g, "radius")[1])
                pts += [(cx - r, cy - r), (cx + r, cy + r)]
    return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)) if pts else None


Footprint = collections.namedtuple("Footprint", "attr pads models")


@functools.lru_cache(None)
def footprint(fp_id):
    """None if the library has no such footprint."""
    nick, _, name = fp_id.partition(":")
    path = f"{libraries('fp').get(nick, '')}/{name}.kicad_mod"
    if not os.path.exists(path):
        return None
    node = parse(open(path, encoding="utf8").read())
    pads = [(p[1], p[2], *map(float, kid(p, "at")[1:3]), *map(float, kid(p, "size")[1:3])) for p in kids(node, "pad")]
    return Footprint(tuple((kid(node, "attr") or [""])[1:]), pads, [expand(m[1]) for m in kids(node, "model")])


# ---------------------------------------------------------------- writing sheets
def num(v):
    return f"{round(v, 4) + 0:.4f}".rstrip("0").rstrip(".").replace("-0.0000", "0") or "0"


def turn(x, y, rot, mirror):
    """Library point (y up) to an offset on the sheet (y down)."""
    a = math.radians(rot)
    x, y = x * math.cos(a) - y * math.sin(a), -(x * math.sin(a) + y * math.cos(a))
    return round(-x if mirror == "y" else x, 4), round(-y if mirror == "x" else y, 4)


def effects(justify=""):
    return "(effects (font (size 1.27 1.27))" + (f" (justify {justify})" if justify else "") + ")"


class Part(dict):
    """Pin number, or pin name where only one pin has it -> (x, y) on the sheet."""


class Project:
    """One schematic: p = Project("Name", "2026-12-17"); draw on p.root; p.save(folder)."""

    def __init__(self, name, date, paper="A4", title=None):
        self.name, self.date, self.sheets, self.power_count = name, date, [], collections.Counter()
        self.root = Sheet(self, name + ".kicad_sch", title or name, paper, None)

    def save(self, folder):
        os.makedirs(folder, exist_ok=True)
        for s in self.sheets:
            with open(os.path.join(folder, s.file), "w", encoding="utf8", newline="\n") as f:
                f.write(s.render())
            print("wrote", s.file)


class Sheet:
    SIDES = {"right": ((2.54, -1.27), (2.54, 1.27), "left"), "left": ((-2.54, -1.27), (-2.54, 1.27), "right"),
             "top": ((0, -5.08), (0, -2.54), ""), "bottom": ((0, 2.54), (0, 5.08), ""), "split": ((0, -2.54), (0, 2.54), "")}

    def __init__(self, project, file, title, paper, path):
        self.p, self.file, self.title, self.paper = project, file, title, paper
        self.n, self.libs, self.items, self.wires, self.ends = 0, [], [], [], []
        self.uuid = self.uid("sheet", file)
        self.path = path or f"/{self.uuid}"
        project.sheets.append(self)

    def uid(self, *key):
        if not key:
            self.n += 1
            key = (self.file, self.n)
        return str(uuid.uuid5(NS, "/".join(map(str, (self.p.name, *key)))))

    def at(self, x, y):
        for c in (x, y):
            assert abs(c / GRID - round(c / GRID)) < 1e-3, f"{self.file}: ({x}, {y}) is off the 1.27 mm grid"
        return f"{num(x)} {num(y)}"

    def prop(self, name, value, x, y, angle=0, justify="", hide=False):
        return (f"\t\t(property {quote(name)} {quote(value)} (at {num(x)} {num(y)} {num(angle)})" + (" (hide yes)" if hide else "")
                + f" (show_name no) (do_not_autoplace no) {effects(justify)})")

    def symbol(self, lib_id, ref, value=None, x=0, y=0, rot=0, side=None, mirror=None, unit=1, footprint_id=None, fields=None, dnp=None,
               ref_at=None, val_at=None, hide_ref=False, virtual=False):
        """Place a symbol and return its pins. Footprint, datasheet and description default to the library's.

        side puts reference and value beside the part: right, left, top, bottom, or split (above and below).
        Without it they go where the library has them. ref_at and val_at move one, as (dx, dy).
        dnp defaults to yes for a through-hole footprint, since those are soldered by hand."""
        defaults, pins, _ = symbol(lib_id)
        if lib_id not in self.libs:
            self.libs.append(lib_id)
        get = lambda k: defaults.get(k, ("", 0, 0))[0]
        fp_id = get("Footprint") if footprint_id is None else footprint_id
        if dnp is None:
            fp = footprint(fp_id) if fp_id else None
            dnp = bool(fp and "through_hole" in fp.attr)
        justify, spots = "", [turn(*defaults[k][1:], rot, mirror) for k in ("Reference", "Value")]
        if side:
            *spots, justify = self.SIDES[side]
        spots = [ref_at or spots[0], val_at or spots[1]]
        # KiCad turns and mirrors text along with its symbol. Undo that, so it reads left to right on the side asked for.
        angle = 90 if rot in (90, 270) else 0
        if justify and (rot in (90, 180)) != (mirror == "y"):
            justify = {"left": "right", "right": "left"}[justify]
        yes = lambda b: "yes" if b else "no"
        out = [f"\t(symbol (lib_id {quote(lib_id)}) (at {self.at(x, y)} {num(rot)})" + (f" (mirror {mirror})" if mirror else "") + f" (unit {unit}) (body_style 1)",
               f"\t\t(exclude_from_sim no) (in_bom {yes(not virtual)}) (on_board {yes(not virtual)}) (in_pos_files yes) (dnp {yes(dnp)})",
               f"\t\t(uuid {quote(self.uid('symbol', ref, unit))})",
               self.prop("Reference", ref, x + spots[0][0], y + spots[0][1], angle, justify, hide_ref),
               self.prop("Value", get("Value") if value is None else value, x + spots[1][0], y + spots[1][1], angle, justify)]
        extra = {"Footprint": fp_id, "Datasheet": get("Datasheet"), "Description": get("Description")} | (fields or {})
        out += [self.prop(k, v, x, y, hide=True) for k, v in extra.items()]
        pins = [p for p in pins if p.unit in (0, unit)]
        part, names = Part(), collections.Counter(p.name for p in pins)
        for p in pins:
            out.append(f"\t\t(pin {quote(p.number)} (uuid {quote(self.uid('pin', ref, p.number))}))")
            dx, dy = turn(p.x, p.y, rot, mirror)
            part[p.number] = (round(x + dx, 4), round(y + dy, 4))
        for p in pins:
            if names[p.name] == 1:
                part.setdefault(p.name, part[p.number])
        self.ends += {part[p.number] for p in pins}
        out.append(f"\t\t(instances (project {quote(self.p.name)} (path {quote(self.path)} (reference {quote(ref)}) (unit {unit}))))\n\t)")
        self.items.append("\n".join(out))
        return part

    def power(self, name, xy, rot=0):
        """A power symbol. A rail KiCad has no symbol for, such as +5VSB, gets the +5V arrow with its Value, and so its net, changed.
        For ground use gnd(). PWR_FLAG marks a rail that only a connector feeds."""
        kind = "#FLG" if name == "PWR_FLAG" else "#PWR"
        self.p.power_count[kind] += 1
        shape = "Earth" if name == "GND" else name if f'(symbol {quote(name)}' in library_text("power") else "+5V"
        self.symbol(f"power:{shape}", f"{kind}{self.p.power_count[kind]:03d}", name, *xy, rot=rot, hide_ref=True, virtual=True, dnp=False)

    def gnd(self, xy, rot=0):
        """Mason's ground: the Earth symbol with its Value, and so its net, set to GND."""
        self.power("GND", xy, rot)

    def wire(self, *pts):
        for a, b in zip(pts, pts[1:]):
            assert abs(a[0] - b[0]) < 1e-3 or abs(a[1] - b[1]) < 1e-3, f"{self.file}: {a} to {b} is diagonal"
            self.at(*a), self.at(*b)
            if math.dist(a, b) > 1e-3:
                self.wires.append((a, b))

    def net(self, xy, name, way, length=0, net_class=None):
        """A stub from a pin with the label lying along it, read back toward the pin. way: left, right, up, down.
        The stub grows to hold the text; pass a length to line up a column of them.
        net_class puts the net in a class from the .kicad_pro, such as "90R Diff"."""
        length = max(length, math.ceil((len(name) * 1.2 + 0.6) / 2.54) * 2.54)
        dx, dy, angle, just = {"left": (-1, 0, 0, "left"), "right": (1, 0, 180, "right"), "up": (0, -1, 270, "right"), "down": (0, 1, 90, "left")}[way]
        end = (round(xy[0] + dx * length, 4), round(xy[1] + dy * length, 4))
        self.wire(xy, end)
        self.items.append(f"\t(label {quote(name)} (at {self.at(*end)} {angle}) {effects(just + ' bottom')} (uuid {quote(self.uid())})"
                          + ("\n" + self.prop("Net Class", net_class, *end, hide=True) if net_class else "") + ")")
        return end

    def port(self, xy, name, shape, way):
        """Hierarchical label at a wire's end, pointing out of the sheet. shape: input, output, bidirectional, passive."""
        angle, just = {"right": (0, "left"), "up": (90, "left"), "left": (180, "right"), "down": (270, "right")}[way]
        self.ends.append(xy)
        self.items.append(f"\t(hierarchical_label {quote(name)} (shape {shape}) (at {self.at(*xy)} {angle}) {effects(just)} (uuid {quote(self.uid())}))")

    def nc(self, *pins):
        for xy in pins:
            self.items.append(f"\t(no_connect (at {self.at(*xy)}) (uuid {quote(self.uid())}))")

    def text(self, s, x, y):
        """A short note. Calculations and reasons belong in the README."""
        self.items.append(f"\t(text {quote(s)} (exclude_from_sim no) (at {num(x)} {num(y)} 0) {effects('left top')} (uuid {quote(self.uid())}))")

    def sheet(self, name, x, y, width, left=(), right=(), title=None, paper="A4"):
        """Add a sub-sheet block. left and right list its pins as "NAME:shape", 5.08 mm apart from the top.
        Returns (the new Sheet, its block's pins). Give the new sheet a port() for each pin."""
        block, height = self.uid("block", name), 5.08 * (max(len(left), len(right)) + 1)
        sub = Sheet(self.p, name + ".kicad_sch", title or name, paper, f"{self.path}/{block}")
        out = [f"\t(sheet (at {self.at(x, y)}) (size {num(width)} {num(height)}) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no)",
               f"\t\t(stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0.0000)) (uuid {quote(block)})",
               self.prop("Sheetname", name, x, y - 0.7, justify="left bottom"), self.prop("Sheetfile", sub.file, x, y + height + 0.6, justify="left top")]
        pins = Part()
        for names, px, angle, just in ((left, x, 180, "left"), (right, x + width, 0, "right")):
            for i, spec in enumerate(names):
                pin, shape = spec.rsplit(":", 1)
                pins[pin] = xy = (round(px, 4), round(y + 5.08 * (i + 1), 4))
                self.ends.append(xy)
                out.append(f"\t\t(pin {quote(pin)} {shape} (at {self.at(*xy)} {angle}) (uuid {quote(self.uid('sheetpin', name, pin))}) {effects(just)})")
        out.append(f"\t\t(instances (project {quote(self.p.name)} (path {quote(self.path)} (page {quote(len(self.p.sheets))}))))\n\t)")
        self.items.append("\n".join(out))
        return sub, pins

    def joined(self):
        """Wires split where something joins them, and the junction dots KiCad would draw there."""
        on = lambda p, a, b: min(a[0], b[0]) - 1e-3 < p[0] < max(a[0], b[0]) + 1e-3 and min(a[1], b[1]) - 1e-3 < p[1] < max(a[1], b[1]) + 1e-3
        key = lambda p: (round(p[0], 3), round(p[1], 3))
        points = {key(p): p for w in self.wires for p in w} | {key(p): p for p in self.ends}
        arms, pieces = collections.Counter(map(key, self.ends)), []
        for a, b in self.wires:
            cuts = sorted((p for p in points.values() if on(p, a, b)), key=lambda p: math.dist(a, p))
            for c, d in zip(cuts, cuts[1:]):
                pieces.append((c, d))
                arms[key(c)] += 1
                arms[key(d)] += 1
        return pieces, [points[k] for k, n in arms.items() if n > 2]

    def render(self):
        wires, dots = self.joined()
        out = [f'(kicad_sch (version 20260306) (generator "eeschema") (generator_version "10.0") (uuid {quote(self.uuid)}) (paper {quote(self.paper)})',
               f"\t(title_block (title {quote(self.title)}) (date {quote(self.p.date)}))", "\t(lib_symbols"]
        out += [symbol_block(l).replace(f"(symbol {quote(l.split(':', 1)[1])}", f"(symbol {quote(l)}", 1) for l in self.libs]
        out.append("\t)")
        out += [f"\t(junction (at {num(x)} {num(y)}) (diameter 0) (color 0 0 0 0) (uuid {quote(self.uid('dot', self.file, x, y))}))" for x, y in dots]
        out += [f"\t(wire (pts (xy {num(a[0])} {num(a[1])}) (xy {num(b[0])} {num(b[1])})) (stroke (width 0) (type default)) (uuid {quote(self.uid('wire', self.file, a, b))}))" for a, b in wires]
        out += self.items
        if self is self.p.root:
            out.append('\t(sheet_instances (path "/" (page "1")))')
        return "\n".join(out + ["\t(embedded_fonts no)", ")"]) + "\n"


# ---------------------------------------------------------------- reading schematics
def private_config():
    """kicad-cli saves KiCad's settings when it exits, and writes defaults over a kicad_common.json it could not read.
    Give it a copy to use, so it never touches the user's own. The copy is removed when this script exits."""
    if "KICAD_CONFIG_HOME" in os.environ:
        return
    home = tempfile.mkdtemp(prefix="kicad-config-")
    atexit.register(shutil.rmtree, home, ignore_errors=True)
    if os.path.isdir(CONFIG):
        shutil.copytree(CONFIG, f"{home}/{VERSION}", ignore=shutil.ignore_patterns("*.bak", "*.tmp"))
    os.environ["KICAD_CONFIG_HOME"] = home


def cli(*args):
    private_config()
    r = subprocess.run([CLI, *args], capture_output=True, text=True, encoding="utf8")
    if r.returncode:
        sys.exit(r.stdout + r.stderr)


Comp = collections.namedtuple("Comp", "value footprint fields dnp")


def netlist(sch):
    """({ref: Comp}, {net: pins}) from KiCad's own netlist export."""
    with tempfile.TemporaryDirectory() as tmp:
        cli("sch", "export", "netlist", "-o", tmp + "/n.net", sch)
        node = parse(open(tmp + "/n.net", encoding="utf8").read())
    comps = {}
    for c in kids(kid(node, "components"), "comp"):
        fields = {kid(f, "name")[1]: (f[2] if len(f) > 2 else "") for f in kids(kid(c, "fields") or [], "field")}
        comps[kid(c, "ref")[1]] = Comp(kid(c, "value")[1], (kid(c, "footprint") or ["", ""])[1], fields, any(kid(p, "name")[1] == "dnp" for p in kids(c, "property")))
    nets = {kid(n, "name")[1]: sorted((f"{kid(x, 'ref')[1]}.{kid(x, 'pin')[1]}" for x in kids(n, "node")), key=natural) for n in kids(kid(node, "nets"), "net")}
    return comps, nets


def sheets(sch):
    """[(name of its exported SVG, parsed sheet)] for the root and every sub-sheet."""
    out = []

    def walk(path, name):
        node = parse(open(path, encoding="utf8").read())
        out.append((name, node))
        for s in kids(node, "sheet"):
            f = {p[1]: p[2] for p in kids(s, "property")}
            walk(os.path.join(os.path.dirname(path), f["Sheetfile"]), f"{name}-{f['Sheetname']}")
    walk(sch, os.path.splitext(os.path.basename(sch))[0])
    return out


def collisions(sch):
    """Text that overlaps other text, a wire or a part, measured from KiCad's own SVG export."""
    hit = lambda a, b: a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]
    with tempfile.TemporaryDirectory() as tmp:
        cli("sch", "export", "svg", "--exclude-drawing-sheet", "-o", tmp, sch)
        for name, node in sheets(sch):
            boxes = {}  # keyed, because KiCad exports most text twice
            for m in re.finditer(r'(?:<g transform="rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)">\s*)?<text ([^>]*)>([^<]*)</text>', open(f"{tmp}/{name}.svg", encoding="utf8").read()):
                a = dict(re.findall(r'([\w-]+)="([^"]*)"', m[4]))
                x, y, w, h = (float(a[k]) for k in ("x", "y", "textLength", "font-size"))
                x -= {"start": 0, "middle": w / 2, "end": w}[a.get("text-anchor", "start")]
                c = [(x, y - h * 0.75), (x + w, y)]
                if m[1]:
                    r, ox, oy = math.radians(float(m[1])), float(m[2]), float(m[3])
                    c = [(ox + (u - ox) * math.cos(r) - (v - oy) * math.sin(r), oy + (u - ox) * math.sin(r) + (v - oy) * math.cos(r)) for u, v in c]
                xs, ys = sorted(p[0] for p in c), sorted(p[1] for p in c)
                boxes[tuple(round(v, 1) for v in xs + ys), m[5]] = (xs[0] + 0.15, ys[0] + 0.15, xs[1] - 0.15, ys[1] - 0.15, m[5])
            boxes = list(boxes.values())
            lines = []
            for w in kids(node, "wire"):
                (x0, y0), (x1, y1) = (map(float, q[1:3]) for q in kids(kid(w, "pts"), "xy"))
                lines.append((min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))
            bodies, words = [], {l[1] for k in ("label", "hierarchical_label", "text") for l in kids(node, k)}
            for p in kids(node, "symbol"):
                lib_id, f = kid(p, "lib_id")[1], {q[1]: q[2] for q in kids(p, "property")}
                x, y, rot = map(float, kid(p, "at")[1:4])
                if lib_id.startswith("power:"):
                    continue
                words |= {f["Reference"], f["Value"]}
                if b := body(lib_id, int(kid(p, "unit")[1])):
                    c = [turn(*q, rot, (kid(p, "mirror") or [0, None])[1]) for q in (b[:2], b[2:])]
                    xs, ys = sorted(q[0] + x for q in c), sorted(q[1] + y for q in c)
                    bodies.append(((xs[0], ys[0], xs[1], ys[1]), f["Reference"], {q.name for q in symbol(lib_id)[1]}))
            for i, a in enumerate(boxes):
                for b, ref, pin_names in bodies if a[4] in words else ():
                    if hit(a, b) and a[4] not in pin_names:
                        yield f"{name}: {a[4]!r} is drawn over {ref} at {a[0]:.1f}, {a[1]:.1f}"
                for b in boxes[i + 1:]:
                    if hit((a[0] - 0.5, a[1] - 0.5, a[2] + 0.5, a[3] + 0.5), b):  # less than 0.2 mm apart, given the 0.15 mm trim on each
                        yield f"{name}: {a[4]!r} touches {b[4]!r} at {a[0]:.1f}, {a[1]:.1f}"
                if any(hit(a, l) for l in lines):
                    yield f"{name}: a wire runs through {a[4]!r} at {a[0]:.1f}, {a[1]:.1f}"


def natural(ref):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", ref)]


def refs(names):
    return ", ".join(sorted(names, key=natural))


# ---------------------------------------------------------------- commands
def cmd_find(*words):
    has = lambda s: all(w.lower() in s.lower() for w in words)
    for p in sorted(glob.glob(eda() + "/**/*.pdf", recursive=True)):
        if has(os.path.basename(p)):
            print("datasheet", p.replace("\\", "/"))
    for kind, label in (("sym", "symbol"), ("fp", "footprint")):
        found = []
        for nick, path in sorted(libraries(kind).items(), key=lambda item: not item[1].startswith(eda())):
            if not os.path.exists(path):
                continue
            if kind == "fp":
                names = [f[:-10] for f in os.listdir(path) if f.endswith(".kicad_mod")]
            else:
                names = re.findall(r'\(symbol "((?:[^"\\]|\\.)*)"', open(path, encoding="utf8").read())
                names = [n for n in names if not re.search(r"_\d+_\d+$", n)]
            found += [f"{label} {nick}:{n}" for n in names if has(n)]
        print("\n".join(found[:40]) or f"no {label}")
        if len(found) > 40:
            print(f"... and {len(found) - 40} more {label}s; add a word")


def cmd_sym(lib_id):
    fields, pins, units = symbol(lib_id)
    for k, (v, *_) in fields.items():
        if v and not k.startswith("ki_"):
            print(f"{k}: {v}")
    print(f"{len(pins)} pins, {units} unit(s). x, y are where a wire attaches, relative to the symbol, y down, unrotated:")
    side = {0: "left", 180: "right", 90: "bottom", 270: "top"}
    for p in sorted(pins, key=lambda p: (p.unit, p.angle, -p.y, p.x)):
        print(f"  {p.number:>4} {p.name:24} {p.type:15} {side.get(p.angle, p.angle):6} ({p.x:g}, {0 - p.y:g})" + (f" unit {p.unit}" if units > 1 else "") + (" hidden" if p.hidden else ""))


def cmd_fp(fp_id):
    f = footprint(fp_id)
    if not f:
        sys.exit(f"no footprint {fp_id!r}")
    print(" ".join(f.attr) or "no mounting type set")
    for n, kind, x, y, w, h in f.pads:
        print(f"  {n or '(hole)':>6} {kind:15} ({x:g}, {y:g}) {w:g} x {h:g}")
    for m in f.models:
        print("3D model", m, "" if os.path.exists(m) else "MISSING")
    if not f.models:
        print("no 3D model")


def cmd_pages(pdf, outdir, *numbers):
    import pymupdf
    os.makedirs(outdir, exist_ok=True)
    doc = pymupdf.open(pdf)
    for n in numbers:
        png = os.path.join(outdir, f"{os.path.splitext(os.path.basename(pdf))[0]}-{n}.png")
        doc[int(n) - 1].get_pixmap(dpi=130).save(png)
        print(png)


def cmd_new(template, folder):
    src = template if os.path.isdir(template) else f"{eda()}/_templates/{template}"
    if not os.path.isdir(src):
        sys.exit(f"no template {template!r}. Choose from: " + ", ".join(sorted(os.path.basename(d) for d in glob.glob(eda() + "/_templates/*") if os.path.isdir(d))))
    name = os.path.basename(os.path.normpath(folder))
    if glob.glob(glob.escape(folder) + "/*.kicad_pro"):
        sys.exit(f"{folder} already has a project")
    os.makedirs(folder, exist_ok=True)
    for f in sorted(glob.glob(glob.escape(src) + "/*.kicad_*")):
        if not f.endswith(".kicad_prl"):
            ext = os.path.splitext(f)[1]
            shutil.copyfile(f, f"{folder}/{name}{ext}")
            print("made", name + ext)


def cmd_check(sch):
    with tempfile.TemporaryDirectory() as tmp:
        cli("sch", "erc", "--severity-all", "--format", "json", "-o", tmp + "/e.json", sch)
        erc = json.load(open(tmp + "/e.json", encoding="utf8"))
    found = [(v["severity"], v["type"], v["description"], "; ".join(i["description"] for i in v["items"])) for s in erc["sheets"] for v in s["violations"]]
    print(f"ERC: {len(found)} issues")
    for f in found:
        print("  " + " | ".join(f))
    comps, nets = netlist(sch)
    problems = collections.defaultdict(list)
    for net, pins in nets.items():
        if net.split("/")[-1] == "Earth":
            problems["on a net named Earth; set those symbols' Value to GND"] += pins
    for ref, c in comps.items():
        if "?" in ref:
            problems["not annotated"].append(ref)
        fp = c.footprint and footprint(c.footprint)
        bought = not (fp and "exclude_from_bom" in fp.attr)  # mounting holes, fiducials, logos and net ties are not
        if bought and "PinHeader" not in c.footprint:
            missing = [f for f in ("Manufacturer", "MPN") if not c.fields.get(f)]
            if missing:
                problems[f"no {' or '.join(missing)}"].append(ref)
            if not c.dnp and not c.fields.get("LCSC"):
                problems["no LCSC number, which only matters if JLC assembles the board"].append(ref)
        if not c.footprint:
            problems["no footprint"].append(ref)
            continue
        if not fp:
            problems[f"footprint not in any library, {c.footprint}"].append(ref)
            continue
        if bought and "through_hole" in fp.attr and not c.dnp:
            problems["through-hole but not marked DNP"].append(ref)
        if bought and not any(map(os.path.exists, fp.models)):
            problems[f"no 3D model, {c.footprint}"].append(ref)
        used = {p.split(".", 1)[1] for pins in nets.values() for p in pins if p.split(".", 1)[0] == ref}
        pads = {p[0] for p in fp.pads if p[0]}
        if used - pads:
            problems[f"symbol pins {refs(used - pads)} have no pad on {c.footprint}"].append(ref)
        if pads - used - {"MP"}:  # MP is KiCad's name for a connector's mounting pads, which symbols often leave out
            problems[f"pads {refs(pads - used - {'MP'})} of {c.footprint} have no symbol pin"].append(ref)
    for k, v in problems.items():
        print(f"{k}: {refs(v)}")
    hits = list(collisions(sch))
    print(f"text collisions: {len(hits)}")
    for h in hits[:40]:
        print(" ", h)
    print(f"{len(comps)} parts, {len(nets)} nets")


def cmd_nets(sch, expect=None):
    _, nets = netlist(sch)
    if not expect:
        for n, pins in sorted(nets.items()):
            print(f"{n}: {' '.join(pins)}")
        return
    want = {}
    for line in open(expect, encoding="utf8"):
        name, _, pins = line.split("#")[0].partition(":")
        if pins.strip():
            want[name.strip()] = set(pins.split())
    actual, bad = {n: set(p) for n, p in nets.items()}, 0
    drawn = set().union(*actual.values())
    for name, pins in want.items():
        got = [n for n in actual if actual[n] & pins]
        if len(got) == 1 and actual[got[0]] == pins:
            print(f"ok    {name}" + ("" if got[0].split("/")[-1] == name else f"  (drawn as {got[0]})"))
            continue
        bad += 1
        print(f"WRONG {name}")
        for n in got:
            print(f"   on {n}: {refs(actual[n] & pins)}" + (f" | not expected there: {refs(actual[n] - pins)}" if actual[n] - pins else ""))
        if pins - drawn:
            print("   no such pin:", refs(pins - drawn))
    wanted = set().union(*want.values())
    for n, pins in actual.items():
        if not pins & wanted and not n.startswith("unconnected-"):
            bad += 1
            print(f"NOT EXPECTED {n}: {refs(pins)}")
    print("left unconnected:", refs(p for n, ps in actual.items() if n.startswith("unconnected-") for p in ps) or "none")
    print(f"{bad} nets differ" if bad else "all nets match")
    sys.exit(bool(bad))


def cmd_diff(old, new):
    (a, na), (b, nb) = netlist(old), netlist(new)
    for ref in sorted(set(a) | set(b), key=natural):
        if ref not in a or ref not in b:
            print(ref, "added" if ref in b else "removed")
            continue
        for k in ("value", "footprint", "dnp"):
            if getattr(a[ref], k) != getattr(b[ref], k):
                print(f"{ref} {k}: {getattr(a[ref], k)} -> {getattr(b[ref], k)}")
        for f in sorted((set(a[ref].fields) | set(b[ref].fields)) - {"Footprint"}):
            if a[ref].fields.get(f) != b[ref].fields.get(f):
                print(f"{ref} {f}: {a[ref].fields.get(f)!r} -> {b[ref].fields.get(f)!r}")
    sa, sb = {tuple(v): k for k, v in na.items()}, {tuple(v): k for k, v in nb.items()}
    for pins in sorted(sa.keys() | sb.keys()):
        if pins not in sb:
            print(f"net gone: {sa[pins]}: {' '.join(pins)}")
        elif pins not in sa:
            print(f"net new: {sb[pins]}: {' '.join(pins)}")
        elif sa[pins] != sb[pins]:
            print(f"net renamed: {sa[pins]} -> {sb[pins]}")
    print("compared", len(b), "parts and", len(nb), "nets")


def cmd_bom(sch):
    groups = collections.defaultdict(list)
    for ref, c in netlist(sch)[0].items():
        groups[c.dnp, c.value, c.footprint.split(":")[-1], *(c.fields.get(f, "") for f in ("Manufacturer", "MPN", "LCSC"))].append(ref)
    for dnp, title in ((False, "Assembled:"), (True, "DNP, soldered by hand:")):
        print(title)
        for k, r in sorted(((k, r) for k, r in groups.items() if k[0] == dnp), key=lambda g: natural(refs(g[1]))):
            print(f"  {len(r)} x {refs(r)} | " + " | ".join(x or "-" for x in k[1:]))


def cmd_shots(sch, outdir, zoom="2"):
    import pymupdf
    os.makedirs(outdir, exist_ok=True)
    cli("sch", "export", "svg", "-o", outdir, sch)
    for name, _ in sheets(sch):
        png = os.path.join(outdir, name + ".png")
        pymupdf.open(png[:-3] + "svg")[0].get_pixmap(matrix=pymupdf.Matrix(float(zoom), float(zoom))).save(png)
        print(png)


def cmd_install(new, repo, base=None):
    if os.path.exists(repo) and not (base and filecmp.cmp(repo, base, shallow=False)):
        sys.exit("STOP: " + ("the repo file changed since your base copy. Take a fresh copy and make the change again on it." if base else "the repo file exists. Pass the base copy you started from."))
    shutil.copyfile(new, repo)
    open_in_kicad = glob.glob(glob.escape(os.path.dirname(os.path.abspath(repo))) + "/~*.lck")
    print("installed" + (". KiCad has this project open: the user must reopen it before saving" if open_in_kicad else ""))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8")
    cmds = {k[4:]: f for k, f in globals().items() if k.startswith("cmd_")}
    if len(sys.argv) < 3 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    cmds[sys.argv[1]](*sys.argv[2:])
