#!/usr/bin/env python3
"""T10 原生 Blender 渲染脚本（参数化）：Sculta GLB → 三点柔光摄影棚 → 环绕相机 + 轴向爆炸。

用法（由 blender.mjs 以参数形式调用，Blender 后 -- 之后）：
  blender --background --python blender_render_scene.py -- \
    --glb <abs.glb> --out-dir <frames_dir> --engine CYCLES|BLENDER_EEVEE_NEXT \
    --width 1280 --height 720 --fps 30 --frames 150 --samples 32 --threads 6 \
    [--explode-start 52] [--explode-end 96] [--labels ...]

输出：<out-dir>/frame_%04d.png 序列（PNG），由上层 FFmpeg 终合成。
材质：按零件名映射 PBR（base_plate 阳极氧化黑铝 / spur_gear 拉丝黄铜 / flange_hub 冰蓝钢）。
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--out-dir", required=True)
    p.add_argument("--engine", default="CYCLES")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--frames", type=int, default=150)
    p.add_argument("--samples", type=int, default=32)
    p.add_argument("--threads", type=int, default=6)
    p.add_argument("--explode-start", type=int, default=None)
    p.add_argument("--explode-end", type=int, default=None)
    p.add_argument("--collapse-start", type=int, default=None)
    return p.parse_args(argv)


def make_material(name, base_color, metallic, roughness):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def assign_materials(objects):
    presets = {
        "base_plate": ((0.09, 0.1, 0.13), 0.85, 0.42),
        "spur_gear": ((0.72, 0.55, 0.2), 0.95, 0.3),
        "flange_hub": ((0.55, 0.68, 0.85), 0.9, 0.26),
        "lens_barrel": ((0.1, 0.11, 0.13), 0.9, 0.3),
        "bracket_shell": ((0.2, 0.24, 0.3), 0.8, 0.4),
    }
    default = ((0.35, 0.38, 0.44), 0.85, 0.35)
    for obj in objects:
        color, metallic, roughness = presets.get(obj.name, default)
        mat = make_material(f"{obj.name}_PBR", color, metallic, roughness)
        if obj.data and hasattr(obj.data, "materials"):
            obj.data.materials.clear()
            obj.data.materials.append(mat)


def smoothstep01(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def main():
    args = parse_args()
    if args.explode_start is None: args.explode_start = max(1, int(args.frames * 0.35))
    if args.explode_end is None: args.explode_end = max(args.explode_start + 1, int(args.frames * 0.64))
    if args.collapse_start is None: args.collapse_start = max(args.explode_end + 1, int(args.frames * 0.79))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))

    imported = [o for o in list(bpy.context.scene.objects) if o.type == "MESH"]
    if not imported:
        raise RuntimeError("GLB 未导入任何网格对象")

    # 归一化：整体包围盒居中 + 缩放到 ~3.4 单位（与画廊取景一致）
    def bbox_center_size(objects):
        mins = [math.inf] * 3
        maxs = [-math.inf] * 3
        for o in objects:
            for corner in o.bound_box:
                v = o.matrix_world @ __import__("mathutils").Vector(corner)
                for i in range(3):
                    mins[i] = min(mins[i], v[i])
                    maxs[i] = max(maxs[i], v[i])
        center = [(mins[i] + maxs[i]) / 2 for i in range(3)]
        size = [maxs[i] - mins[i] for i in range(3)]
        return center, size

    center, size = bbox_center_size(imported)
    max_dim = max(size) or 1.0
    scale = 3.4 / max_dim
    # 每零件组（顶层导入对象）记录其中心（世界空间，已缩放位移）
    groups = []
    for o in imported:
        c = [0.0, 0.0, 0.0]
        for corner in o.bound_box:
            v = o.matrix_world @ __import__("mathutils").Vector(corner)
            for i in range(3):
                c[i] += v[i]
        c = [x / 8 for x in c]
        groups.append({"obj": o, "center": c})

    root = bpy.data.objects.new("cad_root", None)
    bpy.context.scene.collection.objects.link(root)
    for g in groups:
        o = g["obj"]
        o.parent = root
        o.location = [(o.location[i] - center[i]) * scale for i in range(3)]
        o.scale = [s * scale for s in o.scale]
        g["base_loc"] = list(o.location)  # 处方修复：居中缩放写完后再保存基准位
    root.location = (0, 0, -0.4)

    assign_materials(imported)

    # 摄影台（深色磨砂面 + 背景）
    bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, -1.55))
    floor = bpy.context.active_object
    floor.name = "studio_floor"
    floor_mat = make_material("studio_floor", (0.05, 0.055, 0.07), 0.1, 0.85)
    floor.data.materials.append(floor_mat)
    # 无缝弧形背景（cyclorama）：大半径圆柱内壁贴合地面边缘，消除地平线硬缝
    bpy.ops.mesh.primitive_cylinder_add(radius=26, depth=16, location=(0, 14, 5), vertices=48)
    cyc = bpy.context.active_object
    cyc.name = "studio_cyclorama"
    cyc.scale = (1, 1, 1)
    cyc.data.materials.append(make_material("studio_cyclorama", (0.045, 0.05, 0.065), 0.05, 0.92))
    # 只显示内壁（背面剔除由材质决定）；圆柱底缘与地面交界处以暗色融合
    # 三点柔光
    def area_light(name, loc, rot, energy, size=4.0, color=(1, 1, 1)):
        data = bpy.data.lights.new(name, type="AREA")
        data.energy = energy
        data.shape = "RECTANGLE"
        data.size = size
        data.size_y = size * 0.65
        data.color = color
        obj = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = rot
        return obj

    area_light("Key", (3.2, -3.4, 4.2), (math.radians(52), 0, math.radians(38)), 1200, 5.0)
    area_light("Fill", (-3.6, -2.2, 1.8), (math.radians(68), 0, math.radians(-48)), 450, 4.0, (0.75, 0.85, 1.0))
    area_light("Rim", (0.4, 3.8, 3.4), (math.radians(115), 0, math.radians(180)), 900, 4.0, (0.65, 0.78, 1.0))

    # 环境（弱_hdr 替代：世界背景低强度）
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.02, 0.025, 0.04, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

    # 相机环绕关键帧（绕 Z 轴，由半径/高度函数生成，逐帧烘焙为关键帧）
    cam_data = bpy.data.cameras.new("OrbitCam")
    cam_data.lens = 42
    cam = bpy.data.objects.new("OrbitCam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = args.frames
    scene.render.fps = args.fps
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    scene.render.engine = args.engine
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(os.path.abspath(args.out_dir), "frame_")
    if args.engine == "CYCLES":
        scene.cycles.samples = max(4, args.samples // 2)
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = 0.08
        scene.cycles.use_denoising = True
        try:
            denoiser = scene.cycles.denoiser
        except Exception:
            pass
        scene.cycles.device = "CPU"
        scene.render.threads_mode = "FIXED"
        scene.render.threads = args.threads
        scene.cycles.max_bounces = 4
        scene.cycles.transparent_max_bounces = 2
    else:
        # EEVEE：taa 16 采样（探针实测单帧 ~0.4s 量级，150 帧远低于 90s 红线）
        try:
            scene.eevee.taa_render_samples = max(1, args.samples)
            try:
                scene.eevee.use_raytracing = False
            except Exception:
                pass
            scene.eevee.use_shadows = True
            try:
                scene.eevee.shadow_resolution_scale = 0.75
            except Exception:
                pass
            scene.eevee.use_gtao = False
        except Exception:
            pass
        scene.render.threads_mode = "AUTO"

    # 爆炸幅度：组中心高度（Z）相对中点 → 沿 Z（Blender Z-up）与 X 轻微错开
    centers_z = [g["center"][2] for g in groups] if groups else [0]
    mid_z = sum(centers_z) / max(1, len(centers_z))
    for idx, g in enumerate(groups):
        dz = max(-1.15, min(1.15, (g["center"][2] - mid_z) / max_dim * 3.4 * 0.55))
        dx = max(-0.3, min(0.3, (g["center"][0] - center[0]) / max_dim * 0.4))
        g["dy"] = dz * 2.2
        g["dx"] = dx

    def explode_factor(frame):
        up = smoothstep01((frame - args.explode_start) / max(1, (args.explode_end - args.explode_start)))
        down = 1.0 - smoothstep01((frame - args.collapse_start) / max(1, (args.frames - args.collapse_start)))
        return min(up, down)

    for frame in range(1, args.frames + 1):
        f = explode_factor(frame)
        yaw = -0.9 + (frame / args.frames) * 1.5
        radius = max(9.5, 10.6 - f * 0.4)
        height = 2.6 + math.sin(frame * 0.02) * 0.25 + f * 0.35
        cam.location = (math.sin(yaw) * radius, -math.cos(yaw) * radius, height)
        # look-at 原点附近
        look_dir = Vector((0, 0, 0.15)) - cam.location
        cam.rotation_euler = look_dir.to_track_quat("-Z", "Y").to_euler()
        cam.keyframe_insert(data_path="location", frame=frame)
        cam.keyframe_insert(data_path="rotation_euler", frame=frame)
        for g in groups:
            o = g["obj"]
            base = g["base_loc"]
            o.location = (base[0] + g["dx"] * f, base[1], base[2] + g["dy"] * f)
            o.keyframe_insert(data_path="location", frame=frame)

    scene.frame_set(1)
    bpy.ops.render.render(animation=True)
    print(f"BLENDER_RENDER_DONE frames={args.frames} engine={args.engine} out={os.path.abspath(args.out_dir)}")


if __name__ == "__main__":
    main()
