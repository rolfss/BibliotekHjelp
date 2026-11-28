"""Optisk test av appens faktiske QR-bilder. Krever Node, Inkscape, Pillow og ZBar.

Kjør «python3 tests/decode_qr.py» fra en valgfri mappe.
"""
import ctypes as C
import ctypes.util
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "https://bibliotekhjelp.example.invalid"
seed = json.loads((ROOT / "src/seed.json").read_text())
library = seed["libraries"][0]
base = "/l/" + library["id"]
paths = ["/", base, base + "/c/" + library["categories"][0]["id"],
         base + "/g/" + library["guides"][0]["id"], "/l/" + "a"*80 + "/g/" + "b"*120]
source = """
import {qrResponse} from './src/qr.js';
const {origin,paths}=JSON.parse(process.argv[1]);
const svgs=[];
for(const path of paths) {
  const req=new Request(origin+'/qr.svg?path='+encodeURIComponent(path));
  const result=qrResponse(req, {PUBLIC_ORIGIN:origin});
  if(result.status!==200) throw Error('Unexpected status '+result.status);
  svgs.push(await result.text());
}
console.log(JSON.stringify(svgs));
"""
images = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", source, json.dumps({"origin": ORIGIN, "paths": paths})], cwd=ROOT))
zbar = C.CDLL(ctypes.util.find_library("zbar") or "libzbar.so.0")

def binding(name, result, *args):
    fn = getattr(zbar, "zbar_" + name)
    fn.restype = result
    fn.argtypes = args
    return fn

ptr, ui, ul = C.c_void_p, C.c_uint, C.c_ulong
make_scanner = binding("image_scanner_create", ptr)
free_scanner = binding("image_scanner_destroy", None, ptr)
make_image = binding("image_create", ptr)
free_image = binding("image_destroy", None, ptr)
set_format = binding("image_set_format", None, ptr, ul)
set_size = binding("image_set_size", None, ptr, ui, ui)
set_data = binding("image_set_data", None, ptr, ptr, ul, ptr)
scan = binding("scan_image", C.c_int, ptr, ptr)
first = binding("image_first_symbol", ptr, ptr)
data = binding("symbol_get_data", C.c_char_p, ptr)

def decode(svg, width):
    png = subprocess.check_output(["inkscape", "--pipe", "--export-type=png", "--export-filename=-",
        "--export-width=" + str(width)], input=svg.encode(), stderr=subprocess.DEVNULL)
    pixels = Image.open(BytesIO(png)).convert("L")
    gray = C.create_string_buffer(pixels.tobytes())
    scanner, image = make_scanner(), make_image()
    try:
        set_format(image, int.from_bytes(b"Y800", "little"))
        set_size(image, *pixels.size)
        set_data(image, C.cast(gray, ptr), pixels.width * pixels.height, None)
        if scan(scanner, image) != 1:
            raise AssertionError("QR-koden kunne ikke leses")
        return data(first(image)).decode("utf-8")
    finally:
        free_image(image)
        free_scanner(scanner)

for size in [192, 640]:
    for path, svg in zip(paths, images, strict=True):
        if decode(svg,size) != ORIGIN + path:
            raise AssertionError(f"Feil adresse for {path}")
    print(f"{len(paths)} av {len(paths)} adresser bekreftet ved {size} piksler.")
