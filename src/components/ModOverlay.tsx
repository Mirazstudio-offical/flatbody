/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useSyncExternalStore } from 'react';
import { subscribeModSession, getModSessionVersion, getModPanels, pressModButton, type ModPanel } from '../mods/modSession';

const CORNERS: Record<ModPanel['corner'], React.CSSProperties> = {
  tl: { left: 12, top: 96 },
  tr: { right: 12, top: 200 },
  bl: { left: 12, bottom: 96 },
  br: { right: 12, bottom: 96 }
};

/** Drawing layer and panels of running mods. Each panel is labelled with the mod name so players can tell its source (a label, not a security boundary). */
export const ModOverlay: React.FC<{ canvasRef: React.Ref<HTMLCanvasElement>; visible: boolean }> = ({ canvasRef, visible }) => {
  useSyncExternalStore(subscribeModSession, getModSessionVersion);
  const panels = getModPanels();
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30, display: visible ? 'block' : 'none' }}>
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', touchAction: 'auto' }} />
      {(Object.keys(CORNERS) as ModPanel['corner'][]).map(corner => {
        const list = panels.filter(p => p.corner === corner);
        if (!list.length) return null;
        return (
          <div key={corner} style={{ position: 'absolute', ...CORNERS[corner], display: 'flex', flexDirection: 'column', gap: 8, width: 220, maxHeight: '45%', overflowY: 'auto', pointerEvents: 'auto' }}>
            {list.map(p => (
              <div key={p.modId + '/' + p.id} style={{ background: 'rgba(20,20,22,.88)', border: '1px solid rgba(201,146,43,.4)', borderRadius: 10, padding: '8px 10px', color: '#e9e6df', font: "13px 'Barlow',system-ui,sans-serif", fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                <div style={{ fontSize: 11, color: '#e0ab45' }}>Мод: {p.modName}</div>
                {p.title && <div style={{ font: "700 17px 'Barlow Condensed',sans-serif", textTransform: 'uppercase', letterSpacing: '.06em' }}>{p.title}</div>}
                {p.lines.map((line, i) => <div key={i}>{line}</div>)}
                {p.buttons.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {p.buttons.map(b => (
                      <button
                        key={b.id}
                        // Keep focus on the game so that Space and Enter do not press the button again
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => pressModButton(p.modId, p.id, b.id)}
                        style={{ padding: '6px 12px', borderRadius: 8, background: 'rgba(201,146,43,.2)', border: '1px solid rgba(201,146,43,.6)', color: '#f0c264', fontWeight: 600, cursor: 'pointer' }}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};
