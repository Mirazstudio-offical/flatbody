#!/usr/bin/env python3
"""Generates a crisp tank icon.png and packs docs/mods/tank into public/mods/heavy-tank-t72.zip."""
import pathlib
import struct
import zipfile
import zlib


def make_tank_icon_png(path: pathlib.Path, size: int = 128) -> None:
    pixels = bytearray(size * size * 4)

    def put_px(x: int, y: int, r: int, g: int, b: int, a: int = 255) -> None:
        if 0 <= x < size and 0 <= y < size:
            i = (y * size + x) * 4
            pixels[i] = r
            pixels[i + 1] = g
            pixels[i + 2] = b
            pixels[i + 3] = a

    def fill_rect(x0: int, y0: int, w: int, h: int, r: int, g: int, b: int, a: int = 255) -> None:
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                put_px(x, y, r, g, b, a)

    def fill_circle(cx: int, cy: int, rad: int, r: int, g: int, b: int, a: int = 255) -> None:
        r2 = rad * rad
        for y in range(cy - rad, cy + rad + 1):
            for x in range(cx - rad, cx + rad + 1):
                if (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2:
                    put_px(x, y, r, g, b, a)

    # Obsidian background + amber border
    fill_rect(0, 0, size, size, 20, 20, 22, 255)
    fill_rect(4, 4, size - 8, 3, 201, 146, 43, 255)
    fill_rect(4, size - 7, size - 8, 3, 201, 146, 43, 255)
    fill_rect(4, 4, 3, size - 8, 201, 146, 43, 255)
    fill_rect(size - 7, 4, 3, size - 8, 201, 146, 43, 255)

    # Tracks
    fill_rect(22, 74, 84, 18, 39, 39, 42, 255)
    for wx in range(30, 102, 14):
        fill_circle(wx, 83, 6, 100, 116, 139, 255)
        fill_circle(wx, 83, 3, 30, 41, 59, 255)

    # Armored hull
    fill_rect(20, 58, 86, 17, 75, 88, 56, 255)
    fill_rect(22, 56, 72, 4, 96, 112, 72, 255)

    # Turret + 125mm gun barrel
    fill_rect(38, 42, 42, 16, 62, 74, 46, 255)
    fill_rect(76, 47, 40, 5, 88, 102, 66, 255)
    fill_rect(92, 45, 10, 9, 75, 88, 56, 255)
    fill_rect(46, 37, 14, 5, 224, 171, 69, 255)

    # Encode RGBA PNG
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        start = y * size * 4
        raw.extend(pixels[start:start + size * 4])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    path.write_bytes(png)


root = pathlib.Path(__file__).resolve().parent.parent
source = root / 'docs/mods/tank'
make_tank_icon_png(source / 'icon.png')

target = root / 'public/mods/heavy-tank-t72.zip'
target.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(p for p in source.rglob('*') if p.is_file()):
        info = zipfile.ZipInfo(path.relative_to(source).as_posix(), (2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(info, path.read_bytes())

print(f'Packed {target} ({target.stat().st_size} bytes)')
