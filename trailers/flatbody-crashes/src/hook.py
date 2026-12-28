# SPDX-License-Identifier: PolyForm-Strict-1.0.0
# Adds the capture hook to a throwaway copy of src/App.tsx. Never run on the real checkout.
import sys

p = sys.argv[1]
s = open(p, encoding='utf-8').read()
a = "        camera.zoom += (camera.targetZoom - camera.zoom) * 4.5 * dt;\n"
assert s.count(a) == 1, 'camera update line not found in App.tsx'
b = a + """        { const cap = (window as any).__cap ??= {};
          cap.host = modHostImpl; cap.exit = handleEnterExitVehicle; cap.world = worldRef.current;
          cap.player = playerRef.current; cap.camera = camera; cap.input = inputRef.current;
          cap.TrainSystem = TrainSystem;
          if (cap.tick) cap.tick(); }
"""
open(p, 'w', encoding='utf-8').write(s.replace(a, b))
