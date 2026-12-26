/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Image as ImageIcon,
  Wind,
  Droplets,
  Gauge,
  Sunrise,
  Sunset,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Delete
} from 'lucide-react';
import type { GameCalendarState, GameWorld, InventoryItem, PhoneSpecs, Player } from '../types';
import type { PhoneNoteEntry, PhonePhotoEntry, PhoneUiSettings } from '../saveStorage';
import { PHONE_WALLPAPERS, PHONE_COMPONENT_SLOTS, formatRgbString } from '../phoneData';
import { formatGameDate, formatGameTime, getRussianSeasonName, getRussianWeatherDescription, describeRoadCondition } from '../calendarSystem';
import { getNewYearHudHint } from '../newYearSystem';
import { sound } from '../audio';

// =========================================================================
// 1. WEATHER APP
// =========================================================================
const WIND_DIRS = ['В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ', 'С', 'СВ'] as const;
const windDirLabel = (rad: number): string => {
  const norm = ((rad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const idx = Math.round((norm / (Math.PI * 2)) * 8) % 8;
  return WIND_DIRS[idx];
};

export const PhoneWeatherApp: React.FC<{
  world?: GameWorld | null;
  calendar: GameCalendarState;
  atmo: { temperature: number; humidity: number; pressureMmHg: number; isFreezing: boolean };
  weatherIcon: React.ComponentType<{ width?: number; height?: number; color?: string }>;
  onBack: () => void;
}> = ({ world, calendar, atmo, weatherIcon: WeatherIcon, onBack }) => {
  const w = world?.weather || 'clear';
  const tempVal = Math.round(atmo.temperature);
  const tempStr = `${tempVal >= 0 ? '+' : ''}${tempVal}°`;
  const windMs = world?.wind
    ? Math.round(world.wind.speed * (world.wind.gust ?? 1.0) * 0.1 * 10) / 10
    : 0;
  const windCompass = world?.wind ? windDirLabel(world.wind.angle) : '';
  const desc = getRussianWeatherDescription(w, atmo.isFreezing, atmo.temperature);
  const nyHint = getNewYearHudHint(calendar);
  const seasonLabel = nyHint ? `${getRussianSeasonName(calendar.season)} · ${nyHint}` : getRussianSeasonName(calendar.season);

  const roadInfo = describeRoadCondition({
    roadIceLevel: world?.roadIceLevel,
    roadSnowCover: world?.roadSnowCover,
    slushLevel: world?.slushLevel,
    surfaceWetness: world?.surfaceWetness,
    outsideTemp: atmo.temperature,
  });
  const roadState = roadInfo.code === 'ice'
    ? `${roadInfo.label}, повышенный тормозной путь`
    : roadInfo.label;

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button type="button" onClick={onBack} className="ph-back" aria-label="Назад">
            <ChevronLeft width={18} height={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="ph-app-ttl">Погода</div>
            <div className="ph-app-sub">{formatGameDate(calendar, 'full')}</div>
          </div>
        </div>
      </div>

      <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ph-panel" style={{ textAlign: 'center', padding: '18px 14px', background: 'linear-gradient(180deg, rgba(30, 58, 95, 0.45), rgba(20, 20, 24, 0.88))' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
            <WeatherIcon width={34} height={34} color="#f0c264" />
          </div>
          <div className="ph-num-clean" style={{ fontSize: 52, fontWeight: 600, color: '#fff', lineHeight: 1 }}>
            {tempStr}
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, color: '#e9e6df', marginTop: 6 }}>{desc}</div>
          <div className="ph-mut" style={{ fontSize: 12, marginTop: 3 }}>{seasonLabel}</div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div className="ph-panel">
            <div className="ph-mut" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
              <Wind width={13} height={13} color="#60a5fa" /> Ветер {windCompass ? `(${windCompass})` : ''}
            </div>
            <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 6 }}>
              {windMs} м/с
            </div>
          </div>
          <div className="ph-panel">
            <div className="ph-mut" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
              <Droplets width={13} height={13} color="#38bdf8" /> Влажность
            </div>
            <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 6 }}>
              {atmo.humidity}%
            </div>
          </div>
          <div className="ph-panel">
            <div className="ph-mut" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
              <Gauge width={13} height={13} color="#e0ab45" /> Давление
            </div>
            <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 6 }}>
              {atmo.pressureMmHg} мм
            </div>
          </div>
          <div className="ph-panel">
            <div className="ph-mut" style={{ fontSize: 11 }}>Световой день</div>
            <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 6 }}>
              {calendar.daylightHours.toFixed(1)} ч
            </div>
          </div>
        </div>

        <div className="ph-list">
          <div className="ph-row">
            <span className="ph-mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <Sunrise width={15} height={15} color="#f0c264" /> Восход
            </span>
            <span className="ph-num-clean" style={{ fontSize: 13.5, fontWeight: 600, color: '#fff' }}>
              {formatGameTime(calendar.sunriseHour)}
            </span>
          </div>
          <div className="ph-row">
            <span className="ph-mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <Sunset width={15} height={15} color="#fb923c" /> Закат
            </span>
            <span className="ph-num-clean" style={{ fontSize: 13.5, fontWeight: 600, color: '#fff' }}>
              {formatGameTime(calendar.sunsetHour)}
            </span>
          </div>
          <div className="ph-row">
            <span className="ph-mut" style={{ fontSize: 12.5 }}>Покрытие дорог</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#e9e6df', textAlign: 'right' }}>{roadState}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. NOTES APP (MULTI-NOTE LIST + EDITOR)
// =========================================================================
export const PhoneNotesApp: React.FC<{
  notes: PhoneNoteEntry[];
  currentTimeStr: string;
  soundFeedbackOn: boolean;
  onChangeNotes: (next: PhoneNoteEntry[]) => void;
  onBack: () => void;
}> = ({ notes, currentTimeStr, soundFeedbackOn, onChangeNotes, onBack }) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeNote = notes.find((n) => n.id === activeId) || null;

  const createNote = () => {
    if (soundFeedbackOn) sound.click();
    const id = `note_${Date.now()}`;
    const entry: PhoneNoteEntry = {
      id,
      title: 'Новая заметка',
      body: '',
      updatedAt: currentTimeStr
    };
    onChangeNotes([entry, ...notes]);
    setActiveId(id);
  };

  const updateActive = (patch: Partial<PhoneNoteEntry>) => {
    if (!activeNote) return;
    onChangeNotes(
      notes.map((n) =>
        n.id === activeNote.id ? { ...n, ...patch, updatedAt: currentTimeStr } : n
      )
    );
  };

  const deleteNote = (id: string) => {
    if (soundFeedbackOn) sound.click();
    const next = notes.filter((n) => n.id !== id);
    onChangeNotes(next);
    if (activeId === id) setActiveId(null);
  };

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button
            type="button"
            onClick={() => {
              if (activeNote) {
                if (soundFeedbackOn) sound.click();
                setActiveId(null);
              } else {
                onBack();
              }
            }}
            className="ph-back"
            aria-label="Назад"
          >
            <ChevronLeft width={18} height={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="ph-app-ttl">{activeNote ? 'Редактор' : 'Заметки'}</div>
            <div className="ph-app-sub">
              {activeNote ? `Изменено в ${activeNote.updatedAt}` : `Записей: ${notes.length}`}
            </div>
          </div>
        </div>
        {activeNote ? (
          <button
            type="button"
            onClick={() => deleteNote(activeNote.id)}
            className="ph-btn ph-btn-d ph-btn-sm"
            title="Удалить заметку"
            aria-label="Удалить заметку"
          >
            <Trash2 width={14} height={14} />
          </button>
        ) : (
          <button
            type="button"
            onClick={createNote}
            className="ph-btn ph-btn-p ph-btn-sm"
            title="Новая заметка"
          >
            <Plus width={14} height={14} /> Новая
          </button>
        )}
      </div>

      {activeNote ? (
        <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            type="text"
            value={activeNote.title}
            onChange={(e) => updateActive({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') return;
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
            }}
            placeholder="Заголовок..."
            className="ph-inp"
            style={{ fontWeight: 700, fontSize: 15 }}
          />
          <textarea
            id="phone-notes-area"
            value={activeNote.body}
            onChange={(e) => updateActive({ body: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') return;
              e.stopPropagation();
              e.nativeEvent.stopPropagation();
            }}
            placeholder="Текст заметки..."
            className="ph-inp"
            style={{
              flex: 1,
              minHeight: 340,
              padding: '12px 14px',
              resize: 'none',
              lineHeight: 1.55,
              fontSize: 13
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }} className="ph-mut">
            <span>Символов: {activeNote.body.length}</span>
            <span>Сохранено</span>
          </div>
        </div>
      ) : (
        <div className="ph-scroll">
          {notes.length === 0 ? (
            <div className="ph-panel" style={{ textAlign: 'center', padding: 28 }}>
              <div className="ph-mut" style={{ fontSize: 13, marginBottom: 12 }}>Список заметок пуст</div>
              <button type="button" onClick={createNote} className="ph-btn ph-btn-p ph-btn-sm">
                <Plus width={14} height={14} /> Создать заметку
              </button>
            </div>
          ) : (
            <div className="ph-list">
              {notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (soundFeedbackOn) sound.click();
                    setActiveId(n.id);
                  }}
                  className="ph-row clickable"
                  style={{ width: '100%', padding: '11px 12px' }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.title || 'Без названия'}
                    </div>
                    <div className="ph-mut" style={{ fontSize: 11.5, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.body.replace(/\n/g, ' ') || 'Нет текста'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                    <span className="ph-mut ph-num-clean" style={{ fontSize: 11 }}>{n.updatedAt}</span>
                    <ChevronRight width={15} height={15} color="#8f8b81" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 3. GALLERY (PHOTOS) APP
// =========================================================================
export const PhoneGalleryApp: React.FC<{
  photos: PhonePhotoEntry[];
  initialPhotoId?: string | null;
  soundFeedbackOn: boolean;
  onDeletePhoto: (id: string) => void;
  onOpenCamera: () => void;
  onBack: () => void;
}> = ({ photos, initialPhotoId, soundFeedbackOn, onDeletePhoto, onOpenCamera, onBack }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(() => {
    if (!initialPhotoId) return null;
    const idx = photos.findIndex((p) => p.id === initialPhotoId);
    return idx >= 0 ? idx : null;
  });

  useEffect(() => {
    if (selectedIdx !== null && selectedIdx >= photos.length) {
      setSelectedIdx(photos.length > 0 ? photos.length - 1 : null);
    }
  }, [photos.length, selectedIdx]);

  const current = selectedIdx !== null ? photos[selectedIdx] : null;

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button
            type="button"
            onClick={() => {
              if (current) {
                if (soundFeedbackOn) sound.click();
                setSelectedIdx(null);
              } else {
                onBack();
              }
            }}
            className="ph-back"
            aria-label="Назад"
          >
            <ChevronLeft width={18} height={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="ph-app-ttl">{current ? `Снимок ${(selectedIdx ?? 0) + 1} из ${photos.length}` : 'Фото'}</div>
            <div className="ph-app-sub">
              {current ? `${current.locationName} · ${current.timestamp}` : `Снимков в галерее: ${photos.length}`}
            </div>
          </div>
        </div>
        {current ? (
          <button
            type="button"
            onClick={() => {
              if (soundFeedbackOn) sound.click();
              onDeletePhoto(current.id);
            }}
            className="ph-btn ph-btn-d ph-btn-sm"
            title="Удалить снимок"
            aria-label="Удалить снимок"
          >
            <Trash2 width={14} height={14} />
          </button>
        ) : (
          <button type="button" onClick={onOpenCamera} className="ph-btn ph-btn-s ph-btn-sm">
            Камера
          </button>
        )}
      </div>

      {current ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#070709', padding: 12, gap: 10 }}>
          <div style={{ flex: 1, minHeight: 0, position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: '#000' }}>
            <img
              src={current.dataUrl}
              alt={current.locationName}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <button
              type="button"
              disabled={(selectedIdx ?? 0) <= 0}
              onClick={() => setSelectedIdx((i) => Math.max(0, (i ?? 0) - 1))}
              className="ph-btn ph-btn-s ph-btn-sm"
            >
              <ChevronLeft width={14} height={14} /> Пред.
            </button>
            <span className="ph-mut" style={{ fontSize: 11.5 }}>
              {current.zoomLabel || '1x'} · {current.timestamp}
            </span>
            <button
              type="button"
              disabled={(selectedIdx ?? 0) >= photos.length - 1}
              onClick={() => setSelectedIdx((i) => Math.min(photos.length - 1, (i ?? 0) + 1))}
              className="ph-btn ph-btn-s ph-btn-sm"
            >
              След. <ChevronRight width={14} height={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="ph-scroll">
          {photos.length === 0 ? (
            <div className="ph-panel" style={{ textAlign: 'center', padding: 28 }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                <ImageIcon width={28} height={28} color="#8f8b81" />
              </div>
              <div className="ph-mut" style={{ fontSize: 13, marginBottom: 12 }}>
                Фотографий пока нет
              </div>
              <button type="button" onClick={onOpenCamera} className="ph-btn ph-btn-p ph-btn-sm">
                Открыть камеру
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {photos.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (soundFeedbackOn) sound.click();
                    setSelectedIdx(idx);
                  }}
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: '#000'
                  }}
                >
                  <img src={p.dataUrl} alt={p.locationName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 4. CALCULATOR APP
// =========================================================================
export const PhoneCalculatorApp: React.FC<{
  soundFeedbackOn: boolean;
  onBack: () => void;
}> = ({ soundFeedbackOn, onBack }) => {
  const [display, setDisplay] = useState('0');
  const [prevValue, setPrevValue] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);

  const clickTone = () => {
    if (soundFeedbackOn) sound.click();
  };

  const inputDigit = (d: string) => {
    clickTone();
    if (resetNext) {
      setDisplay(d === '.' ? '0.' : d);
      setResetNext(false);
      return;
    }
    if (d === '.' && display.includes('.')) return;
    if (display === '0' && d !== '.') {
      setDisplay(d);
    } else if (display.length < 12) {
      setDisplay(display + d);
    }
  };

  const compute = (a: number, b: number, operator: string): number => {
    switch (operator) {
      case '+': return a + b;
      case '−': return a - b;
      case '×': return a * b;
      case '÷': return b === 0 ? NaN : a / b;
      default: return b;
    }
  };

  const formatNum = (val: number): string => {
    if (!Number.isFinite(val)) return 'Ошибка';
    const rounded = Math.round(val * 1e8) / 1e8;
    const str = String(rounded);
    return str.length > 12 ? rounded.toPrecision(7) : str;
  };

  const handleOp = (nextOp: string) => {
    clickTone();
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;
    if (prevValue !== null && op && !resetNext) {
      const res = compute(prevValue, current, op);
      setDisplay(formatNum(res));
      setPrevValue(Number.isFinite(res) ? res : null);
    } else {
      setPrevValue(current);
    }
    setOp(nextOp);
    setResetNext(true);
  };

  const handleEquals = () => {
    clickTone();
    if (prevValue === null || !op) return;
    const current = parseFloat(display);
    const res = compute(prevValue, current, op);
    setDisplay(formatNum(res));
    setPrevValue(null);
    setOp(null);
    setResetNext(true);
  };

  const handleClear = () => {
    clickTone();
    setDisplay('0');
    setPrevValue(null);
    setOp(null);
    setResetNext(false);
  };

  const buttons = [
    { label: 'AC', kind: 'fn', onClick: handleClear },
    { label: '±', kind: 'fn', onClick: () => { clickTone(); setDisplay((d) => (d.startsWith('-') ? d.slice(1) : d === '0' ? '0' : `-${d}`)); } },
    { label: '%', kind: 'fn', onClick: () => { clickTone(); setDisplay((d) => formatNum(parseFloat(d) / 100)); } },
    { label: '÷', kind: 'op', onClick: () => handleOp('÷') },
    { label: '7', kind: 'num', onClick: () => inputDigit('7') },
    { label: '8', kind: 'num', onClick: () => inputDigit('8') },
    { label: '9', kind: 'num', onClick: () => inputDigit('9') },
    { label: '×', kind: 'op', onClick: () => handleOp('×') },
    { label: '4', kind: 'num', onClick: () => inputDigit('4') },
    { label: '5', kind: 'num', onClick: () => inputDigit('5') },
    { label: '6', kind: 'num', onClick: () => inputDigit('6') },
    { label: '−', kind: 'op', onClick: () => handleOp('−') },
    { label: '1', kind: 'num', onClick: () => inputDigit('1') },
    { label: '2', kind: 'num', onClick: () => inputDigit('2') },
    { label: '3', kind: 'num', onClick: () => inputDigit('3') },
    { label: '+', kind: 'op', onClick: () => handleOp('+') },
    { label: '0', kind: 'num', onClick: () => inputDigit('0') },
    { label: '.', kind: 'num', onClick: () => inputDigit('.') },
    { label: '⌫', kind: 'num', onClick: () => { clickTone(); setDisplay((d) => (d.length <= 1 ? '0' : d.slice(0, -1))); } },
    { label: '=', kind: 'eq', onClick: handleEquals }
  ];

  return (
    <div className="ph-view" style={{ background: '#09090b' }}>
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button type="button" onClick={onBack} className="ph-back" aria-label="Назад">
            <ChevronLeft width={18} height={18} />
          </button>
          <div className="ph-app-ttl">Калькулятор</div>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '14px 16px 20px', gap: 12 }}>
        <div style={{ textAlign: 'right', padding: '0 6px' }}>
          <div className="ph-mut ph-num-clean" style={{ fontSize: 14, minHeight: 20 }}>
            {prevValue !== null && op ? `${prevValue} ${op}` : ''}
          </div>
          <div className="ph-num-clean" style={{ fontSize: display.length > 9 ? 36 : 48, fontWeight: 500, color: '#fff', lineHeight: 1.1 }}>
            {display}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {buttons.map((b) => (
            <button
              key={b.label}
              type="button"
              onClick={b.onClick}
              className={`ph-calc-btn ${b.kind}${b.kind === 'op' && op === b.label && resetNext ? ' active' : ''}`}
            >
              {b.label === '⌫' ? <Delete width={20} height={20} /> : b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. CLOCK / STOPWATCH / TIMER APP
// =========================================================================
export const PhoneClockApp: React.FC<{
  timeStr: string;
  areaLabel: string;
  calendar: GameCalendarState;
  swRunning: boolean;
  swElapsedMs: number;
  onToggleStopwatch: () => void;
  onResetStopwatch: () => void;
  timerRemainingSec: number;
  timerRunning: boolean;
  onSetTimer: (sec: number) => void;
  onToggleTimer: () => void;
  onBack: () => void;
}> = ({
  timeStr,
  areaLabel,
  calendar,
  swRunning,
  swElapsedMs,
  onToggleStopwatch,
  onResetStopwatch,
  timerRemainingSec,
  timerRunning,
  onSetTimer,
  onToggleTimer,
  onBack
}) => {
  const [tab, setTab] = useState<'clock' | 'stopwatch' | 'timer'>('clock');

  const formatSw = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    const cs = Math.floor((ms % 1000) / 10);
    return `${min < 10 ? '0' : ''}${min}:${sec < 10 ? '0' : ''}${sec}.${cs < 10 ? '0' : ''}${cs}`;
  };

  const formatTimer = (secTotal: number) => {
    const m = Math.floor(secTotal / 60);
    const s = secTotal % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button type="button" onClick={onBack} className="ph-back" aria-label="Назад">
            <ChevronLeft width={18} height={18} />
          </button>
          <div className="ph-app-ttl">Часы</div>
        </div>
      </div>

      <div className="ph-tabs">
        <button type="button" onClick={() => setTab('clock')} className={'ph-tab' + (tab === 'clock' ? ' on' : '')}>Время</button>
        <button type="button" onClick={() => setTab('stopwatch')} className={'ph-tab' + (tab === 'stopwatch' ? ' on' : '')}>Секундомер</button>
        <button type="button" onClick={() => setTab('timer')} className={'ph-tab' + (tab === 'timer' ? ' on' : '')}>Таймер</button>
      </div>

      <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
        {tab === 'clock' && (
          <div style={{ textAlign: 'center', padding: '24px 10px' }}>
            <div className="ph-num-clean" style={{ fontSize: 54, fontWeight: 600, color: '#fff' }}>{timeStr}</div>
            <div style={{ fontSize: 14, color: '#f0c264', marginTop: 8 }}>{formatGameDate(calendar, 'full')}</div>
            <div className="ph-mut" style={{ fontSize: 12, marginTop: 6 }}>{areaLabel}</div>
          </div>
        )}

        {tab === 'stopwatch' && (
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div className="ph-num-clean" style={{ fontSize: 46, fontWeight: 600, color: '#fff' }}>
              {formatSw(swElapsedMs)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }}>
              <button type="button" onClick={onResetStopwatch} className="ph-btn ph-btn-s">
                <RotateCcw width={15} height={15} /> Сброс
              </button>
              <button type="button" onClick={onToggleStopwatch} className={'ph-btn ' + (swRunning ? 'ph-btn-d' : 'ph-btn-p')}>
                {swRunning ? <Pause width={15} height={15} /> : <Play width={15} height={15} />}
                {swRunning ? 'Пауза' : 'Старт'}
              </button>
            </div>
          </div>
        )}

        {tab === 'timer' && (
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="ph-num-clean" style={{ fontSize: 50, fontWeight: 600, color: timerRemainingSec === 0 ? '#ef4444' : '#fff' }}>
              {formatTimer(timerRemainingSec)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              {[60, 180, 300, 600].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onSetTimer(sec)}
                  className="ph-btn ph-btn-s ph-btn-sm"
                >
                  {sec / 60} м
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14 }}>
              <button type="button" onClick={() => onSetTimer(0)} className="ph-btn ph-btn-s">
                Сброс
              </button>
              <button
                type="button"
                disabled={timerRemainingSec === 0}
                onClick={onToggleTimer}
                className={'ph-btn ' + (timerRunning ? 'ph-btn-d' : 'ph-btn-p')}
              >
                {timerRunning ? 'Пауза' : 'Старт'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// 6. SETTINGS APP (INCLUDES "ABOUT DEVICE" + HARDWARE INSPECTOR)
// =========================================================================
export const PhoneSettingsApp: React.FC<{
  item: InventoryItem;
  specs: PhoneSpecs;
  player: Player | null;
  batteryLevel: number;
  isCharging: boolean;
  wifiNetworkName: string | null;
  signalBars: number;
  photosCount: number;
  notesCount: number;
  settings: PhoneUiSettings;
  onUpdateSettings: (patch: Partial<PhoneUiSettings>) => void;
  onBack: () => void;
}> = ({
  item,
  specs,
  batteryLevel,
  isCharging,
  wifiNetworkName,
  signalBars,
  photosCount,
  notesCount,
  settings,
  onUpdateSettings,
  onBack
}) => {
  const [subPage, setSubPage] = useState<'main' | 'wallpaper' | 'about'>('main');
  const [showHardware, setShowHardware] = useState(false);

  const selectedWp = PHONE_WALLPAPERS.find((w) => w.id === settings.wallpaperId) || PHONE_WALLPAPERS[0];
  const refreshHz = specs.refreshRateHz || 60;

  // Dynamic storage calculation from OS base + user photos/notes
  const osBaseGb = specs.storageGb <= 1 ? 0.04 : Math.min(specs.storageGb * 0.25, 14.2);
  const userMediaGb = Number(((photosCount * 0.018) + (notesCount * 0.002)).toFixed(2));
  const usedStorageGb = Number(Math.min(specs.storageGb, osBaseGb + userMediaGb).toFixed(2));
  const storagePct = Math.min(98, Math.max(4, Math.round((usedStorageGb / Math.max(0.1, specs.storageGb)) * 100)));
  const freeStorageGb = Math.max(0, Number((specs.storageGb - usedStorageGb).toFixed(1)));

  // Dynamic RAM calculation based on active features
  const ramBaseGb = Math.min(specs.ramGb * 0.6, Number((specs.ramGb * 0.34 + photosCount * 0.02).toFixed(1)));
  const ramPct = Math.min(92, Math.max(12, Math.round((ramBaseGb / Math.max(0.05, specs.ramGb)) * 100)));

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button
            type="button"
            onClick={() => {
              if (subPage !== 'main') {
                if (settings.soundFeedbackOn) sound.click();
                setSubPage('main');
              } else {
                onBack();
              }
            }}
            className="ph-back"
            aria-label="Назад"
          >
            <ChevronLeft width={18} height={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="ph-app-ttl">
              {subPage === 'wallpaper' ? 'Обои' : subPage === 'about' ? 'Об устройстве' : 'Настройки'}
            </div>
            <div className="ph-app-sub">
              {subPage === 'about' ? `${specs.modelName} · ${specs.osName} ${specs.osVersion}` : 'Система и оформление'}
            </div>
          </div>
        </div>
      </div>

      {subPage === 'main' && (
        <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Device Summary Header Row */}
          <button
            type="button"
            onClick={() => {
              if (settings.soundFeedbackOn) sound.click();
              setSubPage('about');
            }}
            className="ph-panel clickable"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: item.phoneAttributes?.colorHex || specs.colorHex,
                  border: `1.5px solid ${item.phoneAttributes?.accentHex || specs.accentHex || '#c9922b'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: 'none'
                }}
              >
                <Smartphone width={18} height={18} color="#fff" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {specs.modelName}
                </div>
                <div className="ph-mut" style={{ fontSize: 11.5 }}>
                  {specs.osName} {specs.osVersion} · Об устройстве
                </div>
              </div>
            </div>
            <ChevronRight width={16} height={16} color="#8f8b81" />
          </button>

          <div className="ph-grp">Связь</div>
          <div className="ph-list">
            <div className="ph-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Авиарежим</div>
                <div className="ph-mut" style={{ fontSize: 11 }}>Отключает сотовую сеть и Wi-Fi</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.airplaneMode}
                onClick={() => onUpdateSettings({ airplaneMode: !settings.airplaneMode })}
                className={'ph-tg' + (settings.airplaneMode ? ' on' : '')}
              />
            </div>
            <div className="ph-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Wi-Fi</div>
                <div className="ph-mut" style={{ fontSize: 11 }}>
                  {settings.airplaneMode
                    ? 'Недоступно в авиарежиме'
                    : !settings.wifiEnabled
                    ? 'Отключено'
                    : wifiNetworkName
                    ? `Подключено: ${wifiNetworkName}`
                    : 'Сети Wi-Fi поблизости не найдены'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                disabled={settings.airplaneMode}
                aria-checked={settings.wifiEnabled && !settings.airplaneMode}
                onClick={() => onUpdateSettings({ wifiEnabled: !settings.wifiEnabled })}
                className={'ph-tg' + (settings.wifiEnabled && !settings.airplaneMode ? ' on' : '')}
              />
            </div>
            <div className="ph-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Сотовая связь ({specs.networkType || 'LTE'})</div>
                <div className="ph-mut" style={{ fontSize: 11 }}>
                  {settings.airplaneMode ? 'Авиарежим' : `Уровень сигнала: ${signalBars} из 4`}
                </div>
              </div>
              <span className="ph-num-clean" style={{ fontSize: 12.5, fontWeight: 700, color: settings.airplaneMode ? '#d9745a' : '#9ac985' }}>
                {settings.airplaneMode ? 'OFF' : `${signalBars}/4`}
              </span>
            </div>
          </div>

          <div className="ph-grp">Экран и звук</div>
          <div className="ph-list">
            <button
              type="button"
              onClick={() => {
                if (settings.soundFeedbackOn) sound.click();
                setSubPage('wallpaper');
              }}
              className="ph-row clickable"
              style={{ width: '100%' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: selectedWp.cssBackground,
                    border: '1px solid rgba(255,255,255,0.22)'
                  }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Обои</div>
                  <div className="ph-mut" style={{ fontSize: 11 }}>{selectedWp.nameRu}</div>
                </div>
              </div>
              <ChevronRight width={16} height={16} color="#8f8b81" />
            </button>

            <div className="ph-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6, padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600 }}>
                <span style={{ color: '#fff' }}>Яркость экрана</span>
                <span className="ph-num-clean" style={{ color: '#e0ab45' }}>{settings.brightnessPct}%</span>
              </div>
              <input
                type="range"
                min={35}
                max={100}
                value={settings.brightnessPct}
                onChange={(e) => onUpdateSettings({ brightnessPct: Number(e.target.value) })}
                className="ph-range"
              />
            </div>

            <div className="ph-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Звуки интерфейса</div>
                <div className="ph-mut" style={{ fontSize: 11 }}>Нажатия клавиш и уведомления</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.soundFeedbackOn}
                onClick={() => {
                  const next = !settings.soundFeedbackOn;
                  onUpdateSettings({ soundFeedbackOn: next });
                  if (next) sound.click();
                }}
                className={'ph-tg' + (settings.soundFeedbackOn ? ' on' : '')}
              />
            </div>

            <div className="ph-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Экран блокировки при запуске</div>
                <div className="ph-mut" style={{ fontSize: 11 }}>Запрашивать разблокировку при открытии</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.lockOnOpen}
                onClick={() => onUpdateSettings({ lockOnOpen: !settings.lockOnOpen })}
                className={'ph-tg' + (settings.lockOnOpen ? ' on' : '')}
              />
            </div>
          </div>
        </div>
      )}

      {subPage === 'wallpaper' && (
        <div className="ph-scroll">
          <div className="ph-list">
            {PHONE_WALLPAPERS.map((wp) => {
              const isSelected = settings.wallpaperId === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => {
                    if (settings.soundFeedbackOn) sound.click();
                    onUpdateSettings({ wallpaperId: wp.id });
                  }}
                  className={'ph-row clickable' + (isSelected ? ' on' : '')}
                  style={{ width: '100%' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        background: wp.cssBackground,
                        border: isSelected ? '2px solid #f0c264' : '1px solid rgba(255,255,255,0.2)',
                        display: 'inline-block'
                      }}
                    />
                    <span style={{ fontSize: 13, fontWeight: isSelected ? 700 : 500, color: isSelected ? '#fff' : '#cfcbc1' }}>
                      {wp.nameRu}
                    </span>
                  </div>
                  {isSelected && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#f0c264' }}>Выбрано</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {subPage === 'about' && (
        <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {specs.missingSlots && specs.missingSlots.length > 0 && (
            <div className="ph-panel" style={{ borderColor: 'rgba(217, 116, 90, 0.4)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#d9745a' }}>
                Не хватает модулей: {specs.missingSlots.length}
              </div>
              <div className="ph-mut" style={{ fontSize: 10.5, marginTop: 2 }}>
                {specs.missingSlots.join(', ')}
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="ph-panel">
              <div className="ph-mut" style={{ fontSize: 11 }}>Оперативная память</div>
              <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 4 }}>
                {specs.hasRam !== false ? `${specs.ramGb} ГБ` : 'Нет'}
              </div>
              <div className="ph-bar" style={{ marginTop: 6 }}>
                <i style={{ width: `${ramPct}%` }} />
              </div>
              <div className="ph-mut ph-num-clean" style={{ fontSize: 10.5, marginTop: 4 }}>
                {specs.ramType ? `${specs.ramType}${specs.ramSpeedMhz ? ` · ${specs.ramSpeedMhz} МТ/с` : ''}` : `Занято: ${ramBaseGb} / ${specs.ramGb} ГБ`}
              </div>
            </div>

            <div className="ph-panel">
              <div className="ph-mut" style={{ fontSize: 11 }}>Хранилище</div>
              <div className="ph-num-clean" style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 4 }}>
                {specs.hasStorage !== false ? `${specs.storageGb} ГБ` : 'Нет'}
              </div>
              <div className="ph-bar" style={{ marginTop: 6 }}>
                <i style={{ width: `${storagePct}%` }} />
              </div>
              <div className="ph-mut ph-num-clean" style={{ fontSize: 10.5, marginTop: 4 }}>
                {specs.storageType ? `${specs.storageType} · Свободно ${freeStorageGb} ГБ` : `Свободно: ${freeStorageGb} ГБ`}
              </div>
            </div>
          </div>

          <div className="ph-list">
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Модель</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>{specs.modelName}</span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Цвет корпуса</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
                {item.phoneAttributes?.colorNameRu || specs.colorNameRu}
              </span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>ОС</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#f0c264' }}>{specs.osName} {specs.osVersion}</span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Процессор</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#fff', textAlign: 'right', maxWidth: '62%' }}>
                {specs.hasCpu !== false ? `${specs.cpuModel.split('(')[0].trim()} · ${specs.cpuFrequencyGhz} ГГц` : 'Не установлен'}
              </span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Экран</span>
              <span className="ph-num-clean" style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
                {specs.hasDisplay !== false ? `${specs.screenSize || `${specs.screenSizeInches}"`} · ${refreshHz} Гц` : 'Не установлен'}
              </span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Питание и ресурс</span>
              <span className="ph-num-clean" style={{ fontSize: 12, fontWeight: 600, color: isCharging ? '#9ac985' : '#e9e6df', textAlign: 'right' }}>
                {specs.hasBattery !== false
                  ? `${batteryLevel}% · АКБ ${specs.batteryHealthPct ?? 100}%${specs.maxChargingWatts ? ` · до ${specs.maxChargingWatts} Вт` : ''}`
                  : 'Нет АКБ'}
              </span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Связь</span>
              <span className="ph-num-clean" style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>
                {specs.hasModem !== false ? `${specs.networkType}${specs.wifiStandard ? ` · ${specs.wifiStandard}` : ''}` : 'Нет модема'}
              </span>
            </div>
            <div className="ph-row">
              <span className="ph-mut" style={{ fontSize: 12.5 }}>Защита</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600, color: '#9ac985' }}>
                <ShieldCheck width={14} height={14} /> {item.phoneAttributes?.ingressProtectionRu || 'IP68'}
              </span>
            </div>
          </div>

          {item.phoneAttributes && (() => {
            const slotEntries = PHONE_COMPONENT_SLOTS
              .map((sd) => ({ slotDef: sd, slotItem: item.hardwareSlots?.[sd.slot] || null }))
              .filter((e): e is { slotDef: (typeof PHONE_COMPONENT_SLOTS)[number]; slotItem: InventoryItem } => Boolean(e.slotItem));
            return (
              <>
                <button
                  type="button"
                  onClick={() => setShowHardware((v) => !v)}
                  className="ph-panel clickable"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: '#e0ab45' }}>
                    Корпус и слоты ({slotEntries.length})
                  </span>
                  {showHardware ? <ChevronUp width={16} height={16} color="#e0ab45" /> : <ChevronDown width={16} height={16} color="#e0ab45" />}
                </button>

                {showHardware && (
                  <div className="ph-list">
                    <div className="ph-row">
                      <span className="ph-mut" style={{ fontSize: 11.5 }}>Вес корпуса / деталей</span>
                      <span className="ph-num-clean" style={{ fontSize: 11, color: '#cfcbc1' }}>
                        {specs.chassisWeightGrams ?? 0} + {specs.componentsWeightGrams ?? 0} = {specs.totalWeightGrams ?? item.phoneAttributes.chassisWeightGrams} г
                      </span>
                    </div>
                    <div className="ph-row">
                      <span className="ph-mut" style={{ fontSize: 11.5 }}>Суммарное потребление</span>
                      <span className="ph-num-clean" style={{ fontSize: 11, color: '#f0c264' }}>
                        {specs.totalPowerDrawWatts ?? 0} Вт
                      </span>
                    </div>
                    <div className="ph-row">
                      <span className="ph-mut" style={{ fontSize: 11.5 }}>Оттенок</span>
                      <span className="ph-num-clean" style={{ fontSize: 11, color: '#cfcbc1' }}>
                        {formatRgbString(item.phoneAttributes.colorRgb)}
                      </span>
                    </div>
                    {slotEntries.map(({ slotDef, slotItem }) => {
                      const ha = slotItem.hardwareAttributes;
                      if (!ha) return null;
                      return (
                        <div key={`${slotDef.slot}-${slotItem.itemId}`} className="ph-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>
                              {slotDef.slotNameRu}: {ha.brand} {ha.model}
                            </span>
                            <span className="ph-num-clean" style={{ fontSize: 10.5, color: '#9ac985', flexShrink: 0 }}>
                              {ha.conditionPct ?? 100}%
                            </span>
                          </div>
                          <div className="ph-mut" style={{ fontSize: 11 }}>{ha.specsSummaryRu}</div>
                          <div className="ph-mut ph-num-clean" style={{ fontSize: 10 }}>
                            {ha.weightGrams} г{ha.powerDrawWatts !== undefined ? ` · ${ha.powerDrawWatts} Вт` : ''}{ha.pinCount !== undefined ? ` · ${ha.pinCount} pin` : ''}
                          </div>
                          {ha.materials && ha.materials.length > 0 && (
                            <div className="ph-mut" style={{ fontSize: 9.5 }}>
                              {ha.materials.map((m) => `${m.nameRu} ${m.percent}% (${m.grams} г)`).join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};
