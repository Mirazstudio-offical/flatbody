/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  Download,
  Film,
  Maximize2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { useTopmostEscape } from './gameUi';
import replayStudioCss from './replayStudio.css?inline';
import {
  deleteReplayRecording,
  formatReplayBytes,
  listReplayMetas,
  loadReplayRecording,
  renameReplayRecording,
} from '../replayStorage';
import { createDefaultCameraSettings, ReplayPlaybackSession } from '../replayPlayback';
import { isWebCodecsWebmSupported, OfflineWebmVideoWriter } from '../webmMuxer';
import { isWebCodecsMp4Supported, OfflineMp4VideoWriter } from '../mp4Muxer';
import type {
  ReplayCameraMark,
  ReplayCameraMode,
  ReplayCameraSettings,
  ReplayMetadata,
  ReplayRecording,
} from '../replayTypes';

interface ReplayStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSelectedId?: string | null;
}

const CAMERA_MODES: Array<{ id: ReplayCameraMode; label: string }> = [
  { id: 'game', label: 'Игровая' },
  { id: 'follow_player', label: 'За игроком' },
  { id: 'chase_car', label: 'Бортовая авто' },
  { id: 'cinematic_orbit', label: 'Орбита' },
  { id: 'tripod_track', label: 'Штатив' },
  { id: 'free', label: 'Свободная' },
];

const RESOLUTIONS = [
  { id: 'hd', label: '1280×720', width: 1280, height: 720 },
  { id: 'fhd', label: '1920×1080', width: 1920, height: 1080 },
  { id: 'sd', label: '640×360', width: 640, height: 360 },
];

const PACE_OPTIONS: Array<{ fps: 3 | 5 | 10 | 0; label: string }> = [
  { fps: 3, label: '3 к/с' },
  { fps: 5, label: '5 к/с' },
  { fps: 10, label: '10 к/с' },
  { fps: 0, label: 'Макс.' },
];

const TARGET_FPS_OPTIONS: Array<24 | 30 | 60> = [24, 30, 60];

function formatTime(sec: number, showTenths = false): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  const whole = Math.floor(rem);
  const mm = String(mins).padStart(2, '0');
  const ss = String(whole).padStart(2, '0');
  if (!showTenths) return `${mm}:${ss}`;
  const tenths = Math.floor((rem - whole) * 10);
  return `${mm}:${ss}.${tenths}`;
}

const ReplayStudioContent: React.FC<{
  onClose: () => void;
  initialSelectedId?: string | null;
}> = ({ onClose, initialSelectedId }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fullscreenCanvasRef = useRef<HTMLCanvasElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);

  const [entered, setEntered] = useState(false);
  const [metas, setMetas] = useState<ReplayMetadata[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [loadingReplay, setLoadingReplay] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [recording, setRecording] = useState<ReplayRecording | null>(null);
  const sessionRef = useRef<ReplayPlaybackSession | null>(null);

  // Playback & timeline selection state
  const [currentTime, setCurrentTime] = useState(0);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [ultraPreview, setUltraPreview] = useState(true);

  // Camera state
  const [camSettings, setCamSettings] = useState<ReplayCameraSettings>(() => createDefaultCameraSettings());
  const [cameraMarks, setCameraMarks] = useState<ReplayCameraMark[]>([]);

  // Render settings
  const [targetFps, setTargetFps] = useState<24 | 30 | 60>(24);
  const [renderPaceFps, setRenderPaceFps] = useState<3 | 5 | 10 | 0>(5);
  const [resId, setResId] = useState<string>('hd');
  const [exportFormat, setExportFormat] = useState<'mp4' | 'webm'>('mp4');
  const [mp4Supported, setMp4Supported] = useState<boolean>(true);

  // Export & fullscreen slow-pace render state
  const [isRenderingExport, setIsRenderingExport] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ frame: number; total: number; etaSec: number } | null>(null);
  const [exportResult, setExportResult] = useState<{ url: string; fileName: string; frames: number; blob: Blob; mimeType: string } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const cancelExportRef = useRef(false);

  const [fullscreenRender, setFullscreenRender] = useState<{
    phase: 'countdown' | 'playing';
    countdown: number;
    frame: number;
    total: number;
  } | null>(null);
  const cancelFullscreenRef = useRef(false);

  // List item rename / delete state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Free camera drag ref
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => gmRef.current), []);

  const handleEscape = useCallback(() => {
    if (fullscreenRender) {
      cancelFullscreenRef.current = true;
      setFullscreenRender(null);
      return;
    }
    if (isRenderingExport) {
      cancelExportRef.current = true;
      return;
    }
    onClose();
  }, [fullscreenRender, isRenderingExport, onClose]);

  useTopmostEscape(handleEscape);

  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => cancelAnimationFrame(raf);
  }, []);

  const refreshMetas = useCallback(async (selectFallback = true) => {
    setLoadingList(true);
    const list = await listReplayMetas();
    setMetas(list);
    setLoadingList(false);
    if (selectFallback) {
      setSelectedId(prev => {
        if (prev && list.some(m => m.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    }
  }, []);

  useEffect(() => {
    void refreshMetas(true);
  }, [refreshMetas]);

  // Dispose export blob URL on replace/unmount
  useEffect(() => {
    return () => {
      if (exportResult?.url) URL.revokeObjectURL(exportResult.url);
    };
  }, [exportResult]);

  // Load selected replay & build ReplayPlaybackSession
  useEffect(() => {
    let cancelled = false;
    setIsPlaying(false);
    setLoadError(null);
    setExportResult(null);
    setExportError(null);

    if (sessionRef.current) {
      sessionRef.current.dispose();
      sessionRef.current = null;
    }
    setRecording(null);

    if (!selectedId) return;

    (async () => {
      setLoadingReplay(true);
      try {
        const rec = await loadReplayRecording(selectedId);
        if (cancelled) return;
        if (!rec || rec.frames.length < 2) {
          setLoadError('Запись повреждена или содержит слишком мало кадров');
          setLoadingReplay(false);
          return;
        }
        const sess = await ReplayPlaybackSession.create(rec);
        if (cancelled) {
          sess.dispose();
          return;
        }
        sessionRef.current = sess;
        setRecording(rec);
        const minT = rec.frames[0].t;
        const maxT = rec.frames[rec.frames.length - 1].t;
        setCurrentTime(minT);
        setStartSec(minT);
        setEndSec(maxT);
        setCameraMarks([]);
        setCamSettings(createDefaultCameraSettings(rec.frames[0]));
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Ошибка загрузки записи');
        }
      } finally {
        if (!cancelled) setLoadingReplay(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    return () => {
      if (sessionRef.current) {
        sessionRef.current.dispose();
        sessionRef.current = null;
      }
    };
  }, []);

  const durationSec = useMemo(() => {
    if (!recording || recording.frames.length === 0) return 0;
    return Math.max(0.1, recording.frames[recording.frames.length - 1].t);
  }, [recording]);

  // Draw current preview frame to previewCanvasRef
  const drawPreviewFrame = useCallback(
    (timeVal: number) => {
      const sess = sessionRef.current;
      const targetCanvas = previewCanvasRef.current;
      if (!sess || !targetCanvas || isRenderingExport || fullscreenRender) return;

      const previewW = 800;
      const previewH = 450;
      sess.setOutputSize(previewW, previewH, 1);
      const rendered = sess.renderFrame(timeVal, camSettings, cameraMarks, {
        forceUltra: ultraPreview,
      });

      if (targetCanvas.width !== rendered.width || targetCanvas.height !== rendered.height) {
        targetCanvas.width = rendered.width;
        targetCanvas.height = rendered.height;
      }
      const ctx = targetCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(rendered, 0, 0);
      }
    },
    [camSettings, cameraMarks, ultraPreview, isRenderingExport, fullscreenRender]
  );

  useEffect(() => {
    drawPreviewFrame(currentTime);
  }, [currentTime, recording, drawPreviewFrame]);

  // Preview playback loop (loops within selected [startSec .. endSec])
  useEffect(() => {
    if (!isPlaying || !recording || isRenderingExport || fullscreenRender) return;
    let rafId = 0;
    let lastTs = performance.now();
    const minT = startSec;
    const maxT = Math.max(minT + 0.05, endSec);

    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      setCurrentTime(prev => {
        let next = prev + dt;
        if (next > maxT || next < minT) next = minT;
        return next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, recording, startSec, endSec, isRenderingExport, fullscreenRender]);

  // Timeline click/scrub
  const handleTimelinePointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!timelineRef.current || durationSec <= 0) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      setIsPlaying(false);
      setCurrentTime(ratio * durationSec);
    },
    [durationSec]
  );

  // Interactive drag pan on preview viewport
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isRenderingExport || fullscreenRender || !recording) return;
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !recording) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

    setCamSettings(prev => {
      if (prev.mode === 'free') {
        const zoom = Math.max(0.25, prev.freeZoom || 0.9);
        const cos = Math.cos(-prev.freeAngle);
        const sin = Math.sin(-prev.freeAngle);
        const wx = (dx * cos - dy * sin) / zoom;
        const wy = (dx * sin + dy * cos) / zoom;
        return { ...prev, freeX: prev.freeX - wx, freeY: prev.freeY - wy };
      }
      if (prev.mode === 'tripod_track') {
        return { ...prev, tripodX: prev.tripodX - dx * 1.4, tripodY: prev.tripodY - dy * 1.4 };
      }
      // Auto-switch from locked modes into Free camera on drag starting at current frame camera
      const frame =
        recording.frames.find(f => f.t >= currentTime) ||
        recording.frames[recording.frames.length - 1];
      const baseZoom = frame.camera.zoom || 0.9;
      return {
        ...prev,
        mode: 'free',
        freeX: frame.camera.x - dx / baseZoom,
        freeY: frame.camera.y - dy / baseZoom,
        freeZoom: baseZoom * (prev.zoomOverride || 1),
        freeAngle: frame.camera.angle,
      };
    });
  };

  const handleCanvasPointerUp = () => {
    dragRef.current.active = false;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!recording || isRenderingExport || fullscreenRender) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.09;
    setCamSettings(prev => {
      if (prev.mode === 'free') {
        return {
          ...prev,
          freeZoom: Math.max(0.25, Math.min(3.0, Number((prev.freeZoom * factor).toFixed(3)))),
        };
      }
      return {
        ...prev,
        zoomOverride: Math.max(0.35, Math.min(2.5, Number((prev.zoomOverride * factor).toFixed(3)))),
      };
    });
  };

  const addCameraMarkHere = () => {
    const modeLabel = CAMERA_MODES.find(m => m.id === camSettings.mode)?.label || 'Камера';
    const mark: ReplayCameraMark = {
      id: `cm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      timeSec: Number(currentTime.toFixed(2)),
      label: modeLabel,
      settings: { ...camSettings },
    };
    setCameraMarks(prev => [...prev, mark].sort((a, b) => a.timeSec - b.timeSec));
  };

  const snapFreeCamToSubject = () => {
    if (!recording) return;
    const frame =
      recording.frames.find(f => f.t >= currentTime) || recording.frames[recording.frames.length - 1];
    setCamSettings(prev => ({
      ...prev,
      freeX: frame.player.x,
      freeY: frame.player.y,
      tripodX: frame.player.x + 170,
      tripodY: frame.player.y + 120,
      freeAngle: frame.camera.angle,
      freeZoom: frame.camera.zoom,
    }));
  };

  const selectedResolution = useMemo(
    () => RESOLUTIONS.find(r => r.id === resId) || RESOLUTIONS[0],
    [resId]
  );

  const momentDuration = Math.max(0.1, endSec - startSec);
  const totalRenderFrames = Math.max(1, Math.round(momentDuration * targetFps));
  const estimatedRenderTimeSec =
    renderPaceFps > 0 ? Math.ceil(totalRenderFrames / renderPaceFps) : Math.ceil(totalRenderFrames / 30);
  const speedupFactor = renderPaceFps > 0 ? (targetFps / renderPaceFps).toFixed(1) : '1.0';
  const webCodecsReady = useMemo(() => isWebCodecsWebmSupported(), []);

  useEffect(() => {
    let active = true;
    void isWebCodecsMp4Supported(selectedResolution.width, selectedResolution.height, targetFps).then(ok => {
      if (active) setMp4Supported(ok);
    });
    return () => {
      active = false;
    };
  }, [selectedResolution.width, selectedResolution.height, targetFps]);

  const canShareExport = useMemo(() => {
    if (!exportResult || typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      const f = new File([exportResult.blob], exportResult.fileName, { type: exportResult.mimeType });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  }, [exportResult]);

  const handleShareExport = async () => {
    if (!exportResult || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
    try {
      const file = new File([exportResult.blob], exportResult.fileName, { type: exportResult.mimeType });
      await navigator.share({ files: [file], title: exportResult.fileName });
    } catch {
      // User dismissed share sheet or browser canceled
    }
  };

  // Offline Ultra Renderer (slow-paced per user setting -> smooth native 24/30/60fps MP4 or WebM)
  const startOfflineVideoRender = async () => {
    const sess = sessionRef.current;
    if (!sess || !recording || isRenderingExport) return;

    setIsPlaying(false);
    setExportError(null);
    if (exportResult?.url) {
      URL.revokeObjectURL(exportResult.url);
      setExportResult(null);
    }

    cancelExportRef.current = false;
    setIsRenderingExport(true);
    setExportProgress({ frame: 0, total: totalRenderFrames, etaSec: estimatedRenderTimeSec });

    const { width, height } = selectedResolution;
    const isMp4 = exportFormat === 'mp4';
    const writer = isMp4
      ? new OfflineMp4VideoWriter(width, height, targetFps)
      : new OfflineWebmVideoWriter(width, height, targetFps);

    try {
      const ok = await writer.init();
      if (!ok) {
        throw new Error(
          isMp4
            ? 'Кодирование MP4 (H.264) не поддерживается в этом браузере. Попробуйте формат WebM или показ без UI'
            : 'Кодирование WebM (VP8/VP9) не поддерживается в этом браузере. Используйте полноэкранный показ без UI'
        );
      }

      sess.setOutputSize(width, height, 1);
      const minIntervalMs = renderPaceFps > 0 ? 1000 / renderPaceFps : 0;
      const startedAt = performance.now();

      for (let i = 0; i < totalRenderFrames; i++) {
        if (cancelExportRef.current) {
          throw new Error('Рендер остановлен пользователем');
        }
        const frameStart = performance.now();
        const t = Math.min(endSec, startSec + i / targetFps);
        const renderedCanvas = sess.renderFrame(t, camSettings, cameraMarks, { forceUltra: true });

        // Show live frame inside preview canvas
        const prevCanvas = previewCanvasRef.current;
        if (prevCanvas) {
          if (prevCanvas.width !== renderedCanvas.width || prevCanvas.height !== renderedCanvas.height) {
            prevCanvas.width = renderedCanvas.width;
            prevCanvas.height = renderedCanvas.height;
          }
          const ctx = prevCanvas.getContext('2d');
          if (ctx) ctx.drawImage(renderedCanvas, 0, 0);
        }

        await writer.addCanvasFrame(renderedCanvas, i);

        const elapsedMs = performance.now() - startedAt;
        const doneCount = i + 1;
        const avgPerFrame = elapsedMs / doneCount;
        const etaSec = Math.max(0, Math.ceil(((totalRenderFrames - doneCount) * Math.max(avgPerFrame, minIntervalMs)) / 1000));
        setExportProgress({ frame: doneCount, total: totalRenderFrames, etaSec });

        // Pace render so low-end CPU/GPU never freezes and thermal-throttles cleanly
        const frameSpent = performance.now() - frameStart;
        const waitMs = Math.max(4, minIntervalMs - frameSpent);
        await new Promise<void>(r => setTimeout(r, waitMs));
      }

      const blob = isMp4
        ? await (writer as OfflineMp4VideoWriter).finalizeBlob()
        : await (writer as OfflineWebmVideoWriter).finalizeBlob(Math.round((totalRenderFrames * 1000) / targetFps));
      const mimeType = isMp4 ? 'video/mp4' : 'video/webm';
      const ext = isMp4 ? 'mp4' : 'webm';
      const url = URL.createObjectURL(blob);
      const safeTitle = (recording.meta.title || 'flatbody_replay')
        .replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]+/g, '_')
        .slice(0, 40);
      const fileName = `${safeTitle}_${targetFps}fps_ultra.${ext}`;

      setExportResult({ url, fileName, frames: totalRenderFrames, blob, mimeType });

      // Trigger automatic download
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      writer.dispose();
      const msg = err instanceof Error ? err.message : 'Ошибка рендера видео';
      if (!cancelExportRef.current) {
        setExportError(msg);
      }
    } finally {
      setIsRenderingExport(false);
      setExportProgress(null);
      drawPreviewFrame(currentTime);
    }
  };

  // Fullscreen UI-less Slow-Pace Ultra Playback (for OBS/Phone capture + speedup in editor)
  const startFullscreenSlowRender = async () => {
    const sess = sessionRef.current;
    if (!sess || !recording || isRenderingExport) return;

    setIsPlaying(false);
    cancelFullscreenRef.current = false;
    const pace = renderPaceFps > 0 ? renderPaceFps : 24;
    const { width, height } = selectedResolution;

    setFullscreenRender({ phase: 'countdown', countdown: 3, frame: 0, total: totalRenderFrames });

    for (let c = 3; c >= 1; c--) {
      if (cancelFullscreenRef.current) return;
      setFullscreenRender({ phase: 'countdown', countdown: c, frame: 0, total: totalRenderFrames });
      await new Promise<void>(r => setTimeout(r, 900));
    }
    if (cancelFullscreenRef.current) return;

    setFullscreenRender({ phase: 'playing', countdown: 0, frame: 0, total: totalRenderFrames });
    sess.setOutputSize(width, height, 1);
    const stepDelayMs = 1000 / pace;

    for (let i = 0; i < totalRenderFrames; i++) {
      if (cancelFullscreenRef.current) break;
      const t0 = performance.now();
      const t = Math.min(endSec, startSec + i / targetFps);
      const rendered = sess.renderFrame(t, camSettings, cameraMarks, { forceUltra: true });
      const fsCanvas = fullscreenCanvasRef.current;
      if (fsCanvas) {
        if (fsCanvas.width !== rendered.width || fsCanvas.height !== rendered.height) {
          fsCanvas.width = rendered.width;
          fsCanvas.height = rendered.height;
        }
        const ctx = fsCanvas.getContext('2d');
        if (ctx) ctx.drawImage(rendered, 0, 0);
      }
      const spent = performance.now() - t0;
      const waitMs = Math.max(8, stepDelayMs - spent);
      await new Promise<void>(r => setTimeout(r, waitMs));
    }

    if (!cancelFullscreenRef.current) {
      await new Promise<void>(r => setTimeout(r, 500));
    }
    setFullscreenRender(null);
  };

  const handleConfirmDelete = async (id: string) => {
    await deleteReplayRecording(id);
    setConfirmDeleteId(null);
    await refreshMetas(true);
  };

  const handleCommitRename = async (id: string) => {
    if (renameValue.trim()) {
      await renameReplayRecording(id, renameValue.trim());
      await refreshMetas(false);
    }
    setRenamingId(null);
  };

  const playheadPct = durationSec > 0 ? Math.max(0, Math.min(100, (currentTime / durationSec) * 100)) : 0;
  const startPct = durationSec > 0 ? Math.max(0, Math.min(100, (startSec / durationSec) * 100)) : 0;
  const endPct = durationSec > 0 ? Math.max(startPct, Math.min(100, (endSec / durationSec) * 100)) : 100;

  if (fullscreenRender) {
    return (
      <div className="rs-fs-stage">
        <canvas ref={fullscreenCanvasRef} className="rs-fs-canvas" />
        {fullscreenRender.phase === 'countdown' && (
          <div className="rs-fs-countdown">
            <div className="cn" style={{ fontSize: 18, color: '#e0ab45', letterSpacing: '.1em' }}>
              Запустите запись экрана сейчас
            </div>
            <div className="cn num" style={{ fontSize: 64, fontWeight: 700, color: '#fff', lineHeight: 1 }}>
              {fullscreenRender.countdown}
            </div>
            <div className="mut" style={{ fontSize: 14 }}>
              Ультра {targetFps} к/с при темпе {renderPaceFps > 0 ? `${renderPaceFps} к/с` : 'макс.'} · Нажмите Esc для выхода
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div id="w" ref={wrapRef}>
      <div className={`bd${entered ? '' : ' gone'}`} />
      <div className={`gm${entered ? '' : ' gone'}`} ref={gmRef}>
        {/* Top bar */}
        <header className="top">
          <div className="top-l">
            <button
              className="chip back"
              onClick={handleEscape}
              aria-label="Закрыть студию повторов"
              title="Назад (Esc)"
            >
              <ChevronLeft size={20} color="#e0ab45" />
            </button>
            <div style={{ minWidth: 0 }}>
              <div className="cn ttl">Студия повторов</div>
              <div className="sub-top">
                Запись моментов, смена камер и покадровый Ультра-рендер без фризов
              </div>
            </div>
          </div>

          <div className="top-r">
            {recording && (
              <div className="chip">
                <span className="dot" style={{ background: '#e0ab45' }} />
                <span className="num" style={{ fontSize: 13.5 }}>
                  {recording.meta.mapName} · {formatTime(durationSec, true)} · {recording.frames.length} кадр.
                </span>
              </div>
            )}
            <button className="chip" onClick={handleEscape}>
              <X size={16} color="#a29e93" />
              <span className="cn" style={{ fontSize: 14, fontWeight: 700 }}>Закрыть</span>
            </button>
          </div>
        </header>

        {/* Main 3-column Workspace */}
        <main className="rs-body">
          {/* Column 1: Recordings List */}
          <section className="panel rs-col">
            <div className="rs-col-head">
              <div>
                <div className="cn rs-col-title">Записи геймплея</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="rs-col-meta num">{metas.length}</span>
                <button
                  className="btn btn-s btn-xs"
                  onClick={() => refreshMetas(false)}
                  title="Обновить список"
                  disabled={loadingList || isRenderingExport}
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>

            <div className="rs-list scroll">
              {loadingList && metas.length === 0 && (
                <div className="rs-empty">Загрузка записей...</div>
              )}
              {!loadingList && metas.length === 0 && (
                <div className="rs-empty">
                  <Film size={32} color="#6c685e" />
                  <div style={{ color: '#e9e6df', fontWeight: 600 }}>Сохранённых записей нет</div>
                  <div style={{ fontSize: 12.5 }}>
                    Нажмите кнопку записи в левом верхнем углу игры или клавишу F9, чтобы сохранить момент.
                  </div>
                </div>
              )}
              {metas.map(m => {
                const isSel = m.id === selectedId;
                const isRenaming = renamingId === m.id;
                const isConfirmDel = confirmDeleteId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`rs-item${isSel ? ' sel' : ''}`}
                    onClick={() => {
                      if (!isRenderingExport && !isRenaming) setSelectedId(m.id);
                    }}
                  >
                    <div className="rs-item-top">
                      <div className="rs-thumb">
                        {m.thumbnailDataUrl ? (
                          <img src={m.thumbnailDataUrl} alt="" />
                        ) : (
                          <Film size={18} />
                        )}
                      </div>
                      <div className="rs-item-info">
                        {isRenaming ? (
                          <input
                            className="rs-rename-input"
                            value={renameValue}
                            autoFocus
                            onChange={e => setRenameValue(e.target.value)}
                            onKeyDown={e => {
                              e.stopPropagation();
                              e.nativeEvent.stopPropagation();
                              if (e.key === 'Enter') void handleCommitRename(m.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            onBlur={() => void handleCommitRename(m.id)}
                          />
                        ) : (
                          <div className="rs-item-name" title={m.title}>{m.title}</div>
                        )}
                        <div className="rs-item-sub num">
                          {formatTime(m.durationSec)} · {m.vehicleLabel || m.mapName} · {formatReplayBytes(m.sizeBytesEstimate)}
                        </div>
                      </div>
                    </div>

                    <div className="rs-item-actions" onClick={e => e.stopPropagation()}>
                      <button
                        className="btn btn-s btn-xs"
                        disabled={isRenderingExport}
                        onClick={() => {
                          setRenamingId(m.id);
                          setRenameValue(m.title);
                        }}
                        title="Переименовать"
                      >
                        <Pencil size={12} />
                        <span>Имя</span>
                      </button>

                      {isConfirmDel ? (
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            className="btn btn-d btn-xs"
                            onClick={() => void handleConfirmDelete(m.id)}
                          >
                            Да
                          </button>
                          <button
                            className="btn btn-s btn-xs"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Нет
                          </button>
                        </div>
                      ) : (
                        <button
                          className="btn btn-s btn-xs"
                          disabled={isRenderingExport}
                          onClick={() => setConfirmDeleteId(m.id)}
                          title="Удалить запись"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Column 2: Preview Viewport + Timeline */}
          <section className="rs-stage-col">
            <div className="panel rs-viewport-card">
              <div
                className="rs-canvas-box"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onWheel={handleCanvasWheel}
              >
                {loadingReplay && (
                  <div className="rs-empty">Загрузка мира и кадров повтора...</div>
                )}
                {!loadingReplay && loadError && (
                  <div className="rs-empty" style={{ color: '#f2b4a0' }}>{loadError}</div>
                )}
                {!loadingReplay && !loadError && !recording && (
                  <div className="rs-empty">
                    <Video size={36} color="#6c685e" />
                    <div>Выберите запись слева для просмотра и рендера</div>
                  </div>
                )}
                <canvas
                  ref={previewCanvasRef}
                  className="rs-canvas-el"
                  style={{ display: recording && !loadingReplay && !loadError ? 'block' : 'none' }}
                />

                {recording && !loadingReplay && !loadError && (
                  <>
                    <div className="rs-hud-tag num">
                      <Camera size={13} color="#e0ab45" />
                      <span>
                        {CAMERA_MODES.find(m => m.id === camSettings.mode)?.label} · {formatTime(currentTime, true)} / {formatTime(durationSec, true)}
                      </span>
                    </div>
                    {ultraPreview && (
                      <div className="rs-hud-tag-r cn">
                        <Sparkles size={12} />
                        <span>ULTRA PREVIEW</span>
                      </div>
                    )}
                  </>
                )}

                {isRenderingExport && exportProgress && (
                  <div className="rs-render-overlay">
                    <div className="cn" style={{ fontSize: 20, fontWeight: 700, color: '#e0ab45' }}>
                      Идёт покадровый Ультра-рендер ({targetFps} к/с)
                    </div>
                    <div className="num" style={{ fontSize: 15, color: '#f4f1ea' }}>
                      Кадр {exportProgress.frame} из {exportProgress.total} · Осталось ~{exportProgress.etaSec} с
                    </div>
                    <div className="rs-progress-track">
                      <div
                        className="rs-progress-fill"
                        style={{
                          width: `${Math.min(100, Math.round((exportProgress.frame / Math.max(1, exportProgress.total)) * 100))}%`,
                        }}
                      />
                    </div>
                    <button
                      className="btn btn-d"
                      onClick={() => { cancelExportRef.current = true; }}
                    >
                      Отменить рендер
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Timeline & Moment Range */}
            <div className="panel rs-timeline-card">
              <div className="rs-tl-row">
                <div className="rs-tl-grp">
                  <button
                    className="btn btn-s btn-xs"
                    disabled={!recording || isRenderingExport}
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentTime(prev => Math.max(0, prev - 1 / targetFps));
                    }}
                    title="Назад на 1 кадр"
                  >
                    <SkipBack size={13} />
                  </button>
                  <button
                    className="btn btn-p btn-xs"
                    disabled={!recording || isRenderingExport}
                    onClick={() => setIsPlaying(p => !p)}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                    <span>{isPlaying ? 'Пауза' : 'Просмотр'}</span>
                  </button>
                  <button
                    className="btn btn-s btn-xs"
                    disabled={!recording || isRenderingExport}
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentTime(prev => Math.min(durationSec, prev + 1 / targetFps));
                    }}
                    title="Вперёд на 1 кадр"
                  >
                    <SkipForward size={13} />
                  </button>
                  <button
                    className={`btn btn-s btn-xs${ultraPreview ? ' on' : ''}`}
                    disabled={!recording || isRenderingExport}
                    onClick={() => setUltraPreview(u => !u)}
                    title="Предпросмотр сразу на Ультра-настройках"
                  >
                    <Sparkles size={12} />
                    <span>Ультра превью</span>
                  </button>
                </div>

                <div className="rs-tl-grp num" style={{ fontSize: 12.5 }}>
                  <button
                    className="btn btn-s btn-xs"
                    disabled={!recording || isRenderingExport}
                    onClick={() => {
                      const nextStart = Math.min(currentTime, endSec - 0.1);
                      setStartSec(Math.max(0, nextStart));
                    }}
                    title="Отметить начало момента"
                  >
                    <Scissors size={12} />
                    <span>Начало: {formatTime(startSec, true)}</span>
                  </button>
                  <button
                    className="btn btn-s btn-xs"
                    disabled={!recording || isRenderingExport}
                    onClick={() => {
                      const nextEnd = Math.max(currentTime, startSec + 0.1);
                      setEndSec(Math.min(durationSec, nextEnd));
                    }}
                    title="Отметить конец момента"
                  >
                    <Scissors size={12} />
                    <span>Конец: {formatTime(endSec, true)}</span>
                  </button>
                </div>
              </div>

              <div
                ref={timelineRef}
                className="rs-tl-track"
                onPointerDown={e => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleTimelinePointer(e);
                }}
                onPointerMove={e => {
                  if (e.buttons === 1) handleTimelinePointer(e);
                }}
              >
                <div
                  className="rs-tl-range"
                  style={{ left: `${startPct}%`, width: `${Math.max(0.5, endPct - startPct)}%` }}
                />
                {cameraMarks.map(mk => (
                  <div
                    key={mk.id}
                    className="rs-tl-mark"
                    style={{ left: `${durationSec > 0 ? (mk.timeSec / durationSec) * 100 : 0}%` }}
                    title={`${mk.label} (${formatTime(mk.timeSec, true)})`}
                  />
                ))}
                <div className="rs-tl-playhead" style={{ left: `${playheadPct}%` }} />
              </div>

              <div className="rs-tl-row num" style={{ fontSize: 12, color: '#a29e93' }}>
                <span>Выбранный момент: {formatTime(momentDuration, true)} ({totalRenderFrames} кадр. при {targetFps} к/с)</span>
                <span>Колесо мыши: масштаб · Перетаскивание: свободная камера</span>
              </div>
            </div>
          </section>

          {/* Column 3: Camera & Ultra Render Controls */}
          <aside className="panel rs-col">
            <div className="rs-col-head">
              <div className="cn rs-col-title">Камера и рендер</div>
              <span className="rs-col-meta cn">ULTRA</span>
            </div>

            <div className="rs-props-scroll scroll">
              {/* Camera Section */}
              <div className="rs-sec">
                <div className="cn rs-sec-ttl">Режим камеры</div>
                <div className="rs-grid-2">
                  {CAMERA_MODES.map(m => (
                    <button
                      key={m.id}
                      className={`rs-choice${camSettings.mode === m.id ? ' on' : ''}`}
                      disabled={!recording || isRenderingExport}
                      onClick={() => setCamSettings(prev => ({ ...prev, mode: m.id }))}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="rs-field">
                  <div className="rs-field-row num">
                    <span>Масштаб</span>
                    <span>
                      {camSettings.mode === 'free'
                        ? `${camSettings.freeZoom.toFixed(2)}×`
                        : `${camSettings.zoomOverride.toFixed(2)}×`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={2.4}
                    step={0.05}
                    disabled={!recording || isRenderingExport}
                    value={camSettings.mode === 'free' ? camSettings.freeZoom : camSettings.zoomOverride}
                    onChange={e => {
                      const v = parseFloat(e.target.value);
                      setCamSettings(prev =>
                        prev.mode === 'free' ? { ...prev, freeZoom: v } : { ...prev, zoomOverride: v }
                      );
                    }}
                  />
                </div>

                {(camSettings.mode === 'follow_player' || camSettings.mode === 'chase_car') && (
                  <button
                    className={`rs-choice${camSettings.rotateWithCar ? ' on' : ''}`}
                    disabled={!recording || isRenderingExport}
                    onClick={() => setCamSettings(prev => ({ ...prev, rotateWithCar: !prev.rotateWithCar }))}
                  >
                    Поворачивать камеру за машиной
                  </button>
                )}

                {camSettings.mode === 'cinematic_orbit' && (
                  <div className="rs-field">
                    <div className="rs-field-row num">
                      <span>Скорость орбиты</span>
                      <span>{camSettings.orbitSpeed.toFixed(2)} рад/с</span>
                    </div>
                    <input
                      type="range"
                      min={-1.2}
                      max={1.2}
                      step={0.05}
                      disabled={!recording || isRenderingExport}
                      value={camSettings.orbitSpeed}
                      onChange={e => setCamSettings(prev => ({ ...prev, orbitSpeed: parseFloat(e.target.value) }))}
                    />
                  </div>
                )}

                {(camSettings.mode === 'free' || camSettings.mode === 'tripod_track') && (
                  <div className="rs-grid-2">
                    <button
                      className="btn btn-s btn-xs"
                      disabled={!recording || isRenderingExport}
                      onClick={snapFreeCamToSubject}
                    >
                      К персонажу
                    </button>
                    {camSettings.mode === 'free' && (
                      <button
                        className="btn btn-s btn-xs"
                        disabled={!recording || isRenderingExport}
                        onClick={() => setCamSettings(prev => ({ ...prev, freeAngle: 0 }))}
                      >
                        Сброс угла
                      </button>
                    )}
                  </div>
                )}

                <button
                  className="btn btn-s btn-xs"
                  disabled={!recording || isRenderingExport}
                  onClick={addCameraMarkHere}
                >
                  <Plus size={13} />
                  <span>Закрепить камеру на {formatTime(currentTime, true)}</span>
                </button>

                {cameraMarks.length > 0 && (
                  <div className="rs-marks-list">
                    {cameraMarks.map(mk => (
                      <div key={mk.id} className="rs-mark-row">
                        <button
                          style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            setIsPlaying(false);
                            setCurrentTime(mk.timeSec);
                            setCamSettings(mk.settings);
                          }}
                        >
                          <span className="num" style={{ color: '#e0ab45' }}>{formatTime(mk.timeSec, true)}</span> · {mk.label}
                        </button>
                        <button
                          onClick={() => setCameraMarks(prev => prev.filter(x => x.id !== mk.id))}
                          title="Удалить метку"
                        >
                          <X size={12} color="#a29e93" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ultra Render Section */}
              <div className="rs-sec">
                <div className="cn rs-sec-ttl">Параметры Ультра-рендера</div>

                <div className="rs-field">
                  <div className="rs-field-row">
                    <span>Частота готового видео</span>
                  </div>
                  <div className="rs-grid-3">
                    {TARGET_FPS_OPTIONS.map(fps => (
                      <button
                        key={fps}
                        className={`rs-choice num${targetFps === fps ? ' on' : ''}`}
                        disabled={isRenderingExport}
                        onClick={() => setTargetFps(fps)}
                      >
                        {fps} к/с
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rs-field">
                  <div className="rs-field-row">
                    <span>Темп рендера на устройстве</span>
                  </div>
                  <div className="rs-grid-4">
                    {PACE_OPTIONS.map(p => (
                      <button
                        key={p.fps}
                        className={`rs-choice num${renderPaceFps === p.fps ? ' on' : ''}`}
                        disabled={isRenderingExport}
                        onClick={() => setRenderPaceFps(p.fps)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rs-field">
                  <div className="rs-field-row">
                    <span>Разрешение</span>
                  </div>
                  <div className="rs-grid-3">
                    {RESOLUTIONS.map(r => (
                      <button
                        key={r.id}
                        className={`rs-choice num${resId === r.id ? ' on' : ''}`}
                        disabled={isRenderingExport}
                        onClick={() => setResId(r.id)}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rs-field">
                  <div className="rs-field-row">
                    <span>Формат видео</span>
                  </div>
                  <div className="rs-grid-2">
                    <button
                      className={`rs-choice${exportFormat === 'mp4' ? ' on' : ''}`}
                      disabled={isRenderingExport}
                      onClick={() => setExportFormat('mp4')}
                      title="H.264 — для галереи iPhone и отправки видео в Telegram"
                    >
                      MP4 (iPhone / TG)
                    </button>
                    <button
                      className={`rs-choice${exportFormat === 'webm' ? ' on' : ''}`}
                      disabled={isRenderingExport}
                      onClick={() => setExportFormat('webm')}
                      title="VP8/VP9 — альтернативный формат для ПК и браузера"
                    >
                      WebM
                    </button>
                  </div>
                </div>

                <div className="rs-note num">
                  {renderPaceFps > 0
                    ? `Рендер по ${renderPaceFps} к/с займёт ~${estimatedRenderTimeSec} с. Готовый файл .${exportFormat} сразу пойдёт на ${targetFps} к/с. При съёмке экрана ускорьте ролик в ${speedupFactor}×.`
                    : `Максимальный темп рендера (${totalRenderFrames} кадр.) для ${targetFps} к/с.`}
                </div>

                {exportFormat === 'mp4' && !mp4Supported && (
                  <div className="rs-note" style={{ borderColor: 'rgba(224,171,69,.5)', background: 'rgba(201,146,43,.12)' }}>
                    В этом браузере кодирование MP4 (H.264) недоступно. Выберите WebM или показ без UI.
                  </div>
                )}

                {exportError && (
                  <div className="rs-note" style={{ borderColor: 'rgba(217,116,90,.55)', background: 'rgba(217,116,90,.1)', color: '#f2b4a0' }}>
                    {exportError}
                  </div>
                )}

                {exportResult && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <a
                      href={exportResult.url}
                      download={exportResult.fileName}
                      className="btn btn-s on"
                      style={{ textDecoration: 'none' }}
                    >
                      <Download size={15} />
                      <span>Скачать {exportResult.fileName}</span>
                    </a>
                    {canShareExport && (
                      <button
                        className="btn btn-s on"
                        onClick={() => void handleShareExport()}
                      >
                        <Share2 size={15} />
                        <span>Сохранить в Фото / Поделиться</span>
                      </button>
                    )}
                  </div>
                )}

                <button
                  className="btn btn-p"
                  disabled={
                    !recording ||
                    loadingReplay ||
                    isRenderingExport ||
                    (exportFormat === 'mp4' ? !mp4Supported : !webCodecsReady)
                  }
                  onClick={() => void startOfflineVideoRender()}
                  title={
                    exportFormat === 'mp4'
                      ? (mp4Supported ? 'Сохранить MP4 (H.264) для галереи iPhone и Telegram' : 'H.264 недоступен в этом браузере')
                      : (webCodecsReady ? 'Сохранить плавное видео WebM без фризов' : 'WebCodecs недоступен в этом браузере')
                  }
                >
                  <Video size={16} />
                  <span>Экспорт .{exportFormat} ({targetFps} к/с, Ультра)</span>
                </button>

                <button
                  className="btn btn-s"
                  disabled={!recording || loadingReplay || isRenderingExport}
                  onClick={() => void startFullscreenSlowRender()}
                >
                  <Maximize2 size={15} />
                  <span>Показ без UI ({renderPaceFps > 0 ? `${renderPaceFps} к/с` : 'макс.'})</span>
                </button>
              </div>
            </div>
          </aside>
        </main>

        <footer className="hint">
          <div className="hint-g">
            <span><span className="key">Esc</span>Закрыть или остановить рендер</span>
            <span><span className="key">ЛКМ</span>Свободная камера и перетаскивание таймлайна</span>
          </div>
          <div className="num">Нажмите F9 в игре для быстрой записи</div>
        </footer>
      </div>
    </div>
  );
};

export const ReplayStudioModal: React.FC<ReplayStudioModalProps> = ({
  isOpen,
  onClose,
  initialSelectedId,
}) => {
  if (!isOpen) return null;
  return (
    <ShadowHost css={replayStudioCss}>
      <ReplayStudioContent onClose={onClose} initialSelectedId={initialSelectedId} />
    </ShadowHost>
  );
};
