"""Bake the selected Cloud by Quaternius (CC0) into the Meadow Ridge sky.
Original model: https://poly.pizza/m/KdFNOVn1Gf
"""
import json
import math
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw


assets = Path(__file__).resolve().parents[1]
data = (assets / "Countryside_Assets/quaternius-cloud.glb").read_bytes()
json_size = struct.unpack_from("<I", data, 12)[0]
document = json.loads(data[20:20 + json_size])
binary_start = 28 + json_size


def accessor(index):
    entry = document["accessors"][index]
    view = document["bufferViews"][entry["bufferView"]]
    offset = binary_start + view.get("byteOffset", 0) + entry.get("byteOffset", 0)
    dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[entry["componentType"]]
    columns = {"VEC3": 3, "SCALAR": 1}[entry["type"]]
    return np.frombuffer(data, dtype, entry["count"] * columns, offset).reshape(-1, columns)


primitive = document["meshes"][0]["primitives"][0]
triangles = accessor(primitive["indices"]).reshape(-1, 3)
# The source node turns the mesh -90 degrees about X.
world = accessor(primitive["attributes"]["POSITION"])[:, [0, 2, 1]].copy()
world[:, 2] *= -1


def cloud_view(yaw):
    c, s = math.cos(yaw), math.sin(yaw)
    vertices = world @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    up = vertices[:, 1] * .985 + vertices[:, 2] * .17
    depth = vertices[:, 2] * .985 - vertices[:, 1] * .17
    xy = np.column_stack([vertices[:, 0], -up])
    xy = (xy - xy.min(axis=0)) * 36000 + 3
    sprite = Image.new("RGBA", tuple(np.ceil(xy.max(axis=0) + 3).astype(int)))
    draw = ImageDraw.Draw(sprite)
    for face in triangles[depth[triangles].mean(axis=1).argsort()]:
        a, b, c = vertices[face]
        normal = np.cross(b - a, c - a)
        normal /= max(np.linalg.norm(normal), 1e-12)
        light = np.clip(.35 + .58 * np.dot(normal, [-.42, .82, .35]), 0, 1)
        color = np.array([200, 211, 218]) + light * np.array([54, 42, 32])
        draw.polygon([tuple(xy[i]) for i in face], fill=tuple(color.astype(int)) + (255,))
    return sprite


panorama = Image.new("RGBA", (4096, 512))
placements = [(221,344,173), (543,419,99), (980,337,235), (1500,382,170),
              (2230,338,224), (2750,414,150), (3450,333,180), (3890,390,120)]
for i, (x, y, sample_width) in enumerate(placements):
    sprite = cloud_view(i * .7)
    width = round(sample_width * 1.14)
    height = round(sample_width * sprite.height / sprite.width * .90)
    sprite = sprite.resize((width, height), Image.Resampling.LANCZOS)
    panorama.alpha_composite(sprite, (x - width // 2, y - height // 2))

panorama.save(assets.parent / "dist/assets/meadow-day-clouds.webp", quality=95)
