#!/usr/bin/env python3
"""
Linea GT — Phase 1 AI PBR Asset Pipeline
=========================================
Generates high-resolution seamless, tileable PBR texture sets (albedo, normal, roughness)
for core surfaces in `public/assets/textures/` using the official `google-genai` SDK.

Usage:
  1. Put `GEMINI_API_KEY=...` in `.env` (see `.env.example`), then run:
       python3 generate_assets.py
  2. To re-process/tile and derive normal + roughness PNGs from existing raw/albedo images:
       python3 generate_assets.py --derive-maps-only
  3. To verify SDK imports without making network requests:
       python3 generate_assets.py --check-sdk
"""

from __future__ import annotations

import argparse
import io
import os
import sys
from pathlib import Path
from typing import Any

import numpy as np
from dotenv import load_dotenv
from google import genai
from google.genai import types
from PIL import Image, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT_DIR / "public" / "assets" / "textures"
TILE_SIZE = 512

GEMINI_IMAGE_MODELS = [
    "gemini-3.1-flash-image",
    "gemini-nano-banana-3",
    "gemini-3.1-flash-lite-image",
    "gemini-2.5-flash-image",
]

SURFACE_SPECS = [
    {
        "name": "asphalt",
        "prompt": (
            "Dark weathered motorsport racing circuit asphalt tarmac surface with fine mineral "
            "granite aggregate and dark bitumen micro-pores, orthographic flat top-down view, "
            "uniform even diffuse overcast lighting, zero cast shadows, seamless tileable PBR albedo."
        ),
        "rough_min": 0.42,
        "rough_max": 0.88,
        "normal_strength": 2.4,
        "seamless_mode": "both",
    },
    {
        "name": "curb",
        "prompt": (
            "Painted red and white FIA motorsport circuit rumble strip concrete curb blocks in "
            "alternating horizontal bands with slight black tire rubber scuff marks, orthographic flat "
            "top-down view, even overcast lighting, seamless tileable PBR albedo."
        ),
        "rough_min": 0.46,
        "rough_max": 0.85,
        "normal_strength": 3.2,
        "seamless_mode": "horizontal",
    },
    {
        "name": "terrain_alpine",
        "prompt": (
            "Lush European alpine trackside grass, moss, wild clover tufts and dark soil patches, "
            "orthographic flat top-down view, uniform overcast lighting, zero hard shadows, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.74,
        "rough_max": 0.98,
        "normal_strength": 2.8,
        "seamless_mode": "both",
    },
    {
        "name": "terrain_desert",
        "prompt": (
            "Stratified reddish-orange desert canyon sandstone rock grains, ochre dust and rocky ground, "
            "orthographic flat top-down view, uniform overcast lighting, zero shadows, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.72,
        "rough_max": 0.96,
        "normal_strength": 3.2,
        "seamless_mode": "both",
    },
    {
        "name": "terrain_snow",
        "prompt": (
            "Crisp wind-packed alpine snowfield surface with subtle icy crust ripples and fine snow grains, "
            "orthographic flat top-down view, uniform overcast lighting, seamless tileable PBR albedo."
        ),
        "rough_min": 0.38,
        "rough_max": 0.78,
        "normal_strength": 2.0,
        "seamless_mode": "both",
    },
    {
        "name": "concrete_wall",
        "prompt": (
            "Weathered precast motorsport concrete safety barrier wall with subtle formwork seams, "
            "tie holes and light tire rubber scuffs, straight-on orthographic front elevation, "
            "uniform overcast lighting, seamless tileable PBR albedo."
        ),
        "rough_min": 0.62,
        "rough_max": 0.92,
        "normal_strength": 2.8,
        "seamless_mode": "edge",
    },
    {
        "name": "carbon_fiber",
        "prompt": (
            "Automotive motorsport 2x2 twill woven carbon fiber composite fabric pattern, crisp dark "
            "charcoal diagonal weave threads, straight-on orthographic view, even studio lighting, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.18,
        "rough_max": 0.45,
        "normal_strength": 1.9,
        "seamless_mode": "edge",
    },
    {
        "name": "tire_rubber",
        "prompt": (
            "Matte dark charcoal vulcanized motorsport racing tire rubber surface with fine grain and "
            "faint heat-cycled wear marks, orthographic flat view, even overcast lighting, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.66,
        "rough_max": 0.94,
        "normal_strength": 2.4,
        "seamless_mode": "both",
    },
    {
        "name": "building_facade",
        "prompt": (
            "Modern architectural dark blue-grey glass curtain-wall skyscraper facade grid with thin "
            "anodized aluminum mullions, straight-on orthographic front elevation, even daylight, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.14,
        "rough_max": 0.58,
        "normal_strength": 2.2,
        "seamless_mode": "edge",
    },
    {
        "name": "rock_cliff",
        "prompt": (
            "Rugged stratified dark grey alpine granite mountain cliff rock surface with natural "
            "mineral crevices and stone striations, straight-on orthographic view, even diffuse light, "
            "seamless tileable PBR albedo."
        ),
        "rough_min": 0.72,
        "rough_max": 0.96,
        "normal_strength": 3.4,
        "seamless_mode": "both",
    },
    {
        "name": "foliage_canopy",
        "prompt": (
            "Dense lush deep-green overlapping alpine pine and conifer needles canopy foliage, flat "
            "orthographic top-down view, uniform overcast daylight, seamless tileable PBR albedo."
        ),
        "rough_min": 0.64,
        "rough_max": 0.92,
        "normal_strength": 2.6,
        "seamless_mode": "both",
    },
]


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_seamless_tile(img: Image.Image, size: int = TILE_SIZE, mode: str = "both") -> Image.Image:
    """Resizes image to `size x size` and applies toroidal border blending for seamless wrapping."""
    resized = img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(resized, dtype=np.float32)

    if mode == "none":
        return resized

    band = 52 if mode in ("both", "horizontal") else 18
    coords = np.arange(size, dtype=np.float32)
    dist_edge = np.minimum(coords, (size - 1) - coords)
    mask_1d = _smoothstep(0.0, float(band), dist_edge)

    rolled = np.roll(arr, shift=(size // 2 if mode != "horizontal" else 0, size // 2), axis=(0, 1))
    if mode == "horizontal":
        w = mask_1d[None, :, None]
    else:
        w = (mask_1d[:, None] * mask_1d[None, :])[:, :, None]

    blended = np.clip(arr * w + rolled * (1.0 - w), 0, 255).astype(np.uint8)
    return Image.fromarray(blended, mode="RGB")


def derive_normal_map(albedo_img: Image.Image, strength: float = 2.6) -> Image.Image:
    """Computes a multi-scale wrapped OpenGL tangent-space normal map from an albedo tile."""
    rgb = np.asarray(albedo_img.convert("RGB"), dtype=np.float32) / 255.0
    luma_fine = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    blurred_pil = albedo_img.convert("L").filter(ImageFilter.GaussianBlur(radius=2.5))
    luma_macro = np.asarray(blurred_pil, dtype=np.float32) / 255.0
    height = 0.68 * luma_fine + 0.32 * luma_macro

    # Normalize contrast gently without blowing out flat surfaces
    p_lo, p_hi = np.percentile(height, [2.0, 98.0])
    if p_hi - p_lo > 0.03:
        height = np.clip((height - p_lo) / (p_hi - p_lo), 0.0, 1.0)

    # Toroidal wrapped Sobel gradients
    tl = np.roll(np.roll(height, 1, axis=0), 1, axis=1)
    t = np.roll(height, 1, axis=0)
    tr = np.roll(np.roll(height, 1, axis=0), -1, axis=1)
    l = np.roll(height, 1, axis=1)
    r = np.roll(height, -1, axis=1)
    bl = np.roll(np.roll(height, -1, axis=0), 1, axis=1)
    b = np.roll(height, -1, axis=0)
    br = np.roll(np.roll(height, -1, axis=0), -1, axis=1)

    dx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl)
    dy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr)

    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    normal_rgb = np.stack(
        [
            np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255),
            np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255),
            np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255),
        ],
        axis=-1,
    ).astype(np.uint8)
    return Image.fromarray(normal_rgb, mode="RGB")


def derive_roughness_map(
    albedo_img: Image.Image, rough_min: float = 0.4, rough_max: float = 0.9
) -> Image.Image:
    """Derives a calibrated PBR roughness map (`L`) where crevices/grain are rougher."""
    rgb = np.asarray(albedo_img.convert("RGB"), dtype=np.float32) / 255.0
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    p_lo, p_hi = np.percentile(luma, [2.0, 98.0])
    norm_luma = (
        np.clip((luma - p_lo) / max(1e-4, p_hi - p_lo), 0.0, 1.0)
        if p_hi - p_lo > 0.03
        else luma
    )

    smooth_luma = np.asarray(
        albedo_img.convert("L").filter(ImageFilter.GaussianBlur(radius=3.0)), dtype=np.float32
    ) / 255.0
    micro_detail = np.clip(np.abs(luma - smooth_luma) * 3.5, 0.0, 1.0)

    rough_norm = np.clip((1.0 - norm_luma) * 0.72 + micro_detail * 0.28, 0.0, 1.0)
    rough_vals = rough_min + rough_norm * (rough_max - rough_min)
    rough_u8 = np.clip(rough_vals * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rough_u8, mode="L")


def save_pbr_set(spec: dict[str, Any], raw_img: Image.Image) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    name = spec["name"]
    albedo = make_seamless_tile(raw_img, size=TILE_SIZE, mode=spec.get("seamless_mode", "both"))
    normal = derive_normal_map(albedo, strength=spec.get("normal_strength", 2.5))
    roughness = derive_roughness_map(
        albedo,
        rough_min=spec.get("rough_min", 0.45),
        rough_max=spec.get("rough_max", 0.90),
    )

    albedo.save(OUTPUT_DIR / f"{name}_albedo.png", format="PNG", optimize=True)
    normal.save(OUTPUT_DIR / f"{name}_normal.png", format="PNG", optimize=True)
    roughness.save(OUTPUT_DIR / f"{name}_roughness.png", format="PNG", optimize=True)
    print(f"[ok] {name}: albedo + normal + roughness ({TILE_SIZE}x{TILE_SIZE} PNG)")


def generate_albedo_with_gemini(client: genai.Client, prompt: str) -> Image.Image:
    """Calls Gemini native image generation models in priority order using google-genai."""
    last_err: Exception | None = None
    for model_id in GEMINI_IMAGE_MODELS:
        try:
            response = client.models.generate_content(
                model=model_id,
                contents=prompt,
                config=types.GenerateContentConfig(response_modalities=["IMAGE"]),
            )
            candidates = getattr(response, "candidates", None) or []
            for cand in candidates:
                content = getattr(cand, "content", None)
                for part in getattr(content, "parts", None) or []:
                    inline = getattr(part, "inline_data", None)
                    if inline and getattr(inline, "data", None):
                        return Image.open(io.BytesIO(inline.data))
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc):
                continue
            continue
    raise RuntimeError(f"All Gemini image models failed for prompt; last error: {last_err}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Linea GT PBR texture generation pipeline")
    parser.add_argument(
        "--check-sdk",
        action="store_true",
        help="Verify google-genai, python-dotenv, numpy, and Pillow imports cleanly and exit.",
    )
    parser.add_argument(
        "--derive-maps-only",
        action="store_true",
        help="Process existing *_raw.png or *_albedo.png images in public/assets/textures/ without calling the API.",
    )
    args = parser.parse_args()

    if args.check_sdk:
        print("SDK check passed: google.genai, python-dotenv, numpy, PIL loaded cleanly.")
        return 0

    load_dotenv(dotenv_path=ROOT_DIR / ".env", override=False)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    if args.derive_maps_only:
        processed = 0
        for spec in SURFACE_SPECS:
            name = spec["name"]
            raw_path = OUTPUT_DIR / f"{name}_raw.png"
            existing_albedo = OUTPUT_DIR / f"{name}_albedo.png"
            src = raw_path if raw_path.exists() else existing_albedo
            if not src.exists():
                print(f"[warn] Missing source image for {name}: {src}", file=sys.stderr)
                continue
            with Image.open(src) as img:
                save_pbr_set(spec, img)
            if raw_path.exists():
                raw_path.unlink()
            processed += 1
        print(f"Derived seamless PBR sets for {processed}/{len(SURFACE_SPECS)} surfaces in {OUTPUT_DIR}")
        return 0 if processed == len(SURFACE_SPECS) else 1

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print(
            "Error: GEMINI_API_KEY is not set in environment or .env.\n"
            "Set it in .env or run `python3 generate_assets.py --derive-maps-only` for existing albedos.",
            file=sys.stderr,
        )
        return 1

    client = genai.Client(api_key=api_key)
    for spec in SURFACE_SPECS:
        print(f"[gen] Generating {spec['name']} via Gemini API...")
        raw_img = generate_albedo_with_gemini(client, spec["prompt"])
        save_pbr_set(spec, raw_img)

    print(f"Done! Generated {len(SURFACE_SPECS) * 3} PBR PNG files in {OUTPUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
