# Linea GT — 3D & Environment Asset Attribution (CC0 1.0 Public Domain)

All 3D models, HDRI environment maps, and PBR surface textures in `public/assets/` are released under **CC0 1.0 Universal (Public Domain)** or authored directly in **Blender 4.0.2** for Linea GT.

---

## Equirectangular HDRIs (`public/assets/hdris/`)
Source: **[Poly Haven](https://polyhaven.com/hdris)** (CC0 1.0 Public Domain)

| Game File | Poly Haven Asset | Used For |
|---|---|---|
| `studio_showroom.hdr` | Studio Small 09 (1K) | Showroom & Garage clearcoat reflections |
| `daylight_clear.hdr` | Kloofendal 48d Partly Cloudy Pure Sky (1K) | Clear Daylight sky & IBL reflections |
| `golden_sunset.hdr` | Kloppenheim 06 Pure Sky (1K) | Golden Sunset sky & IBL reflections |
| `night_city.hdr` | Dikhololo Night (1K) | Midnight Floodlights & Night Storm |
| `overcast_rain.hdr` | Overcast Soil Pure Sky (1K) | Alpine Overcast & Heavy Rain |
| `desert_sun.hdr` | Goegap (1K) | Scorching Desert Mirage & Alpine Snow |

---

## Vehicle 3D Models (`public/assets/models/cars/`)

| Car ID | Vehicle Name | Original Source & Attribution | License |
|---|---|---|---|
| `aurelia-240.glb` | Aurelia Strada 240 | Khronos Group glTF Sample Assets (`CarConcept`, originally modeled by Unity Fan, glTF PBR/clearcoat optimization by Eric Chadwick / Darmstadt Graphics Group GmbH) | CC0 1.0 |
| `kurokaze-rs4.glb` | Kurokaze RS-4 | Mint CC0 Catalog (`jdm-tuner-sports-car`), Blender normalized | CC0 1.0 |
| `valkyr-gt.glb` | Valkyr M-Sport GT | Mint CC0 Catalog (`grand-tourer-coupe`), Blender normalized | CC0 1.0 |
| `sirocco-v10.glb` | Sirocco V10 Corsa | Mint CC0 Catalog (`supercar`), Blender normalized | CC0 1.0 |
| `nordic-rallye.glb` | Nordic Apex Rallye | Mint CC0 Catalog (`group-b-rally-car`), Blender normalized | CC0 1.0 |
| `monolith-gt3.glb` | Monolith GT3-R | Mint CC0 Catalog (`gt-race-car`), Blender normalized | CC0 1.0 |
| `solstice-lmp.glb` | Solstice LMP-X | Mint CC0 Catalog (`track-only-hypercar`), Blender normalized | CC0 1.0 |
| `hyperion-v12.glb` | Linea Hyperion V12 | Mint CC0 Catalog (`electric-hypercar`), Blender normalized | CC0 1.0 |

---

## Scenery & Motorsport Props (`public/assets/models/props/`)

- **Blender 4.0.2 Sculpted Motorsport Props** (`blender/motorsport_props.blend`, authored for Linea GT, CC0):
  - `start_gantry.glb` — FIA tubular steel lattice start/finish bridge & light fascia
  - `grandstand.glb` — Tiered concrete motorsport grandstand with cantilevered roof canopy
  - `tire_barrier.glb` — Stacked safety tire barrier with red/white strap trim
- **Natural & Architectural CC0 Props** (Mint CC0 Catalog, decimated & normalized in Blender 4.0.2, CC0 1.0):
  - `tree_fir.glb` (`fir-tree`)
  - `tree_cypress.glb` (`italian-cypress-tree`)
  - `tree_snow_spruce.glb` (`snow-covered-spruce-tree`)
  - `villa_mediterranean.glb` (`mediterranean-villa`)
  - `chalet_alpine.glb` (`mountain-chalet`)
  - `rock_granite.glb` (`granite-cliff-rock`)
  - `rock_desert_spire.glb` (`desert-rock-spire`)
  - `skyscraper_glass.glb` (`glass-skyscraper-tower`)
  - `street_lamp.glb` (`modern-led-street-light`)

---

## Importing Directly into Unreal Engine 5 Later
Every `.glb`, `.hdr`, and `.blend` asset in this repository uses industry-standard coordinate conventions (`+Y` up, `1 unit = 1 meter`, PBR Metallic-Roughness + `KHR_materials_clearcoat`):
1. **3D Cars & Props (`.glb`)**: Drag-and-drop any file from `public/assets/models/` into the UE5 Content Browser (Interchange glTF importer automatically preserves LOD meshes, PBR textures, clearcoat, glass, and wheel sub-hierarchies).
2. **Environments (`.hdr`)**: Import `public/assets/hdris/*.hdr` into UE5 and assign directly to an **HDRIBackdrop** actor or SkyLight cubemap for matching reflections alongside Lumen / Nanite.
3. **Custom Track Structures (`blender/motorsport_props.blend`)**: Open directly in Blender 4+ to customize materials or re-export as glTF / FBX for Unreal Engine.
