#!/usr/bin/env python3
"""
UMA Character Rig and Mesh Quality Audit Script
Runs headlessly in Blender 5.x to extract topological, skeletal, and skinning diagnostics.
"""

import sys
import json
import os
import bpy
import bmesh
from mathutils import Vector

def clean_scene():
    """Clear all objects and orphaned data blocks."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

def audit_mesh_object(obj):
    """Deeply inspect a mesh object for manifoldness, topology, UVs, and vertex groups."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Topology checks
    total_verts = len(bm.verts)
    total_edges = len(bm.edges)
    total_faces = len(bm.faces)

    tri_faces = sum(1 for f in bm.faces if len(f.verts) == 3)
    quad_faces = sum(1 for f in bm.faces if len(f.verts) == 4)
    ngon_faces = sum(1 for f in bm.faces if len(f.verts) > 4)

    non_manifold_edges = [e.index for e in bm.edges if not e.is_manifold]
    boundary_edges = [e.index for e in bm.edges if e.is_boundary]
    wire_edges = [e.index for e in bm.edges if e.is_wire]
    loose_verts = [v.index for v in bm.verts if len(v.link_edges) == 0]

    # UV layer check
    uv_layer_count = len(mesh.uv_layers)
    active_uv = mesh.uv_layers.active.name if mesh.uv_layers.active else None

    # Vertex group / skinning audit
    vgroup_names = [vg.name for vg in obj.vertex_groups]
    unweighted_verts = 0
    max_influences_per_vert = 0
    over_4_influences_count = 0

    dvert_lay = bm.verts.layers.deform.active
    if dvert_lay:
        for v in bm.verts:
            dvert = v[dvert_lay]
            influences = len(dvert)
            if influences == 0:
                unweighted_verts += 1
            if influences > max_influences_per_vert:
                max_influences_per_vert = influences
            if influences > 4:
                over_4_influences_count += 1

    bm.free()

    # Bounding box in meters
    bbox_corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    min_corner = Vector((min(c.x for c in bbox_corners), min(c.y for c in bbox_corners), min(c.z for c in bbox_corners)))
    max_corner = Vector((max(c.x for c in bbox_corners), max(c.y for c in bbox_corners), max(c.z for c in bbox_corners)))
    dimensions = max_corner - min_corner

    # Materials check
    materials = []
    for slot in obj.material_slots:
        mat = slot.material
        if mat:
            nodes = mat.node_tree.nodes if mat.use_nodes and mat.node_tree else []
            tex_nodes = [n.image.name for n in nodes if n.type == 'TEX_IMAGE' and n.image]
            materials.append({
                "name": mat.name,
                "textures": tex_nodes,
                "use_nodes": mat.use_nodes,
            })

    return {
        "mesh_name": obj.name,
        "total_verts": total_verts,
        "total_edges": total_edges,
        "total_faces": total_faces,
        "topology": {
            "tris": tri_faces,
            "quads": quad_faces,
            "ngons": ngon_faces,
            "tri_quad_ratio": f"{tri_faces}:{quad_faces}",
            "non_manifold_edges_count": len(non_manifold_edges),
            "boundary_edges_count": len(boundary_edges),
            "wire_edges_count": len(wire_edges),
            "loose_verts_count": len(loose_verts),
        },
        "uv_layers": {
            "count": uv_layer_count,
            "active": active_uv,
        },
        "skinning": {
            "vertex_groups_count": len(vgroup_names),
            "vertex_groups_sample": vgroup_names[:12],
            "unweighted_verts": unweighted_verts,
            "max_influences_per_vert": max_influences_per_vert,
            "verts_with_over_4_influences": over_4_influences_count,
        },
        "dimensions_meters": {
            "width_x": round(dimensions.x, 3),
            "height_z": round(dimensions.z, 3),
            "depth_y": round(dimensions.y, 3),
        },
        "materials": materials,
    }

def audit_armature(arm_obj):
    """Inspect bone structure, lengths, and hierarchy."""
    arm = arm_obj.data
    bones = arm.bones
    bone_names = [b.name for b in bones]
    root_bones = [b.name for b in bones if not b.parent]

    key_joints = [
        "mixamorigHips", "Hips",
        "mixamorigLeftArm", "LeftArm",
        "mixamorigLeftForeArm", "LeftForeArm",
        "mixamorigLeftHand", "LeftHand",
        "mixamorigLeftUpLeg", "LeftUpLeg",
        "mixamorigLeftLeg", "LeftLeg",
        "mixamorigLeftFoot", "LeftFoot",
    ]

    key_joints_found = [j for j in key_joints if j in bone_names]

    return {
        "armature_name": arm_obj.name,
        "bone_count": len(bones),
        "root_bones": root_bones,
        "key_joints_found": key_joints_found,
    }

def inspect_file(filepath):
    """Import GLB file into fresh scene and audit."""
    print(f"Loading {filepath} ...")
    clean_scene()
    bpy.ops.import_scene.gltf(filepath=filepath)

    mesh_reports = []
    armature_reports = []

    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            mesh_reports.append(audit_mesh_object(obj))
        elif obj.type == 'ARMATURE':
            armature_reports.append(audit_armature(obj))

    return {
        "filepath": filepath,
        "filename": os.path.basename(filepath),
        "armatures": armature_reports,
        "meshes": mesh_reports,
    }

def main():
    args = sys.argv
    if "--" in args:
        target_files = args[args.index("--") + 1:]
    else:
        target_files = []

    if not target_files:
        print("Usage: blender -b -P inspect_mesh_and_rig.py -- <file1.glb> [<file2.glb> ...]")
        return

    results = []
    for f in target_files:
        if os.path.exists(f):
            report = inspect_file(f)
            results.append(report)
        else:
            print(f"File not found: {f}", file=sys.stderr)

    output_json = json.dumps(results, indent=2)
    print("\n" + "="*40 + " AUDIT REPORT " + "="*40)
    print(output_json)
    print("="*94)

    out_path = "/home/jim/projects/uma_forms_app_assets/reports/character_inspection.json"
    try:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w") as fp:
            fp.write(output_json)
        print(f"\nWrote report to {out_path}")
    except Exception as e:
        print(f"Could not write report to file: {e}")

if __name__ == "__main__":
    main()
