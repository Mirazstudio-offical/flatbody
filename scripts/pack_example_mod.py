#!/usr/bin/env python3
"""Packs docs/mods/example into public/mods/example-mod.zip (run after editing the example)."""
import pathlib, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
source = root / 'docs/mods/example'
target = root / 'public/mods/example-mod.zip'
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(p for p in source.rglob('*') if p.is_file()):
        info = zipfile.ZipInfo(path.relative_to(source).as_posix(), (2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(info, path.read_bytes())
