#!/usr/bin/env python3
"""
Download CC0 1k equirectangular HDRIs from Poly Haven directly into public/assets/hdris/
and stage raw CC0 .glb cars and scenery props into /tmp/linea_gt_raw_assets/
for optimization & normalization in Blender 4.0.2.
"""
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HDRI_DIR = ROOT / "public" / "assets" / "hdris"
RAW_CARS_DIR = Path("/tmp/linea_gt_raw_assets/cars")
RAW_PROPS_DIR = Path("/tmp/linea_gt_raw_assets/props")

HDRIS = {
    "studio_showroom.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr",
    "daylight_clear.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr",
    "golden_sunset.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr",
    "night_city.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/dikhololo_night_1k.hdr",
    "overcast_rain.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/overcast_soil_puresky_1k.hdr",
    "desert_sun.hdr": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/goegap_1k.hdr",
}

MINT_CARS = {
    "kurokaze-rs4": "jdm-tuner-sports-car",
    "valkyr-gt": "grand-tourer-coupe",
    "sirocco-v10": "supercar",
    "nordic-rallye": "group-b-rally-car",
    "monolith-gt3": "gt-race-car",
    "solstice-lmp": "track-only-hypercar",
    "hyperion-v12": "electric-hypercar",
}

MINT_PROPS = {
    "tree_fir": "fir-tree",
    "tree_cypress": "italian-cypress-tree",
    "tree_snow_spruce": "snow-covered-spruce-tree",
    "villa_mediterranean": "mediterranean-villa",
    "chalet_alpine": "mountain-chalet",
    "rock_granite": "granite-cliff-rock",
    "rock_desert_spire": "desert-rock-spire",
    "skyscraper_glass": "glass-skyscraper-tower",
    "street_lamp": "modern-led-street-light",
}

KHRONOS_CAR_CONCEPT = (
    "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb"
)
MINT_CATALOG_URL = "https://raw.githubusercontent.com/mintdotgg/free-3d-models/main/catalog.json"


def download_file(url: str, dest: Path, expected_prefix: bytes | None = None):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 10000:
        with dest.open("rb") as f:
            head = f.read(16)
        if not expected_prefix or head.startswith(expected_prefix):
            print(f"[SKIP] {dest.name} already cached ({dest.stat().st_size // 1024} KB)", flush=True)
            return
    req = urllib.request.Request(url, headers={"User-Agent": "LineaGT-AssetFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status >= 400:
            raise RuntimeError(f"HTTP {resp.status} downloading {url}")
        data = resp.read()
    if len(data) < 4096:
        raise RuntimeError(f"Downloaded file unexpectedly small ({len(data)} bytes): {url}")
    if expected_prefix and not data[:len(expected_prefix)].startswith(expected_prefix):
        raise RuntimeError(f"Unexpected magic header {data[:16]!r} for {url}")
    dest.write_bytes(data)
    print(f"[OK]   {dest} ({len(data) // 1024} KB)", flush=True)


def main():
    HDRI_DIR.mkdir(parents=True, exist_ok=True)
    RAW_CARS_DIR.mkdir(parents=True, exist_ok=True)
    RAW_PROPS_DIR.mkdir(parents=True, exist_ok=True)

    print("=== 1. Downloading Poly Haven CC0 1k HDRIs ===", flush=True)
    for fname, url in HDRIS.items():
        download_file(url, HDRI_DIR / fname, expected_prefix=b"#?RADIANCE")

    print("=== 2. Downloading Khronos CC0 CarConcept.glb (aurelia-240) ===", flush=True)
    download_file(KHRONOS_CAR_CONCEPT, RAW_CARS_DIR / "aurelia-240.glb", expected_prefix=b"glTF")

    print("=== 3. Fetching Mint CC0 catalog.json ===", flush=True)
    req = urllib.request.Request(MINT_CATALOG_URL, headers={"User-Agent": "LineaGT-AssetFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        catalog = {item["slug"]: item for item in json.loads(resp.read().decode("utf-8"))}

    print("=== 4. Downloading 7 Mint CC0 Cars ===", flush=True)
    for car_id, slug in MINT_CARS.items():
        if slug not in catalog:
            raise KeyError(f"Missing Mint slug: {slug}")
        download_file(catalog[slug]["glbUrl"], RAW_CARS_DIR / f"{car_id}.glb", expected_prefix=b"glTF")

    print("=== 5. Downloading 9 Mint CC0 Props ===", flush=True)
    for prop_id, slug in MINT_PROPS.items():
        if slug not in catalog:
            raise KeyError(f"Missing Mint slug: {slug}")
        download_file(catalog[slug]["glbUrl"], RAW_PROPS_DIR / f"{prop_id}.glb", expected_prefix=b"glTF")

    print("ALL CC0 HDRIS & RAW GLBS DOWNLOADED CLEANLY", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr, flush=True)
        sys.exit(1)
