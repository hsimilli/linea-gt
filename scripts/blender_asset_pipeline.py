#!/usr/bin/env python3
"""
Blender 4.0.2 headless asset pipeline for Linea GT.
1. Normalizes & optimizes 8 CC0 vehicle GLBs -> public/assets/models/cars/<carId>.glb
   (Blender +Y forward, +Z up -> glTF +Y up, -Z forward, centered X/Z, grounded Y=0).
2. Decimates & scales 9 CC0 scenery props -> public/assets/models/props/<propId>.glb
3. Sculpts 3 bespoke FIA motorsport props (start_gantry, grandstand, tire_barrier),
   saves blender/motorsport_props.blend (re-usable in Blender or Unreal Engine),
   and exports each to public/assets/models/props/<name>.glb.
"""
import io
import math
import shutil
import sys
from pathlib import Path

import bmesh
import bpy
import mathutils
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_CARS_DIR = Path("/tmp/linea_gt_raw_assets/cars")
RAW_PROPS_DIR = Path("/tmp/linea_gt_raw_assets/props")
OUT_CARS_DIR = ROOT / "public" / "assets" / "models" / "cars"
OUT_PROPS_DIR = ROOT / "public" / "assets" / "models" / "props"
BLEND_DIR = ROOT / "blender"
TEX_OPT_DIR = Path("/tmp/linea_gt_tex_opt")

# Target vehicle lengths in meters matching Linea GT physics specs
CAR_TARGET_LENGTHS = {
    "aurelia-240": 4.48,
    "kurokaze-rs4": 4.52,
    "valkyr-gt": 4.64,
    "sirocco-v10": 4.54,
    "nordic-rallye": 4.42,
    "monolith-gt3": 4.68,
    "solstice-lmp": 4.76,
    "hyperion-v12": 4.72,
}

# Explicit manual yaw corrections (degrees around Blender Z) verified from visual renders.
# Adjust here if any specific model needs a 180-deg flip or +90/-90 turn.
YAW_OVERRIDES = {
    "aurelia-240": 0,
}

PROP_TARGET_HEIGHTS = {
    "tree_fir": 10.5,
    "tree_cypress": 10.0,
    "tree_snow_spruce": 10.5,
    "villa_mediterranean": 9.5,
    "chalet_alpine": 10.0,
    "rock_granite": 18.0,
    "rock_desert_spire": 28.0,
    "skyscraper_glass": 44.0,
    "street_lamp": 9.2,
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def world_bbox(objs=None):
    if objs is None:
        objs = mesh_objects()
    xs, ys, zs = [], [], []
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in objs:
        eval_obj = obj.evaluated_get(deps)
        for c in eval_obj.bound_box:
            w = eval_obj.matrix_world @ mathutils.Vector(c)
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    if not xs:
        return (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def top_level_objects():
    return [o for o in bpy.context.scene.objects if o.parent is None]


def transform_roots_world(mat_world):
    bpy.context.view_layer.update()
    for o in top_level_objects():
        o.matrix_world = mat_world @ o.matrix_world
    bpy.context.view_layer.update()


def apply_all_transforms_meshes():
    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objects():
        o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")


def smooth_all_meshes():
    for o in mesh_objects():
        if o.data and hasattr(o.data, "polygons"):
            o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
            o.data.update()


def decimate_meshes(ratio=0.5, min_faces=400):
    bpy.ops.object.select_all(action="DESELECT")
    for o in list(mesh_objects()):
        if not o.data or len(o.data.polygons) < min_faces:
            continue
        if o.data.users > 1:
            o.data = o.data.copy()
        mod = o.modifiers.new(name="OptimizeDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f"  [WARN] decimate skip on {o.name}: {e}", flush=True)


def set_clearcoat_on_car_materials(coat_weight=0.85, coat_rough=0.07):
    for mat in bpy.data.materials:
        if not mat or not mat.use_nodes:
            continue
        name_l = mat.name.lower()
        if any(skip in name_l for skip in ("tire", "rubber", "brake", "disc", "glass", "interior", "floor", "licen")):
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                cw = node.inputs.get("Coat Weight") or node.inputs.get("Clearcoat")
                cr = node.inputs.get("Coat Roughness") or node.inputs.get("Clearcoat Roughness")
                if cw and not cw.is_linked:
                    cw.default_value = coat_weight
                if cr and not cr.is_linked:
                    cr.default_value = coat_rough


def optimize_scene_images(prefix: str, max_dim: int = 512, force_jpeg: bool = True):
    TEX_OPT_DIR.mkdir(parents=True, exist_ok=True)
    for idx, img in enumerate(list(bpy.data.images)):
        if img.name in ("Render Result", "Viewer Node"):
            continue
        pil_im = None
        if img.packed_file is not None:
            try:
                pil_im = Image.open(io.BytesIO(img.packed_file.data))
                pil_im.load()
            except Exception:
                pil_im = None
        elif img.filepath:
            p = Path(bpy.path.abspath(img.filepath))
            if p.exists():
                try:
                    pil_im = Image.open(p)
                    pil_im.load()
                except Exception:
                    pil_im = None
        if pil_im is None:
            continue

        w, h = pil_im.size
        has_alpha = False
        if pil_im.mode in ("RGBA", "LA") or (pil_im.mode == "P" and "transparency" in pil_im.info):
            rgba = pil_im.convert("RGBA")
            extrema = rgba.getextrema()[3]
            if extrema[0] < 250:
                has_alpha = True
                pil_im = rgba
            else:
                pil_im = rgba.convert("RGB")
        else:
            pil_im = pil_im.convert("RGB")

        scale = min(1.0, max_dim / float(max(w, h)))
        if scale < 0.999:
            nw = max(16, int(round(w * scale)))
            nh = max(16, int(round(h * scale)))
            pil_im = pil_im.resize((nw, nh), Image.Resampling.LANCZOS)

        img_name_l = (img.name or "").lower()
        is_data_tex = any(k in img_name_l for k in ("_n", "normal", "orm", "occlusion", "thickness"))
        use_jpg = (not has_alpha) and (force_jpeg or (not is_data_tex and max(w, h) >= 256))
        if use_jpg:
            out_tex = TEX_OPT_DIR / f"{prefix}_{idx}.jpg"
            pil_im.convert("RGB").save(out_tex, format="JPEG", quality=84 if not is_data_tex else 92, optimize=True)
        else:
            out_tex = TEX_OPT_DIR / f"{prefix}_{idx}.png"
            pil_im.save(out_tex, format="PNG", optimize=True)

        if img.packed_file is not None:
            img.unpack(method="REMOVE")
        img.filepath = str(out_tex)
        img.reload()
        img.pack()


def straighten_front_wheel(wheel_empty_name: str):
    """Straighten a baked-steered front wheel hierarchy around its vertical Z axis."""
    parent = bpy.data.objects.get(wheel_empty_name)
    if not parent:
        return
    children = [o for o in bpy.context.scene.objects if o.parent == parent and o.type == "MESH"]
    if not children:
        return

    bpy.context.view_layer.update()
    pts = []
    for o in children:
        if "pad" in o.name.lower():
            continue
        mw = o.matrix_world
        for v in o.data.vertices:
            w = mw @ v.co
            pts.append((w.x, w.y, w.z))
    if len(pts) < 10:
        return
    arr = np.array(pts, dtype=np.float64)
    cx, cy, cz = arr.mean(axis=0)
    xy = arr[:, :2] - np.array([cx, cy])
    cov = np.cov(xy.T)
    eigvals, eigvecs = np.linalg.eigh(cov)
    major = eigvecs[:, np.argmax(eigvals)]
    # Wheel long rolling axis should align with +/-Y (dx ~ 0)
    if major[1] < 0:
        major = -major
    yaw_err = math.atan2(major[0], major[1])  # angle from +Y toward +X
    # Rotate clockwise around Z by +yaw_err so (sin, cos) -> (0, 1)
    # Wait: R_z(theta) sends (x, y) -> (x*cos - y*sin, x*sin + y*cos).
    # For vector (sin(yaw_err), cos(yaw_err)), R_z(yaw_err) gives (sin*cos - cos*sin, sin^2 + cos^2) = (0, 1).
    pivot = mathutils.Vector((cx, cy, cz))
    mat_rot = (
        mathutils.Matrix.Translation(pivot)
        @ mathutils.Matrix.Rotation(yaw_err, 4, "Z")
        @ mathutils.Matrix.Translation(-pivot)
    )
    parent.matrix_world = mat_rot @ parent.matrix_world
    bpy.context.view_layer.update()
    print(f"  Straightened {wheel_empty_name} by {math.degrees(yaw_err):+.2f} deg", flush=True)


def process_aurelia_240(src_path: Path, dst_path: Path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    bpy.context.view_layer.update()

    # 1. Straighten turned showcase front wheels
    straighten_front_wheel("WheelFrontL")
    straighten_front_wheel("WheelFrontR")

    # 2. Check Headlights vs Taillights Y to face Blender +Y (exports to glTF -Z)
    hl = [o for o in mesh_objects() if "Headlight" in o.name]
    tl = [o for o in mesh_objects() if "Taillight" in o.name]
    if hl and tl:
        hl_b = world_bbox(hl)
        tl_b = world_bbox(tl)
        hl_y = 0.5 * (hl_b[2] + hl_b[3])
        tl_y = 0.5 * (tl_b[2] + tl_b[3])
        if hl_y < tl_y:
            transform_roots_world(mathutils.Matrix.Rotation(math.pi, 4, "Z"))

    if YAW_OVERRIDES.get("aurelia-240", 0) != 0:
        transform_roots_world(mathutils.Matrix.Rotation(math.radians(YAW_OVERRIDES["aurelia-240"]), 4, "Z"))

    # 3. Uniform scale + ground to Z=0 + center X/Y at 0 (preserving 97-mesh hierarchy)
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dy = max(0.001, mxy - mny)
    s = CAR_TARGET_LENGTHS["aurelia-240"] / dy
    cx = 0.5 * (mnx + mxx)
    cy = 0.5 * (mny + mxy)
    transform_roots_world(mathutils.Matrix.Translation((-cx, -cy, -mnz)))
    transform_roots_world(mathutils.Matrix.Scale(s, 4))
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    transform_roots_world(mathutils.Matrix.Translation((0.0, 0.0, -mnz)))

    # 4. Gentle decimate on very dense submeshes (>900 polys) + image compression
    decimate_meshes(ratio=0.21, min_faces=900)
    optimize_scene_images("aurelia", max_dim=512, force_jpeg=False)

    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dst_path),
        export_format="GLB",
        export_yup=True,
        export_image_format="AUTO",
        export_apply=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    sz = dst_path.stat().st_size // 1024
    print(f"[CAR]  aurelia-240.glb    -> {sz:5d} KB | bl_size=({mxx-mnx:.2f} x {mxy-mny:.2f} x {mxz-mnz:.2f})m", flush=True)


def orient_single_mesh_car(car_id: str):
    """Align long axis to Blender Y and detect front vs rear via hood-vs-deck profile."""
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dx = mxx - mnx
    dy = mxy - mny
    if dx > dy:
        transform_roots_world(mathutils.Matrix.Rotation(math.pi * 0.5, 4, "Z"))
        mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
        dy = mxy - mny

    # Collect world vertices along Y
    ys, zs = [], []
    for o in mesh_objects():
        mw = o.matrix_world
        for v in o.data.vertices:
            w = mw @ v.co
            ys.append(w.y)
            zs.append(w.z)
    ys = np.array(ys)
    zs = np.array(zs)

    # Compare upper height in front/back slices (excluding wheels at bottom 25% of height)
    z_cut = mnz + 0.25 * (mxz - mnz)
    pos_slice = zs[(ys >= mxy - 0.22 * dy) & (zs >= z_cut)]
    neg_slice = zs[(ys <= mny + 0.22 * dy) & (zs >= z_cut)]
    pos_h = float(np.percentile(pos_slice, 90)) if len(pos_slice) > 8 else 0.0
    neg_h = float(np.percentile(neg_slice, 90)) if len(neg_slice) > 8 else 0.0

    # Front nose is sleeker / lower than rear deck / spoiler
    flipped = False
    if pos_h > neg_h + 0.012:
        transform_roots_world(mathutils.Matrix.Rotation(math.pi, 4, "Z"))
        flipped = True

    yaw_extra = YAW_OVERRIDES.get(car_id, 0)
    if yaw_extra != 0:
        transform_roots_world(mathutils.Matrix.Rotation(math.radians(yaw_extra), 4, "Z"))

    return flipped, pos_h, neg_h


def process_mint_car(car_id: str, src_path: Path, dst_path: Path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    bpy.context.view_layer.update()

    flipped, ph, nh = orient_single_mesh_car(car_id)

    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dy = max(0.001, mxy - mny)
    s = CAR_TARGET_LENGTHS[car_id] / dy
    cx = 0.5 * (mnx + mxx)
    cy = 0.5 * (mny + mxy)
    transform_roots_world(mathutils.Matrix.Translation((-cx, -cy, -mnz)))
    transform_roots_world(mathutils.Matrix.Scale(s, 4))
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    transform_roots_world(mathutils.Matrix.Translation((0.0, 0.0, -mnz)))
    apply_all_transforms_meshes()

    decimate_meshes(ratio=0.52, min_faces=1000)
    smooth_all_meshes()
    set_clearcoat_on_car_materials(0.90, 0.06)
    optimize_scene_images(car_id, max_dim=768, force_jpeg=True)

    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dst_path),
        export_format="GLB",
        export_yup=True,
        export_image_format="JPEG",
        export_jpeg_quality=82,
        export_apply=True,
        export_animations=False,
    )
    sz = dst_path.stat().st_size // 1024
    print(
        f"[CAR]  {car_id + '.glb':18s} -> {sz:5d} KB | bl_size=({mxx-mnx:.2f} x {mxy-mny:.2f} x {mxz-mnz:.2f})m | flip={flipped} (+Y={ph:.3f}, -Y={nh:.3f})",
        flush=True,
    )


def process_mint_prop(prop_id: str, src_path: Path, dst_path: Path, target_h: float):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    bpy.context.view_layer.update()

    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dz = max(0.001, mxz - mnz)
    s = target_h / dz
    cx = 0.5 * (mnx + mxx)
    cy = 0.5 * (mny + mxy)
    transform_roots_world(mathutils.Matrix.Translation((-cx, -cy, -mnz)))
    transform_roots_world(mathutils.Matrix.Scale(s, 4))
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    transform_roots_world(mathutils.Matrix.Translation((0.0, 0.0, -mnz)))
    apply_all_transforms_meshes()

    decimate_meshes(ratio=0.075, min_faces=400)
    smooth_all_meshes()
    optimize_scene_images(prop_id, max_dim=512, force_jpeg=True)

    mnx, mxx, mny, mxy, mnz, mxz = world_bbox()
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dst_path),
        export_format="GLB",
        export_yup=True,
        export_image_format="JPEG",
        export_jpeg_quality=80,
        export_apply=True,
        export_animations=False,
    )
    sz = dst_path.stat().st_size // 1024
    print(f"[PROP] {prop_id + '.glb':24s} -> {sz:5d} KB | bl_size=({mxx-mnx:.2f} x {mxy-mny:.2f} x {mxz-mnz:.2f})m", flush=True)


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        cw = bsdf.inputs.get("Coat Weight") or bsdf.inputs.get("Clearcoat")
        if cw:
            cw.default_value = coat
    return mat


def add_tube_between(bm, p1, p2, radius=0.09, segs=8):
    v1 = mathutils.Vector(p1)
    v2 = mathutils.Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-4:
        return
    rot = diff.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    mid = (v1 + v2) * 0.5
    mat = mathutils.Matrix.Translation(mid) @ rot
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=length,
        matrix=mat,
    )


def build_start_gantry(collection, mats):
    """FIA tubular steel Warren truss start/finish bridge (18.4m clear inner width, 7.2m clear height)."""
    created = []
    # Concrete footings
    bm_c = bmesh.new()
    for sx in (-10.0, 10.0):
        bmesh.ops.create_cube(bm_c, size=1.0, matrix=mathutils.Matrix.Translation((sx, 0, 0.35)) @ mathutils.Matrix.Diagonal((1.4, 1.5, 0.7, 1)))
    bmesh.ops.bevel(bm_c, geom=bm_c.edges[:], offset=0.05, segments=2, affect="EDGES")
    m_c = bpy.data.meshes.new("GantryFootings")
    bm_c.to_mesh(m_c)
    bm_c.free()
    o_c = bpy.data.objects.new("GantryFootings", m_c)
    o_c.data.materials.append(mats["concrete"])
    collection.objects.link(o_c)
    created.append(o_c)

    # Steel Space-Frame Truss Columns & Overhead Bridge
    bm_s = bmesh.new()
    for sx in (-10.0, 10.0):
        # 4 corner tower tubes from z=0.65 to z=8.8
        corners = [(-0.42, -0.45), (0.42, -0.45), (0.42, 0.45), (-0.42, 0.45)]
        for dx, dy in corners:
            add_tube_between(bm_s, (sx + dx, dy, 0.65), (sx + dx, dy, 8.85), radius=0.08, segs=8)
        # Horizontal & diagonal tower lattice tiers
        z_levels = [0.75, 2.35, 3.95, 5.55, 7.15, 8.75]
        for zi, z0 in enumerate(z_levels):
            for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
                add_tube_between(
                    bm_s,
                    (sx + corners[a][0], corners[a][1], z0),
                    (sx + corners[b][0], corners[b][1], z0),
                    radius=0.055,
                    segs=6,
                )
            if zi + 1 < len(z_levels):
                z1 = z_levels[zi + 1]
                for a, b in ((0, 1), (2, 3)):
                    add_tube_between(
                        bm_s,
                        (sx + corners[a][0], corners[a][1], z0),
                        (sx + corners[b][0], corners[b][1], z1),
                        radius=0.045,
                        segs=6,
                    )
    # Overhead 3D Warren truss chords (-10.4 to +10.4, Z=7.2..8.7, Y=-0.52..0.52)
    chords = [(-0.52, 7.2), (0.52, 7.2), (0.52, 8.7), (-0.52, 8.7)]
    for dy, dz in chords:
        add_tube_between(bm_s, (-10.45, dy, dz), (10.45, dy, dz), radius=0.085, segs=8)
    n_bays = 12
    x_pts = np.linspace(-10.0, 10.0, n_bays + 1)
    for xi in range(n_bays):
        x0, x1 = float(x_pts[xi]), float(x_pts[xi + 1])
        for dy in (-0.52, 0.52):
            add_tube_between(bm_s, (x0, dy, 7.2), (x1, dy, 8.7), radius=0.05, segs=6)
            add_tube_between(bm_s, (x0, dy, 8.7), (x1, dy, 7.2), radius=0.05, segs=6)
        add_tube_between(bm_s, (x0, -0.52, 7.2), (x0, 0.52, 7.2), radius=0.05, segs=6)
        add_tube_between(bm_s, (x0, -0.52, 8.7), (x0, 0.52, 8.7), radius=0.05, segs=6)

    m_s = bpy.data.meshes.new("GantryTruss")
    bm_s.to_mesh(m_s)
    bm_s.free()
    m_s.polygons.foreach_set("use_smooth", [True] * len(m_s.polygons))
    o_s = bpy.data.objects.new("GantryTruss", m_s)
    o_s.data.materials.append(mats["dark_steel"])
    collection.objects.link(o_s)
    created.append(o_s)

    # Fascia cladding + red racing accent bar
    bm_f = bmesh.new()
    bmesh.ops.create_cube(bm_f, size=1.0, matrix=mathutils.Matrix.Translation((0, 0, 7.95)) @ mathutils.Matrix.Diagonal((19.0, 1.18, 1.38, 1)))
    bmesh.ops.bevel(bm_f, geom=bm_f.edges[:], offset=0.06, segments=2, affect="EDGES")
    m_f = bpy.data.meshes.new("GantryFascia")
    bm_f.to_mesh(m_f)
    bm_f.free()
    m_f.polygons.foreach_set("use_smooth", [True] * len(m_f.polygons))
    o_f = bpy.data.objects.new("GantryFascia", m_f)
    o_f.data.materials.append(mats["carbon"])
    collection.objects.link(o_f)
    created.append(o_f)

    bm_r = bmesh.new()
    for yside in (-0.61, 0.61):
        bmesh.ops.create_cube(bm_r, size=1.0, matrix=mathutils.Matrix.Translation((0, yside, 7.36)) @ mathutils.Matrix.Diagonal((18.6, 0.05, 0.16, 1)))
    m_r = bpy.data.meshes.new("GantryAccent")
    bm_r.to_mesh(m_r)
    bm_r.free()
    o_r = bpy.data.objects.new("GantryAccent", m_r)
    o_r.data.materials.append(mats["red_coat"])
    collection.objects.link(o_r)
    created.append(o_r)
    return created


def build_grandstand(collection, mats):
    """Architectural motorsport grandstand (28m long along Blender Y, front facing +X toward track)."""
    created = []
    # Concrete base + 8 stepped seating tiers
    bm_c = bmesh.new()
    bmesh.ops.create_cube(bm_c, size=1.0, matrix=mathutils.Matrix.Translation((0, 0, 0.5)) @ mathutils.Matrix.Diagonal((9.8, 28.0, 1.0, 1)))
    for tier in range(8):
        x_step = 4.1 - tier * 1.02
        z_top = 1.4 + tier * 0.72
        bmesh.ops.create_cube(
            bm_c,
            size=1.0,
            matrix=mathutils.Matrix.Translation((x_step, 0, z_top * 0.5)) @ mathutils.Matrix.Diagonal((1.05, 27.6, z_top, 1)),
        )
    # Rear concrete shear walls / stairwell ends
    for y_end in (-13.6, 13.6):
        bmesh.ops.create_cube(
            bm_c,
            size=1.0,
            matrix=mathutils.Matrix.Translation((-0.2, y_end, 4.4)) @ mathutils.Matrix.Diagonal((9.6, 0.7, 8.8, 1)),
        )
    bmesh.ops.bevel(bm_c, geom=bm_c.edges[:], offset=0.04, segments=1, affect="EDGES")
    m_c = bpy.data.meshes.new("GrandstandStructure")
    bm_c.to_mesh(m_c)
    bm_c.free()
    o_c = bpy.data.objects.new("GrandstandStructure", m_c)
    o_c.data.materials.append(mats["concrete"])
    collection.objects.link(o_c)
    created.append(o_c)

    # Tiered racing red spectator bench rows
    bm_b = bmesh.new()
    for tier in range(8):
        x_step = 4.1 - tier * 1.02
        z_bench = 1.62 + tier * 0.72
        bmesh.ops.create_cube(
            bm_b,
            size=1.0,
            matrix=mathutils.Matrix.Translation((x_step + 0.08, 0, z_bench)) @ mathutils.Matrix.Diagonal((0.46, 26.8, 0.24, 1)),
        )
    m_b = bpy.data.meshes.new("GrandstandSeats")
    bm_b.to_mesh(m_b)
    bm_b.free()
    o_b = bpy.data.objects.new("GrandstandSeats", m_b)
    o_b.data.materials.append(mats["red_coat"])
    collection.objects.link(o_b)
    created.append(o_b)

    # Rear steel columns & cantilevered curved canopy truss ribs
    bm_s = bmesh.new()
    for y_col in np.linspace(-13.0, 13.0, 6):
        yc = float(y_col)
        add_tube_between(bm_s, (-4.6, yc, 0.8), (-4.6, yc, 10.6), radius=0.18, segs=8)
        add_tube_between(bm_s, (-4.6, yc, 10.6), (4.8, yc, 11.4), radius=0.14, segs=8)
        add_tube_between(bm_s, (-4.6, yc, 8.8), (1.4, yc, 11.1), radius=0.09, segs=6)
    # Front handrail
    add_tube_between(bm_s, (4.7, -13.6, 2.1), (4.7, 13.6, 2.1), radius=0.05, segs=6)
    m_s = bpy.data.meshes.new("GrandstandSteel")
    bm_s.to_mesh(m_s)
    bm_s.free()
    m_s.polygons.foreach_set("use_smooth", [True] * len(m_s.polygons))
    o_s = bpy.data.objects.new("GrandstandSteel", m_s)
    o_s.data.materials.append(mats["dark_steel"])
    collection.objects.link(o_s)
    created.append(o_s)

    # Silver architectural roof deck
    bm_r = bmesh.new()
    rot_roof = mathutils.Matrix.Rotation(math.radians(-4.8), 4, "Y")
    bmesh.ops.create_cube(
        bm_r,
        size=1.0,
        matrix=mathutils.Matrix.Translation((0.2, 0, 11.25)) @ rot_roof @ mathutils.Matrix.Diagonal((10.6, 28.6, 0.28, 1)),
    )
    bmesh.ops.bevel(bm_r, geom=bm_r.edges[:], offset=0.04, segments=2, affect="EDGES")
    m_r = bpy.data.meshes.new("GrandstandRoof")
    bm_r.to_mesh(m_r)
    bm_r.free()
    m_r.polygons.foreach_set("use_smooth", [True] * len(m_r.polygons))
    o_r = bpy.data.objects.new("GrandstandRoof", m_r)
    o_r.data.materials.append(mats["silver_alu"])
    collection.objects.link(o_r)
    created.append(o_r)
    return created


def build_tire_barrier(collection, mats):
    """FIA 6-stack x 2-row rubber tire barrier module (5.0m long along Blender Y)."""
    created = []
    # Rubber tire stacks built cleanly with beveled torus profile via bmesh spin
    bm_t = bmesh.new()
    # Cross section of tire in XZ plane shifted outward by major radius R=0.25m, section r=0.11m
    n_prof = 7
    n_ring = 10
    R = 0.245
    r = 0.115
    for iy in range(6):
        yc = (iy - 2.5) * 0.78
        for ix, xc in enumerate((-0.24, 0.24)):
            for iz in range(3):
                zc = 0.14 + iz * 0.26
                center = mathutils.Vector((xc, yc + (0.14 if ix == 1 and iz % 2 == 1 else 0.0), zc))
                # Build torus ring cleanly in bmesh
                rings = []
                for j in range(n_ring):
                    ang = 2.0 * math.pi * j / n_ring
                    ca, sa = math.cos(ang), math.sin(ang)
                    ring_verts = []
                    for k in range(n_prof):
                        p_ang = 2.0 * math.pi * k / n_prof
                        rr = R + r * math.cos(p_ang)
                        zz = r * math.sin(p_ang)
                        ring_verts.append(bm_t.verts.new(center + mathutils.Vector((rr * ca, rr * sa, zz))))
                    rings.append(ring_verts)
                for j in range(n_ring):
                    jn = (j + 1) % n_ring
                    for k in range(n_prof):
                        kn = (k + 1) % n_prof
                        bm_t.faces.new((rings[j][k], rings[jn][k], rings[jn][kn], rings[j][kn]))

    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces[:])
    m_t = bpy.data.meshes.new("TireBarrierTires")
    bm_t.to_mesh(m_t)
    bm_t.free()
    m_t.polygons.foreach_set("use_smooth", [True] * len(m_t.polygons))
    o_t = bpy.data.objects.new("TireBarrierTires", m_t)
    o_t.data.materials.append(mats["rubber"])
    collection.objects.link(o_t)
    created.append(o_t)

    # Red & white alternating FIA outer conveyor belt segments
    for bi in range(4):
        bm_b = bmesh.new()
        y0 = (bi - 1.5) * 1.18
        bmesh.ops.create_cube(
            bm_b,
            size=1.0,
            matrix=mathutils.Matrix.Translation((-0.61, y0, 0.44)) @ mathutils.Matrix.Diagonal((0.06, 1.16, 0.72, 1)),
        )
        m_b = bpy.data.meshes.new(f"TireBelt_{bi}")
        bm_b.to_mesh(m_b)
        bm_b.free()
        o_b = bpy.data.objects.new(f"TireBelt_{bi}", m_b)
        o_b.data.materials.append(mats["red_coat"] if bi % 2 == 0 else mats["white_belt"])
        collection.objects.link(o_b)
        created.append(o_b)
    return created


def export_collection_glb(col_objs, dst_path: Path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in col_objs:
        o.select_set(True)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dst_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    bpy.ops.object.select_all(action="DESELECT")
    mnx, mxx, mny, mxy, mnz, mxz = world_bbox(col_objs)
    sz = dst_path.stat().st_size // 1024
    print(f"[SCULPT] {dst_path.name:22s} -> {sz:5d} KB | bl_size=({mxx-mnx:.2f} x {mxy-mny:.2f} x {mxz-mnz:.2f})m", flush=True)


def build_and_export_custom_motorsport_props():
    reset_scene()
    BLEND_DIR.mkdir(parents=True, exist_ok=True)

    mats = {
        "dark_steel": make_pbr_mat("FIA_DarkSteel", (0.10, 0.12, 0.15), roughness=0.30, metallic=0.84),
        "silver_alu": make_pbr_mat("FIA_SilverAlu", (0.68, 0.72, 0.78), roughness=0.28, metallic=0.72),
        "concrete": make_pbr_mat("FIA_Concrete", (0.36, 0.38, 0.42), roughness=0.86, metallic=0.04),
        "carbon": make_pbr_mat("FIA_Carbon", (0.06, 0.07, 0.09), roughness=0.28, metallic=0.22, coat=0.6),
        "red_coat": make_pbr_mat("FIA_Crimson", (0.72, 0.07, 0.10), roughness=0.24, metallic=0.18, coat=0.7),
        "white_belt": make_pbr_mat("FIA_WhiteSafety", (0.86, 0.88, 0.90), roughness=0.45, metallic=0.05),
        "rubber": make_pbr_mat("FIA_TireRubber", (0.04, 0.045, 0.052), roughness=0.86, metallic=0.02),
    }

    root_col = bpy.context.scene.collection

    c_gantry = bpy.data.collections.new("StartGantry")
    root_col.children.link(c_gantry)
    gantry_objs = build_start_gantry(c_gantry, mats)
    export_collection_glb(gantry_objs, OUT_PROPS_DIR / "start_gantry.glb")

    c_stand = bpy.data.collections.new("Grandstand")
    root_col.children.link(c_stand)
    stand_objs = build_grandstand(c_stand, mats)
    # Offset in .blend viewport only? Keep exported at origin, then translate cleanly? Better keep all clean at origin in separate collections.
    export_collection_glb(stand_objs, OUT_PROPS_DIR / "grandstand.glb")

    c_tire = bpy.data.collections.new("TireBarrier")
    root_col.children.link(c_tire)
    tire_objs = build_tire_barrier(c_tire, mats)
    export_collection_glb(tire_objs, OUT_PROPS_DIR / "tire_barrier.glb")

    blend_path = BLEND_DIR / "motorsport_props.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print(f"[BLEND] Saved {blend_path} ({blend_path.stat().st_size // 1024} KB)", flush=True)


def main():
    if TEX_OPT_DIR.exists():
        shutil.rmtree(TEX_OPT_DIR)
    TEX_OPT_DIR.mkdir(parents=True, exist_ok=True)

    print("=== 1. Processing aurelia-240.glb (Khronos CarConcept) ===", flush=True)
    process_aurelia_240(RAW_CARS_DIR / "aurelia-240.glb", OUT_CARS_DIR / "aurelia-240.glb")

    print("=== 2. Processing 7 Mint CC0 Cars ===", flush=True)
    for car_id in [c for c in CAR_TARGET_LENGTHS if c != "aurelia-240"]:
        process_mint_car(car_id, RAW_CARS_DIR / f"{car_id}.glb", OUT_CARS_DIR / f"{car_id}.glb")

    print("=== 3. Processing 9 Mint CC0 Scenery Props ===", flush=True)
    for prop_id, target_h in PROP_TARGET_HEIGHTS.items():
        process_mint_prop(prop_id, RAW_PROPS_DIR / f"{prop_id}.glb", OUT_PROPS_DIR / f"{prop_id}.glb", target_h)

    print("=== 4. Sculpting & Exporting Custom Blender Motorsport Props ===", flush=True)
    build_and_export_custom_motorsport_props()

    if TEX_OPT_DIR.exists():
        shutil.rmtree(TEX_OPT_DIR)

    print("BLENDER ASSET PIPELINE COMPLETE", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        import traceback
        traceback.print_exc()
        sys.exit(1)
