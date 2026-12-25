/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { pxToMeters } from '../worldScale';
import {
  X,
  Battery,
  BatteryCharging,
  Wifi,
  Plane,
  Phone as PhoneIcon,
  Camera,
  Compass,
  FileText,
  Settings,
  ChevronLeft,
  Navigation,
  CloudRain,
  CloudLightning,
  CloudFog,
  Sun,
  Car,
  Image as ImageIcon,
  Cloud,
  CloudDrizzle,
  Snowflake,
  MessageSquare,
  Calculator,
  Clock,
  Volume2,
  VolumeX,
  Grid,
  Zap,
  MapPin
} from 'lucide-react';
import { InventoryItem, Player, PhoneSpecs, GameWorld } from '../types';
import { sound } from '../audio';
import {
  getPhoneNotesList,
  savePhoneNotesList,
  getPhonePhotos,
  savePhonePhotos,
  getPhoneMessages,
  savePhoneMessages,
  getPhoneCallLog,
  savePhoneCallLog,
  getPhoneUiSettings,
  savePhoneUiSettings,
  type PhoneNoteEntry,
  type PhonePhotoEntry,
  type PhoneChatEntry,
  type PhoneCallEntry,
  type PhoneUiSettings
} from '../saveStorage';
import {
  formatGameDate,
  formatGameTime,
  getRussianSeasonName,
  getRussianWeatherDescription,
  calculateClimateAtmosphere,
  createInitialCalendarState
} from '../calendarSystem';
import { getNewYearHudHint } from '../newYearSystem';
import {
  PHONE_WALLPAPERS,
  PhoneContact,
  getPhoneSpecsForItemId
} from '../phoneData';
import { addPlayerNotification } from '../items';
import { PhoneTaxiApp } from './PhoneTaxiApp';
import { TaxiFleetSystem } from '../taxiSystem';
import { dispatchFireEngine, isFireEngineDispatchedFor } from '../aiTraffic';
import { getCityApartments } from '../propertySystem';
import { useTopmostEscape } from './gameUi';
import { ShadowHost } from './ShadowHost';
import phoneMenuCss from './phoneMenu.css?inline';
import { PhoneMapCanvas } from './PhoneMapCanvas';
import { collectLandmarks, type Landmark } from '../map/landmarks';
import { hasFlatbodyStatics } from '../worldBounds';
import { formatDistance, formatEta, GROUP_LABELS } from '../map/mapTheme';
import {
  PhoneDialerApp,
  ActiveCallScreen,
  PhoneMessagesApp,
  PhoneControlCenter,
  PhoneLockScreen,
  buildWorldPhoneContacts,
  buildCallTranscript,
  findContactByNumber,
  type ActiveCallSession
} from './PhoneCommsApps';
import {
  PhoneWeatherApp,
  PhoneNotesApp,
  PhoneGalleryApp,
  PhoneCalculatorApp,
  PhoneClockApp,
  PhoneSettingsApp
} from './PhoneUtilityApps';
import { PhoneRetroView } from './PhoneRetroView';

interface PhoneModalProps {
  item: InventoryItem | null;
  player: Player | null;
  world?: GameWorld | null;
  onSetGpsTarget?: (dest: { x: number; y: number; name?: string } | null) => void;
  onClose: () => void;
}

type ActiveApp =
  | 'home'
  | 'phone'
  | 'messages'
  | 'taxi'
  | 'gps'
  | 'camera'
  | 'gallery'
  | 'notes'
  | 'weather'
  | 'calculator'
  | 'clock'
  | 'settings';

const APP_POS: Record<ActiveApp, number> = {
  home: 0,
  phone: 1,
  messages: 2,
  taxi: 3,
  gps: 4,
  camera: 5,
  gallery: 6,
  notes: 7,
  weather: 8,
  calculator: 9,
  clock: 10,
  settings: 11
};

export const PhoneModal: React.FC<PhoneModalProps> = ({ item, player, world, onSetGpsTarget, onClose }) => {
  if (!item) return null;

  const specs: PhoneSpecs = item.phoneSpecs || getPhoneSpecsForItemId(item.itemId);
  const chassisStyle = item.phoneAttributes?.chassisStyle || (specs.modelId === 'retro_classic' ? 'retro' : specs.modelId === 'cyber_fold' ? 'fold' : 'aura');
  const isRetro = chassisStyle === 'retro' || specs.modelId === 'retro_classic';
  const isFold = chassisStyle === 'fold' || specs.modelId === 'cyber_fold';
  const hasIslandCutout = chassisStyle === 'aura' || chassisStyle === 'nova';

  const [uiSettings, setUiSettings] = useState<PhoneUiSettings>(() => getPhoneUiSettings());
  const [activeApp, setActiveApp] = useState<ActiveApp>('home');
  const [isBackNav, setIsBackNav] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(() => getPhoneUiSettings().lockOnOpen);
  const [controlCenterOpen, setControlCenterOpen] = useState<boolean>(false);
  const [islandExpanded, setIslandExpanded] = useState<boolean>(false);
  const [volumeHudVisible, setVolumeHudVisible] = useState<boolean>(false);
  const volumeHudTimerRef = useRef<number | null>(null);

  const [flashlightOn, setFlashlightOn] = useState<boolean>(() => {
    return !!(player?.phoneFlashlightOn || specs.flashlightOn);
  });
  const [batteryLevel, setBatteryLevel] = useState<number>(() => specs.batteryLevelPct ?? 88);

  // Persistent & World-Derived Phone Data
  const contacts = buildWorldPhoneContacts(world, player);
  const [selectedContact, setSelectedContact] = useState<PhoneContact | null>(null);
  const [messages, setMessages] = useState<PhoneChatEntry[]>(() => getPhoneMessages());
  const [callLog, setCallLog] = useState<PhoneCallEntry[]>(() => getPhoneCallLog());
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [notesList, setNotesList] = useState<PhoneNoteEntry[]>(() => getPhoneNotesList());
  const [capturedPhotos, setCapturedPhotos] = useState<PhonePhotoEntry[]>(() => getPhonePhotos());
  const [galleryInitialPhotoId, setGalleryInitialPhotoId] = useState<string | null>(null);

  // Camera state
  const [cameraShutterEffect, setCameraShutterEffect] = useState<boolean>(false);
  const [cameraGridOn, setCameraGridOn] = useState<boolean>(true);
  const [cameraFlashMode, setCameraFlashMode] = useState<'auto' | 'on' | 'off'>('auto');
  const [cameraMode, setCameraMode] = useState<'photo' | 'portrait'>('photo');
  const availableZooms = specs.modelId === 'neo_compact' || specs.modelId === 'nord_lite' ? [0.5, 1, 2] : [0.5, 1, 2, 5];
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const viewfinderCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Navigator state
  const [navSearch, setNavSearch] = useState<string>('');
  const [navCategory, setNavCategory] = useState<string>('all');
  const [navFocusPoint, setNavFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  // Clock / Stopwatch / Timer state
  const [swRunning, setSwRunning] = useState<boolean>(false);
  const [swElapsedMs, setSwElapsedMs] = useState<number>(0);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  const wipeRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  const computePhoneStage = (W: number, H: number, padX = 16, padY = 16) => {
    const availW = Math.max(120, W - padX - 16);
    const availH = Math.max(120, H - padY - 16);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const compactHints = coarse || availH <= 560;
    const baseW = isFold ? 440 : isRetro ? 332 : 372;
    const baseH = isRetro ? 700 : 760;
    const stageW = baseW + 108;
    const stageH = compactHints ? baseH : baseH + 36;
    const scale = Math.min(1, Math.max(0.2, Math.min(availW / stageW, availH / stageH)));
    return { scale, compactHints };
  };

  const [stageScale, setStageScale] = useState<number>(() => {
    const w = window.visualViewport?.width || window.innerWidth || 1280;
    const h = window.visualViewport?.height || window.innerHeight || 720;
    return computePhoneStage(w, h).scale;
  });
  const [hideHints, setHideHints] = useState<boolean>(() => {
    const w = window.visualViewport?.width || window.innerWidth || 1280;
    const h = window.visualViewport?.height || window.innerHeight || 720;
    return computePhoneStage(w, h).compactHints;
  });

  useLayoutEffect(() => {
    let ro: ResizeObserver | null = null;
    let rafId = 0;
    let roRafId = 0;
    let onResize: (() => void) | null = null;

    const attach = () => {
      const el = backdropRef.current;
      if (!el) {
        rafId = requestAnimationFrame(attach);
        return;
      }
      const fit = () => {
        const W = el.clientWidth;
        const H = el.clientHeight;
        if (!W || !H) return;
        const cs = getComputedStyle(el);
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        const next = computePhoneStage(W, H, padX, padY);
        setHideHints(next.compactHints);
        setStageScale(next.scale);
      };
      const scheduleFit = () => {
        cancelAnimationFrame(roRafId);
        roRafId = requestAnimationFrame(fit);
      };
      fit();
      if (window.ResizeObserver) {
        ro = new ResizeObserver(scheduleFit);
        ro.observe(el);
      }
      onResize = scheduleFit;
      window.addEventListener('resize', scheduleFit);
      window.visualViewport?.addEventListener('resize', scheduleFit);
    };

    attach();
    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(roRafId);
      ro?.disconnect();
      if (onResize) {
        window.removeEventListener('resize', onResize);
        window.visualViewport?.removeEventListener('resize', onResize);
      }
    };
  }, [isFold, isRetro]);

  const updateSettings = (patch: Partial<PhoneUiSettings>) => {
    setUiSettings((prev) => {
      const next = { ...prev, ...patch };
      savePhoneUiSettings(next);
      return next;
    });
  };

  const triggerWipe = () => {
    const w = wipeRef.current;
    if (!w) return;
    w.classList.remove('on');
    void w.offsetWidth;
    w.classList.add('on');
  };

  // Derive real game time & astronomical calendar
  const calendar = world?.calendar || createInitialCalendarState(2026, 10, 8, typeof world?.timeHour === 'number' ? world.timeHour : 12);
  const atmo = calculateClimateAtmosphere(calendar, world?.weather || 'clear');

  const getGameTimeStr = () => formatGameTime(calendar.timeHour);
  const [currentTimeStr, setCurrentTimeStr] = useState<string>(getGameTimeStr());

  useEffect(() => {
    const updateTime = () => setCurrentTimeStr(getGameTimeStr());
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [world?.calendar, world?.timeHour]);

  // Vehicle charging check: only charges if vehicle ignition or engine is powered
  const currentVehicle = player?.isInVehicle && player.currentVehicleId && world
    ? world.vehicles.find((v) => v.id === player.currentVehicleId) || null
    : null;
  const es = currentVehicle?.engineState;
  const isChargingInVehicle = Boolean(es && (es.engineRunning || es.ignition) && es.batteryCharge > 5);

  useEffect(() => {
    const batteryInterval = setInterval(() => {
      if (isChargingInVehicle) {
        setBatteryLevel((prev) => {
          const next = Math.min(100, prev + 1);
          if (item.phoneSpecs) item.phoneSpecs.batteryLevelPct = next;
          return next;
        });
      } else if (flashlightOn) {
        setBatteryLevel((prev) => {
          const next = Math.max(1, prev - 1);
          if (item.phoneSpecs) item.phoneSpecs.batteryLevelPct = next;
          return next;
        });
      }
    }, 15000);
    return () => clearInterval(batteryInterval);
  }, [isChargingInVehicle, flashlightOn, item]);

  // Stopwatch & Timer ticks
  useEffect(() => {
    if (!swRunning) return;
    const t = window.setInterval(() => setSwElapsedMs((m) => m + 100), 100);
    return () => clearInterval(t);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    const t = window.setInterval(() => {
      setTimerRemainingSec((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          if (uiSettings.soundFeedbackOn) sound.playNotificationPing();
          if (player) addPlayerNotification(player, 'Таймер на телефоне сработал', 'info');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [timerRunning, uiSettings.soundFeedbackOn, player]);

  // Active call timer tick
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') return;
    const t = window.setInterval(() => {
      setActiveCall((c) => (c && c.status === 'connected' ? { ...c, durationSec: c.durationSec + 1 } : c));
    }, 1000);
    return () => clearInterval(t);
  }, [activeCall?.id, activeCall?.status]);

  // Real live camera viewfinder stream from main game canvas with actual zoom crop & optional flash
  const drawZoomedCameraFrame = (
    targetCanvas: HTMLCanvasElement,
    zoom: number,
    portraitMode: boolean,
    applyFlash: boolean = false
  ) => {
    const mainCanvas = document.getElementById('main-canvas') as HTMLCanvasElement | null;
    const gameCanvas =
      mainCanvas && mainCanvas.width > 0 && mainCanvas.height > 0
        ? mainCanvas
        : (Array.from(document.querySelectorAll('canvas')).find(
            (c) => c !== targetCanvas && c.width >= 300 && c.height >= 200
          ) as HTMLCanvasElement | undefined) || null;
    const ctx = targetCanvas.getContext('2d');
    if (!gameCanvas || !ctx) return false;
    const tw = targetCanvas.width;
    const th = targetCanvas.height;
    const gw = gameCanvas.width;
    const gh = gameCanvas.height;
    if (!gw || !gh || !tw || !th) return false;

    const effectiveZoom = zoom <= 0.5 ? 1.0 : zoom === 1 ? 1.28 : zoom;
    const targetAspect = tw / th;
    let cropW = gw / effectiveZoom;
    let cropH = cropW / targetAspect;
    if (cropH > gh / effectiveZoom) {
      cropH = gh / effectiveZoom;
      cropW = cropH * targetAspect;
    }
    const sx = (gw - cropW) / 2;
    const sy = (gh - cropH) / 2;

    ctx.clearRect(0, 0, tw, th);
    ctx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, tw, th);

    if (applyFlash) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const flashGrad = ctx.createRadialGradient(tw / 2, th / 2, tw * 0.08, tw / 2, th / 2, tw * 0.85);
      flashGrad.addColorStop(0, 'rgba(255, 250, 232, 0.34)');
      flashGrad.addColorStop(1, 'rgba(255, 240, 210, 0.1)');
      ctx.fillStyle = flashGrad;
      ctx.fillRect(0, 0, tw, th);
      ctx.restore();
    }

    if (portraitMode) {
      const grad = ctx.createRadialGradient(tw / 2, th / 2, tw * 0.25, tw / 2, th / 2, tw * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, tw, th);
    }
    return true;
  };

  useEffect(() => {
    if (activeApp !== 'camera' || isLocked) return;
    let stopped = false;
    const renderViewfinder = () => {
      if (stopped) return;
      const vf = viewfinderCanvasRef.current;
      if (vf) {
        drawZoomedCameraFrame(vf, zoomLevel, cameraMode === 'portrait');
      }
    };
    renderViewfinder();
    const id = window.setInterval(renderViewfinder, 70);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [activeApp, isLocked, zoomLevel, cameraMode]);

  const playUiClick = () => {
    if (uiSettings.soundFeedbackOn && uiSettings.volumePct > 0) sound.click();
  };

  const handleAppOpen = (app: ActiveApp) => {
    playUiClick();
    setIsBackNav(false);
    setControlCenterOpen(false);
    triggerWipe();
    if (app === 'gallery') setGalleryInitialPhotoId(null);
    setActiveApp(app);
  };

  const handleBack = () => {
    playUiClick();
    setIsBackNav(true);
    triggerWipe();
    if (controlCenterOpen) {
      setControlCenterOpen(false);
    } else if (selectedContact) {
      setSelectedContact(null);
    } else if (activeApp !== 'home') {
      setActiveApp('home');
    } else {
      onClose();
    }
  };

  useTopmostEscape(() => {
    if (controlCenterOpen) {
      setControlCenterOpen(false);
    } else if (activeCall) {
      endActiveCall();
    } else if (activeApp !== 'home' || selectedContact) {
      handleBack();
    } else {
      onClose();
    }
  });

  const toggleTorch = () => {
    playUiClick();
    const newState = !flashlightOn;
    setFlashlightOn(newState);
    if (player) {
      player.phoneFlashlightOn = newState;
      player.flashlightOn = newState;
    }
    if (item.phoneSpecs) {
      item.phoneSpecs.flashlightOn = newState;
    }
    if (player) {
      addPlayerNotification(player, newState ? 'Фонарик телефона включён' : 'Фонарик телефона выключен', 'info');
    }
  };

  const adjustVolume = (delta: number) => {
    const nextVol = Math.min(100, Math.max(0, uiSettings.volumePct + delta));
    updateSettings({
      volumePct: nextVol,
      soundFeedbackOn: nextVol > 0 ? true : uiSettings.soundFeedbackOn
    });
    if (nextVol > 0) sound.click();
    setVolumeHudVisible(true);
    if (volumeHudTimerRef.current) clearTimeout(volumeHudTimerRef.current);
    volumeHudTimerRef.current = window.setTimeout(() => setVolumeHudVisible(false), 1600);
  };

  const openChatThread = (contact: PhoneContact) => {
    playUiClick();
    setMessages((prev) => {
      const updated = prev.map((m) => (m.contactId === contact.id ? { ...m, read: true } : m));
      savePhoneMessages(updated);
      return updated;
    });
    setSelectedContact(contact);
    setActiveApp('messages');
  };

  const handleSendMessage = (contact: PhoneContact, sentText: string) => {
    if (uiSettings.airplaneMode) {
      if (player) addPlayerNotification(player, 'Отправка невозможна: включён авиарежим', 'info');
      return;
    }
    if (uiSettings.soundFeedbackOn) sound.playPhoneKeypad(750);

    const newMsg: PhoneChatEntry = {
      id: `msg_${Date.now()}`,
      contactId: contact.id,
      sender: 'player',
      text: sentText,
      timestamp: currentTimeStr,
      dateLabel: 'Сегодня',
      read: true
    };
    setMessages((prev) => {
      const next = [...prev, newMsg];
      savePhoneMessages(next);
      return next;
    });

    setTimeout(() => {
      if (uiSettings.soundFeedbackOn) sound.playNotificationPing();
      let responseText = 'Сообщение принято диспетчером службы.';
      if (contact.id === 'contact_hospital') {
        const hp = Math.round(player?.needs?.health ?? 100);
        const bloodLoss = Math.round(player?.bodyState?.bloodLoss ?? 0);
        responseText = `Приёмное отделение (103): Показатели здоровья ${hp}%, кровопотеря ${bloodLoss}%. При травме используйте бинт или обратитесь в приёмный покой.`;
      } else if (contact.id === 'contact_pitstop') {
        const esLocal = currentVehicle?.engineState;
        const fuelPct = currentVehicle?.fuelSystem?.tankLevel;
        if (currentVehicle && esLocal) {
          responseText = `PIT-STOP: По текущему авто — двигатель ${Math.round(esLocal.engineHealth)}%, АКБ ${Math.round(esLocal.batteryCharge)}%${typeof fuelPct === 'number' ? `, топливо ${Math.round(fuelPct)}%` : ''}. Подъёмник и шиномонтаж открыты 24/7.`;
        } else {
          responseText = 'PIT-STOP: Мастерская, мойка и шиномонтаж открыты 24/7. Подъёмник свободен, заезжайте на сервис своим ходом.';
        }
      } else if (contact.id === 'contact_taxi') {
        const t = TaxiFleetSystem.getInstance();
        if (t.activeOrder) {
          responseText = `Степь-Такси: Выполняется заказ (${t.activeOrder.passengerName} -> ${t.activeOrder.dropoff.name}).`;
        } else if (t.profile.isShiftActive) {
          responseText = `Степь-Такси: Смена открыта, рейтинг ${t.profile.rating.toFixed(2)}. Доступные вызовы отображаются в приложении «Такси».`;
        } else {
          responseText = 'Степь-Такси: Для приёма заказов откройте приложение «Такси» на телефоне, находясь за рулём автомобиля.';
        }
      } else if (contact.id === 'contact_police') {
        const dTxt = typeof contact.distanceMeters === 'number' && contact.distanceMeters > 0 ? ` Отдел в ${formatDistance(contact.distanceMeters)} от вас.` : '';
        responseText = `Дежурная часть 102: Сообщение зафиксировано.${dTxt} На дорогах действует режим контроля скорости.`;
      } else if (contact.id === 'contact_agency') {
        const apts = getCityApartments();
        const ownedCount = apts.filter((a) => a.isOwned).length;
        const availCount = apts.length - ownedCount;
        responseText = `ГлавНедвижимость: В собственности объектов: ${ownedCount}, свободно на рынке: ${availCount}. Оформление доступно в офисе агентства.`;
      } else if (contact.id === 'contact_dealer') {
        const ownedVehicles = world ? world.vehicles.filter((v) => v.ownerId === 'player' || (v as any).playerOwned || (v as any).isSpawnedByPlayer).length : 0;
        const dTxt = typeof contact.distanceMeters === 'number' && contact.distanceMeters > 0 ? ` До площадки ${formatDistance(contact.distanceMeters)}.` : '';
        responseText = `Автосалон: В вашем владении авто: ${ownedVehicles}.${dTxt} На площадке открыт осмотр техники.`;
      } else if (contact.id === 'contact_mchs') {
        let activeFirePos: { x: number; y: number } | null = null;
        if (world && player) {
          let bestDistSq = 2200 * 2200;
          for (const v of world.vehicles) {
            if (v.damage && !v.damage.isFullyBurnt) {
              const onFire = v.damage.engineFire || v.damage.fuelTankFire || v.damage.cabinFire || v.damage.underHoodSmolder || (v.damage.fireIntensity || 0) > 0;
              if (onFire) {
                const d2 = (v.x - player.x) ** 2 + (v.y - player.y) ** 2;
                if (d2 < bestDistSq) {
                  bestDistSq = d2;
                  activeFirePos = { x: v.x, y: v.y };
                }
              }
            }
          }
          if (world.stains) {
            for (const st of world.stains) {
              if (st.onFire && (st.fireIntensity || 0) > 0) {
                const d2 = (st.x - player.x) ** 2 + (st.y - player.y) ** 2;
                if (d2 < bestDistSq) {
                  bestDistSq = d2;
                  activeFirePos = { x: st.x, y: st.y };
                }
              }
            }
          }
        }
        if (activeFirePos && world && player) {
          if (isFireEngineDispatchedFor(world, activeFirePos.x, activeFirePos.y)) {
            responseText = 'МЧС 112: Пожарный расчёт уже направлен к очагу возгорания. Освободите проезд для спецтехники.';
          } else if (dispatchFireEngine(world, { x: player.x, y: player.y }, activeFirePos.x, activeFirePos.y, player)) {
            responseText = 'МЧС 112: Вызов принят, пожарная машина выехала к месту возгорания.';
          } else {
            responseText = 'МЧС 112: Ближайшие экипажи заняты или дорога перекрыта. Используйте огнетушитель или песок.';
          }
        } else {
          const weatherDesc = world?.weather === 'storm'
            ? 'Штормовое предупреждение: сильный ветер и гроза.'
            : world?.weather === 'blizzard'
            ? 'Предупреждение: метель и ухудшение видимости.'
            : world?.weather === 'rain'
            ? 'Дождь на трассе, снижение сцепления шин с дорогой.'
            : world?.weather === 'fog'
            ? 'Опасность: плотный туман, видимость снижена.'
            : 'Обстановка в районе штатная. Метеоусловия благоприятные.';
          responseText = `МЧС 112: ${weatherDesc} При возникновении ЧС звоните 112.`;
        }
      }

      setMessages((p) => {
        const next: PhoneChatEntry[] = [
          ...p,
          {
            id: `reply_${Date.now()}`,
            contactId: contact.id,
            sender: 'contact',
            text: responseText,
            timestamp: currentTimeStr,
            dateLabel: 'Сегодня',
            read: true
          }
        ];
        savePhoneMessages(next);
        return next;
      });
    }, 900);
  };

  // Start Voice Call
  const startVoiceCall = (rawNumber: string, explicitContact?: PhoneContact) => {
    const contact = explicitContact || findContactByNumber(contacts, rawNumber);
    const cleanNum = rawNumber.trim();
    const isEmergency = cleanNum === '112' || cleanNum === '03' || cleanNum === '103' || cleanNum === '101';
    if (uiSettings.airplaneMode && !isEmergency) {
      if (player) addPlayerNotification(player, 'Отключите авиарежим для совершения вызова', 'info');
      return;
    }
    const callId = `call_${Date.now()}`;
    const name = contact?.nameRu || cleanNum;
    const res = buildCallTranscript(contact, cleanNum, world, player);

    setActiveCall({
      id: callId,
      contact,
      name,
      number: cleanNum,
      status: 'dialing',
      durationSec: 0,
      muted: false,
      speaker: false,
      transcript: res.transcript
    });

    if (uiSettings.soundFeedbackOn) sound.playPhoneChime();

    window.setTimeout(() => {
      setActiveCall((curr) => {
        if (!curr || curr.id !== callId) return curr;
        if (!res.connected) {
          if (uiSettings.soundFeedbackOn) sound.playDeny();
          return { ...curr, status: 'ended' };
        }
        return { ...curr, status: 'connected' };
      });
    }, 1100);
  };

  const endActiveCall = () => {
    if (!activeCall) return;
    if (uiSettings.soundFeedbackOn) sound.click();
    const entry: PhoneCallEntry = {
      id: activeCall.id,
      contactId: activeCall.contact?.id,
      name: activeCall.name,
      number: activeCall.number,
      direction: 'outgoing',
      timestamp: currentTimeStr,
      durationSec: activeCall.durationSec
    };
    setCallLog((prev) => {
      const next = [entry, ...prev];
      savePhoneCallLog(next);
      return next;
    });
    setActiveCall(null);
  };

  // Resolve nearest human-readable world location label (interior -> owned apartment -> landmark)
  const getNearestLocationLabel = (): string => {
    if (!player) return 'Степной район';
    if (!world) return 'Окрестности';
    if (player.isInsideBuilding && player.insideBuildingId) {
      const bld = world.buildings.find((b) => b.id === player.insideBuildingId);
      if (bld) return bld.nameRu || bld.name || 'Помещение';
    }
    const ownedApt = getCityApartments().find(
      (a) =>
        a.isOwned &&
        typeof a.entranceWorldX === 'number' &&
        typeof a.entranceWorldY === 'number' &&
        Math.hypot(a.entranceWorldX - player.x, a.entranceWorldY - player.y) < 220
    );
    if (ownedApt) return ownedApt.address;

    const marks = collectLandmarks(world, hasFlatbodyStatics(world));
    let best: Landmark | null = null;
    let bestDist = Infinity;
    for (const m of marks) {
      const d = Math.hypot(m.x - player.x, m.y - player.y);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    if (best) {
      const meters = Math.round(pxToMeters(bestDist, world));
      return meters < 120 ? best.nameRu : `Рядом: ${best.nameRu}`;
    }
    return 'Трасса';
  };

  // Real Zoomed Camera Photo Capture
  const handleCapturePhoto = () => {
    if (uiSettings.soundFeedbackOn) sound.playCameraShutter();
    const isNight = calendar.timeHour < 6.5 || calendar.timeHour > 20.5;
    const shouldFlash = cameraFlashMode === 'on' || (cameraFlashMode === 'auto' && isNight);
    setCameraShutterEffect(true);
    setTimeout(() => setCameraShutterEffect(false), shouldFlash ? 220 : 140);

    try {
      const offscreen = document.createElement('canvas');
      offscreen.width = 540;
      offscreen.height = 720;
      if (drawZoomedCameraFrame(offscreen, zoomLevel, cameraMode === 'portrait', shouldFlash)) {
        const photoData = offscreen.toDataURL('image/jpeg', 0.86);
        const newPhoto: PhonePhotoEntry = {
          id: `photo_${Date.now()}`,
          dataUrl: photoData,
          timestamp: currentTimeStr,
          locationName: getNearestLocationLabel(),
          zoomLabel: `${zoomLevel}x`
        };
        setCapturedPhotos((prev) => {
          const next = [newPhoto, ...prev];
          savePhonePhotos(next);
          return next;
        });
        if (player) {
          addPlayerNotification(player, 'Снимок сохранён в «Фото»', 'pickup');
        }
      }
    } catch (err) {
      console.warn('Camera capture error', err);
    }
  };

  const handleNotesChange = (next: PhoneNoteEntry[]) => {
    setNotesList(next);
    savePhoneNotesList(next);
  };

  const handleDeletePhoto = (id: string) => {
    setCapturedPhotos((prev) => {
      const next = prev.filter((p) => p.id !== id);
      savePhonePhotos(next);
      return next;
    });
  };

  // Real landmarks + player-owned apartments & vehicles for Navigator
  const baseLandmarks = world ? collectLandmarks(world, hasFlatbodyStatics(world)) : [];
  const ownedAssetLandmarks: Landmark[] = [];
  if (world) {
    for (const apt of getCityApartments()) {
      if (apt.isOwned && typeof apt.entranceWorldX === 'number' && typeof apt.entranceWorldY === 'number') {
        ownedAssetLandmarks.push({
          id: `owned_apt_${apt.id}`,
          nameRu: `Моя квартира · ${apt.address}`,
          x: apt.entranceWorldX,
          y: apt.entranceWorldY,
          group: 'spawns',
          iconKey: 'spawn',
          description: apt.roomsLabel
        });
      }
    }
    for (const v of world.vehicles) {
      const isOwnedVeh = v.ownerId === 'player' || (v as any).playerOwned || (v as any).isSpawnedByPlayer;
      if (isOwnedVeh && v.id !== player?.currentVehicleId) {
        ownedAssetLandmarks.push({
          id: `owned_veh_${v.id}`,
          nameRu: `Моё авто · ${v.nameRu || v.type}`,
          x: v.x,
          y: v.y,
          group: 'transport',
          iconKey: 'car',
          description: `Топливо ${Math.round(v.fuelSystem?.tankLevel ?? 100)}%`
        });
      }
    }
  }
  const allLandmarks = [...ownedAssetLandmarks, ...baseLandmarks];

  const filteredLandmarks = allLandmarks
    .map((m) => {
      const pxDist = player ? Math.hypot(m.x - player.x, m.y - player.y) : 0;
      const meters = pxToMeters(pxDist, world);
      return { landmark: m, pxDist, meters };
    })
    .filter(({ landmark }) => {
      if (navCategory !== 'all') {
        if (navCategory === 'gas_stations' && landmark.group !== 'gas_stations') return false;
        if (navCategory === 'services' && landmark.group !== 'services') return false;
        if (navCategory === 'health' && landmark.group !== 'health' && landmark.iconKey !== 'hospital' && landmark.iconKey !== 'pharmacy') return false;
        if (navCategory === 'shops' && landmark.group !== 'shops') return false;
        if (navCategory === 'transport' && landmark.group !== 'transport') return false;
        if (navCategory === 'nature' && landmark.group !== 'nature') return false;
        if (navCategory === 'industrial' && landmark.group !== 'industrial') return false;
      }
      if (navSearch.trim()) {
        const q = navSearch.trim().toLowerCase();
        return landmark.nameRu.toLowerCase().includes(q) || landmark.description.toLowerCase().includes(q);
      }
      return true;
    })
    .sort((a, b) => a.pxDist - b.pxDist);

  // Weather derivation
  const getWeatherInfo = () => {
    const w = world?.weather || 'clear';
    const tempVal = Math.round(atmo.temperature);
    const tempStr = `${tempVal >= 0 ? '+' : ''}${tempVal}°`;
    const windSpeedMs = world?.wind
      ? Math.round(world.wind.speed * (world.wind.gust ?? 1.0) * 0.1 * 10) / 10
      : 0;
    const windStr = `${windSpeedMs} м/с`;
    const desc = getRussianWeatherDescription(w, atmo.isFreezing);
    const nyHint = getNewYearHudHint(calendar);
    const seasonStr = nyHint ? `${getRussianSeasonName(calendar.season)} · ${nyHint}` : getRussianSeasonName(calendar.season);

    switch (w) {
      case 'blizzard':
      case 'snow':
        return { icon: Snowflake, label: desc, temp: tempStr, windStr, seasonStr };
      case 'storm':
        return { icon: CloudLightning, label: desc, temp: tempStr, windStr, seasonStr };
      case 'rain':
        return { icon: CloudRain, label: desc, temp: tempStr, windStr, seasonStr };
      case 'drizzle':
        return { icon: CloudDrizzle, label: desc, temp: tempStr, windStr, seasonStr };
      case 'fog':
        return { icon: CloudFog, label: desc, temp: tempStr, windStr, seasonStr };
      case 'overcast':
        return { icon: Cloud, label: desc, temp: tempStr, windStr, seasonStr };
      default:
        return { icon: Sun, label: desc, temp: tempStr, windStr, seasonStr };
    }
  };

  const weather = getWeatherInfo();
  const WeatherIcon = weather.icon;
  const posIdx = APP_POS[activeApp] || 0;
  const taxiSys = TaxiFleetSystem.getInstance();
  const hasTaxiOffer = Boolean(taxiSys.pendingOffer);
  const unreadSmsCount = messages.filter((m) => !m.read && m.sender === 'contact').length;

  // Dynamic cellular signal based on distance to nearest building / town landmark + storm weather
  let nearestCoveragePx = Infinity;
  if (player && world) {
    for (const b of world.buildings) {
      const cx = b.x + b.width * 0.5;
      const cy = b.y + b.height * 0.5;
      const d = Math.hypot(cx - player.x, cy - player.y);
      if (d < nearestCoveragePx) nearestCoveragePx = d;
    }
    for (const lm of baseLandmarks) {
      if (lm.group === 'nature') continue;
      const d = Math.hypot(lm.x - player.x, lm.y - player.y);
      if (d < nearestCoveragePx) nearestCoveragePx = d;
    }
  }
  const coverageMeters = player && world && Number.isFinite(nearestCoveragePx) ? pxToMeters(nearestCoveragePx, world) : 0;
  const weatherSignalPenalty = world?.weather === 'storm' || world?.weather === 'blizzard' ? 1 : 0;
  const rawSignalBars =
    !player || !world
      ? 3
      : coverageMeters < 550
      ? 4
      : coverageMeters < 1400
      ? 3
      : coverageMeters < 2800
      ? 2
      : 1;
  const computedSignalBars = uiSettings.airplaneMode ? 0 : Math.max(1, rawSignalBars - weatherSignalPenalty);

  // Real Wi-Fi hotspot detection from player interior / owned apartment / nearby city buildings
  const WIFI_PUBLIC_TYPES = new Set([
    'shop',
    'shopping_mall',
    'business_center',
    'office',
    'hospital',
    'police_station',
    'fire_station',
    'gas_station_shop',
    'bakery_cafe',
    'coffee_bistro',
    'fast_food_restaurant',
    'pizzeria_restaurant',
    'electronics_store',
    'supermarket_store',
    'pharmacy_store',
    'commercial_gallery',
    'real_estate_agency',
    'car_dealership',
    'auto_service_center',
    'railway_station',
    'transit_hub',
    'cultural_center',
    'school_kindergarten',
    'sports_stadium'
  ]);
  let wifiNetworkName: string | null = null;
  if (player && world) {
    if (player.isInsideBuilding && player.insideBuildingId) {
      const insideBld = world.buildings.find((b) => b.id === player.insideBuildingId);
      wifiNetworkName = insideBld?.nameRu || insideBld?.name || 'Wi-Fi помещения';
    } else {
      const nearApt = getCityApartments().find(
        (a) =>
          a.isOwned &&
          typeof a.entranceWorldX === 'number' &&
          typeof a.entranceWorldY === 'number' &&
          Math.hypot(a.entranceWorldX - player.x, a.entranceWorldY - player.y) <= 280
      );
      if (nearApt) {
        wifiNetworkName = 'Домашний Wi-Fi';
      } else {
        let bestBldDist = 260;
        for (const b of world.buildings) {
          if (!WIFI_PUBLIC_TYPES.has(b.type) && !b.shopBrand) continue;
          const dx = Math.max(b.x - player.x, 0, player.x - (b.x + b.width));
          const dy = Math.max(b.y - player.y, 0, player.y - (b.y + b.height));
          const d = Math.hypot(dx, dy);
          if (d <= bestBldDist) {
            bestBldDist = d;
            wifiNetworkName = b.nameRu || b.name || 'Гостевой Wi-Fi';
          }
        }
      }
    }
  }

  const weatherAlert =
    world?.weather === 'storm'
      ? 'Штормовое предупреждение: сильный ветер и гроза'
      : world?.weather === 'blizzard'
      ? 'Метель: ухудшение видимости на дорогах'
      : world?.weather === 'fog'
      ? 'Плотный туман на дорогах'
      : (world?.iceFreezeProgress ?? 0) > 0.45
      ? 'Гололедица на дорожном покрытии'
      : null;

  const activeWallpaper = PHONE_WALLPAPERS.find((w) => w.id === uiSettings.wallpaperId) || PHONE_WALLPAPERS[0];
  const isFlatbodyWallpaper = activeWallpaper.id === 'wallpaper_flatbody';

  // Live Dynamic Island label
  const islandLiveLabel = activeCall
    ? `Вызов · ${Math.floor(activeCall.durationSec / 60)}:${String(activeCall.durationSec % 60).padStart(2, '0')}`
    : timerRunning
    ? `Таймер · ${Math.floor(timerRemainingSec / 60)}:${String(timerRemainingSec % 60).padStart(2, '0')}`
    : taxiSys.activeOrder
    ? 'Заказ такси'
    : flashlightOn
    ? 'Фонарик вкл.'
    : null;
  const privacyMicOrCamActive = activeApp === 'camera' || Boolean(activeCall);

  const activeGps = world?.gpsDestination || null;
  const activeGpsDistPx = activeGps && player ? Math.hypot(activeGps.x - player.x, activeGps.y - player.y) : 0;

  return (
    <ShadowHost css={phoneMenuCss} background="#09090b" zIndex={70}>
      <div
        id="phone-modal-backdrop"
        ref={backdropRef}
        className="ph-backdrop"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ph-stage" style={{ transform: `scale(${stageScale})` }}>
          <div
            id="phone-chassis"
            className={`ph-chassis${isRetro ? ' retro' : isFold ? ' fold' : ''}`}
            style={{
              ['--ph-chassis-accent' as any]: specs.accentHex || '#c9922b',
              background: `linear-gradient(145deg, ${specs.colorHex || '#24221f'}, #121110)`
            }}
          >
            {/* Interactive Side Hardware Buttons */}
            {!isRetro && (
              <>
                <button
                  type="button"
                  className="ph-hw-btn ph-hw-pwr"
                  title={isLocked ? 'Разблокировать экран' : 'Заблокировать экран'}
                  aria-label="Кнопка питания"
                  onClick={() => {
                    playUiClick();
                    setControlCenterOpen(false);
                    setIsLocked((l) => !l);
                  }}
                />
                <button
                  type="button"
                  className="ph-hw-btn ph-hw-vol1"
                  title="Громкость +"
                  aria-label="Громче"
                  onClick={() => adjustVolume(10)}
                />
                <button
                  type="button"
                  className="ph-hw-btn ph-hw-vol2"
                  title="Громкость -"
                  aria-label="Тише"
                  onClick={() => adjustVolume(-10)}
                />
              </>
            )}

            {/* Put away phone button */}
            <button
              id="phone-power-off-btn"
              type="button"
              onClick={onClose}
              className="ph-close-btn"
              title="Убрать телефон (Esc)"
              aria-label="Убрать телефон"
            >
              <X width={18} height={18} color="#e0ab45" />
            </button>

            {isRetro ? (
              <PhoneRetroView
                specs={specs}
                timeStr={currentTimeStr}
                dateStr={formatGameDate(calendar, 'short')}
                batteryLevel={batteryLevel}
                signalBars={computedSignalBars}
                flashlightOn={flashlightOn}
                airplaneMode={uiSettings.airplaneMode}
                contacts={contacts}
                messages={messages}
                notes={notesList}
                onToggleFlashlight={toggleTorch}
                onStartCall={(num, contact) => buildCallTranscript(contact, num, world, player)}
                onClose={onClose}
              />
            ) : (
              <div className="ph-bezel">
                <div id="phone-screen" className="ph-screen" style={{ background: activeWallpaper.cssBackground }}>
                  {/* Brightness Dimming Layer */}
                  {uiSettings.brightnessPct < 100 && (
                    <div
                      className="ph-brightness-veil"
                      style={{ opacity: Math.max(0, (100 - uiSettings.brightnessPct) * 0.0085) }}
                    />
                  )}

                  {/* Wallpaper Scene (mountain silhouette only on flatbody wallpaper) */}
                  <div className="ph-bg-scene">
                    {isFlatbodyWallpaper && (
                      <>
                        <div className="ph-bg-glow" style={{ transform: `translateX(${(3 - posIdx) * 10}px)` }} />
                        <svg className="ph-bg-mtn1" viewBox="0 0 800 360" preserveAspectRatio="none" style={{ transform: `translateX(${-posIdx * 5}px)` }}>
                          <path d="M0 220 L110 140 L210 195 L340 95 L460 185 L590 120 L710 190 L800 145 L800 360 L0 360 Z" fill="#2a1f14" opacity="0.72" />
                        </svg>
                        <svg className="ph-bg-mtn2" viewBox="0 0 800 360" preserveAspectRatio="none" style={{ transform: `translateX(${-posIdx * 9}px)` }}>
                          <path d="M0 265 L140 195 L270 250 L410 180 L550 255 L680 205 L800 245 L800 360 L0 360 Z" fill="#1a140e" />
                        </svg>
                        <svg className="ph-bg-mtn3" viewBox="0 0 800 360" preserveAspectRatio="none" style={{ transform: `translateX(${-posIdx * 14}px)` }}>
                          <path d="M0 310 L190 278 L390 312 L610 284 L800 315 L800 360 L0 360 Z" fill="#0f0c09" />
                        </svg>
                      </>
                    )}
                    <div className={'ph-bg-scrim' + (activeApp !== 'home' && !isLocked ? ' app-open' : '')} />
                  </div>

                  {/* Wipe bar */}
                  <div className="ph-wipe" ref={wipeRef} />

                  {/* Volume HUD */}
                  {volumeHudVisible && (
                    <div className="ph-vol-hud">
                      {uiSettings.volumePct === 0 ? <VolumeX width={15} height={15} color="#fff" /> : <Volume2 width={15} height={15} color="#fff" />}
                      <div className="ph-vol-track">
                        <div className="ph-vol-fill" style={{ height: `${uiSettings.volumePct}%` }} />
                      </div>
                      <span className="ph-num-clean" style={{ fontSize: 10, color: '#cfcbc1' }}>{uiSettings.volumePct}</span>
                    </div>
                  )}

                  {/* Top Transparent Status Bar (click opens Control Center) */}
                  <div
                    className={'ph-statusbar' + (activeApp !== 'home' && !isLocked ? ' app-mode' : '')}
                    onClick={() => {
                      playUiClick();
                      setControlCenterOpen((v) => !v);
                    }}
                    title="Открыть центр управления"
                  >
                    <span className="ph-clock">{currentTimeStr}</span>

                    {hasIslandCutout ? (
                      <button
                        id="phone-dynamic-island"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playUiClick();
                          setIslandExpanded((v) => !v);
                        }}
                        className={'ph-island' + (islandExpanded ? ' expanded' : islandLiveLabel ? ' live' : '')}
                      >
                        {islandExpanded || islandLiveLabel ? (
                          <span style={{ fontSize: 10.5, fontWeight: 600, color: '#f0c264', whiteSpace: 'nowrap' }}>
                            {islandLiveLabel || `${specs.seriesName} · ${specs.osName}`}
                          </span>
                        ) : (
                          <>
                            <span className="ph-lens" />
                            {privacyMicOrCamActive && <span className="ph-led" />}
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="ph-hole">
                        {privacyMicOrCamActive && <span className="ph-led" />}
                      </div>
                    )}

                    <div className="ph-status-r">
                      {uiSettings.airplaneMode ? (
                        <Plane width={12} height={12} color="#f0c264" />
                      ) : (
                        <>
                          <div className="ph-sig-bars" aria-label="Сигнал сети">
                            {[1, 2, 3, 4].map((b) => (
                              <i key={b} className={b <= computedSignalBars ? 'on' : ''} style={{ height: 3 + b * 2 }} />
                            ))}
                          </div>
                          {uiSettings.wifiEnabled && wifiNetworkName ? (
                            <Wifi width={12} height={12} color="#fff" />
                          ) : (
                            <span className="ph-net-tag">{specs.networkType || 'LTE'}</span>
                          )}
                        </>
                      )}
                      <span style={{ fontWeight: 700, color: batteryLevel < 20 ? '#d9745a' : '#fff' }}>
                        {batteryLevel}%
                      </span>
                      {isChargingInVehicle ? (
                        <BatteryCharging width={14} height={14} color="#9ac985" />
                      ) : (
                        <Battery width={14} height={14} color={batteryLevel < 20 ? '#d9745a' : '#fff'} />
                      )}
                    </div>
                  </div>

                  {/* Main App Viewport */}
                  <div className="ph-viewport">
                    {/* ====================== HOME SCREEN ====================== */}
                    {activeApp === 'home' && (
                      <div className={'ph-view' + (isBackNav ? ' back' : '')} key="home">
                        <div className="ph-home">
                          {/* Tappable Weather & Date Widget (opens Weather app) */}
                          <button
                            type="button"
                            onClick={() => handleAppOpen('weather')}
                            className="ph-hero"
                            title="Открыть прогноз погоды"
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 600, color: '#f0c264' }}>
                                {formatGameDate(calendar, 'full')}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 13, color: '#fff', fontWeight: 500 }}>
                                <WeatherIcon width={16} height={16} color="#f0c264" />
                                <span>{weather.label}</span>
                              </div>
                              <div className="ph-mut" style={{ fontSize: 11.5, marginTop: 4 }}>
                                {weather.seasonStr} · Ветер {weather.windStr}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', flex: 'none' }}>
                              <div className="ph-num-clean" style={{ fontSize: 38, fontWeight: 600, color: '#fff', lineHeight: 0.95 }}>
                                {weather.temp}
                              </div>
                              <div className="ph-mut ph-num-clean" style={{ fontSize: 11, marginTop: 4 }}>
                                {atmo.humidity}% · {atmo.pressureMmHg} мм
                              </div>
                            </div>
                          </button>

                          {/* Top-down 4-Column Colored App Grid */}
                          <div className="ph-app-grid">
                            <button type="button" onClick={() => handleAppOpen('weather')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-weather">
                                <Sun width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Погода</span>
                            </button>

                            <button type="button" onClick={() => handleAppOpen('gallery')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-gallery">
                                <ImageIcon width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Фото</span>
                            </button>

                            <button id="app-notes" type="button" onClick={() => handleAppOpen('notes')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-notes">
                                <FileText width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Заметки</span>
                            </button>

                            <button type="button" onClick={() => handleAppOpen('calculator')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-calc">
                                <Calculator width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Калькулятор</span>
                            </button>

                            <button type="button" onClick={() => handleAppOpen('clock')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-clock">
                                <Clock width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Часы</span>
                            </button>

                            <button id="app-taxi" type="button" onClick={() => handleAppOpen('taxi')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-taxi">
                                <Car width={24} height={24} strokeWidth={1.9} />
                                {hasTaxiOffer && <span className="ph-app-dot live" />}
                              </span>
                              <span className="ph-app-lbl">Такси</span>
                            </button>

                            <button id="app-settings" type="button" onClick={() => handleAppOpen('settings')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-settings">
                                <Settings width={24} height={24} strokeWidth={1.85} />
                              </span>
                              <span className="ph-app-lbl">Настройки</span>
                            </button>
                          </div>

                          <div className="ph-home-spacer" />

                          {/* Bottom Frosted Dock (4 Core Apps) */}
                          <div className="ph-dock">
                            <button id="app-phone" type="button" onClick={() => handleAppOpen('phone')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-phone">
                                <PhoneIcon width={22} height={22} strokeWidth={1.9} />
                              </span>
                              <span className="ph-app-lbl">Телефон</span>
                            </button>

                            <button id="app-messages" type="button" onClick={() => handleAppOpen('messages')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-msg">
                                <MessageSquare width={22} height={22} strokeWidth={1.9} />
                                {unreadSmsCount > 0 && <span className="ph-app-dot">{unreadSmsCount}</span>}
                              </span>
                              <span className="ph-app-lbl">Сообщения</span>
                            </button>

                            <button id="app-gps" type="button" onClick={() => handleAppOpen('gps')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-map">
                                <Compass width={22} height={22} strokeWidth={1.9} />
                              </span>
                              <span className="ph-app-lbl">Навигатор</span>
                            </button>

                            <button id="app-camera" type="button" onClick={() => handleAppOpen('camera')} className="ph-app-icon">
                              <span className="ph-app-squircle ph-ic-cam">
                                <Camera width={22} height={22} strokeWidth={1.9} />
                              </span>
                              <span className="ph-app-lbl">Камера</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ====================== PHONE / DIALER APP ====================== */}
                    {activeApp === 'phone' && (
                      <PhoneDialerApp
                        contacts={contacts}
                        callLog={callLog}
                        soundFeedbackOn={uiSettings.soundFeedbackOn}
                        airplaneMode={uiSettings.airplaneMode}
                        onStartCall={startVoiceCall}
                        onOpenChat={openChatThread}
                        onNavigateToContact={(c) => {
                          if (!c.coords) return;
                          playUiClick();
                          setSelectedLandmarkId(null);
                          setNavFocusPoint(c.coords);
                          if (onSetGpsTarget) {
                            onSetGpsTarget({ x: c.coords.x, y: c.coords.y, name: c.nameRu });
                          }
                          if (player) addPlayerNotification(player, `Маршрут: ${c.nameRu}`, 'info');
                          handleAppOpen('gps');
                        }}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== MESSAGES APP ====================== */}
                    {activeApp === 'messages' && (
                      <PhoneMessagesApp
                        contacts={contacts}
                        messages={messages}
                        selectedContact={selectedContact}
                        onSelectContact={(c) => {
                          if (c) openChatThread(c);
                          else setSelectedContact(null);
                        }}
                        onSendMessage={handleSendMessage}
                        onStartCall={startVoiceCall}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== NAVIGATOR APP (REAL INTERACTIVE MAP) ====================== */}
                    {activeApp === 'gps' && (
                      <div className={'ph-view' + (isBackNav ? ' back' : '')} key="gps">
                        <div className="ph-app-top">
                          <div className="ph-app-top-l">
                            <button type="button" onClick={handleBack} className="ph-back" aria-label="Назад">
                              <ChevronLeft width={18} height={18} />
                            </button>
                            <div style={{ minWidth: 0 }}>
                              <div className="ph-app-ttl">Навигатор</div>
                              <div className="ph-app-sub">
                                {activeGps
                                  ? `Маршрут: ${activeGps.name || 'Точка'}`
                                  : `Курс ${player ? Math.round(((player.angle * 180) / Math.PI + 360) % 360) : 0}°`}
                              </div>
                            </div>
                          </div>
                          {activeGps && onSetGpsTarget && (
                            <button
                              type="button"
                              onClick={() => {
                                playUiClick();
                                onSetGpsTarget(null);
                                if (player) addPlayerNotification(player, 'Маршрут GPS сброшен', 'info');
                              }}
                              className="ph-btn ph-btn-d ph-btn-sm"
                            >
                              Сбросить
                            </button>
                          )}
                        </div>

                        <div style={{ padding: '10px 12px 0', display: 'flex', flexDirection: 'column', gap: 8, flex: 'none' }}>
                          <PhoneMapCanvas
                            world={world}
                            player={player}
                            height={210}
                            interactive={true}
                            focusPoint={navFocusPoint}
                            selectedLandmarkId={selectedLandmarkId}
                            onSelectPoint={(pt) => {
                              playUiClick();
                              if (pt.landmark) {
                                setSelectedLandmarkId(pt.landmark.id);
                                if (onSetGpsTarget) {
                                  onSetGpsTarget({ x: pt.landmark.x, y: pt.landmark.y, name: pt.landmark.nameRu });
                                }
                                if (player) addPlayerNotification(player, `Маршрут: ${pt.landmark.nameRu}`, 'info');
                              } else {
                                setSelectedLandmarkId(null);
                                if (onSetGpsTarget) {
                                  onSetGpsTarget({ x: pt.x, y: pt.y, name: 'Метка на карте' });
                                }
                                if (player) addPlayerNotification(player, 'Маршрут проложен к точке на карте', 'info');
                              }
                            }}
                          />

                          {activeGps && (
                            <div className="ph-panel" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderColor: 'rgba(224, 171, 69, 0.45)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                <Navigation width={15} height={15} color="#e0ab45" style={{ flex: 'none' }} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {activeGps.name || 'Точка назначения'}
                                  </div>
                                  <div className="ph-mut ph-num-clean" style={{ fontSize: 11 }}>
                                    {formatDistance(pxToMeters(activeGpsDistPx, world))} · {formatEta(activeGpsDistPx)}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          <input
                            type="text"
                            value={navSearch}
                            onChange={(e) => setNavSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') return;
                              e.stopPropagation();
                              e.nativeEvent.stopPropagation();
                            }}
                            placeholder="Поиск мест и адресов..."
                            className="ph-inp"
                            style={{ height: 34, fontSize: 12.5 }}
                          />

                          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                            {[
                              { id: 'all', label: 'Все' },
                              { id: 'gas_stations', label: GROUP_LABELS.gas_stations },
                              { id: 'services', label: GROUP_LABELS.services },
                              { id: 'health', label: GROUP_LABELS.health },
                              { id: 'shops', label: GROUP_LABELS.shops },
                              { id: 'transport', label: GROUP_LABELS.transport },
                              { id: 'nature', label: GROUP_LABELS.nature },
                              { id: 'industrial', label: GROUP_LABELS.industrial }
                            ].map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setNavCategory(cat.id)}
                                className={'ph-chip' + (navCategory === cat.id ? ' on' : '')}
                              >
                                {cat.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="ph-scroll" style={{ paddingTop: 6 }}>
                          {filteredLandmarks.length === 0 ? (
                            <div className="ph-panel" style={{ textAlign: 'center', padding: 18 }}>
                              <div className="ph-mut" style={{ fontSize: 12 }}>Объекты не найдены</div>
                            </div>
                          ) : (
                            <div className="ph-list">
                              {filteredLandmarks.slice(0, 80).map(({ landmark, meters }) => (
                                <div key={landmark.id} className="ph-row" style={{ padding: '9px 12px' }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedLandmarkId(landmark.id);
                                      setNavFocusPoint({ x: landmark.x, y: landmark.y });
                                    }}
                                    style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}
                                  >
                                    <MapPin width={15} height={15} color="#e0ab45" style={{ flex: 'none' }} />
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {landmark.nameRu}
                                      </div>
                                      <div className="ph-mut ph-num-clean" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        <span style={{ color: '#f0c264', fontWeight: 600 }}>{formatDistance(meters)}</span>
                                        {landmark.description ? ` · ${landmark.description}` : ''}
                                      </div>
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playUiClick();
                                      setSelectedLandmarkId(landmark.id);
                                      setNavFocusPoint({ x: landmark.x, y: landmark.y });
                                      if (onSetGpsTarget) {
                                        onSetGpsTarget({ x: landmark.x, y: landmark.y, name: landmark.nameRu });
                                      }
                                      if (player) addPlayerNotification(player, `Маршрут: ${landmark.nameRu}`, 'info');
                                    }}
                                    className="ph-btn ph-btn-p ph-btn-sm"
                                  >
                                    <Navigation width={12} height={12} /> Курс
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* ====================== LIVE CAMERA APP ====================== */}
                    {activeApp === 'camera' && (
                      <div className={'ph-view' + (isBackNav ? ' back' : '')} key="camera" style={{ background: '#050507' }}>
                        <div className="ph-app-top">
                          <div className="ph-app-top-l">
                            <button type="button" onClick={handleBack} className="ph-back" aria-label="Назад">
                              <ChevronLeft width={18} height={18} />
                            </button>
                            <div style={{ minWidth: 0 }}>
                              <div className="ph-app-ttl">Камера</div>
                              <div className="ph-app-sub">{(specs.cameraSpecs || '48 MP').split('+')[0].trim()}</div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                playUiClick();
                                setCameraFlashMode((m) => (m === 'auto' ? 'on' : m === 'on' ? 'off' : 'auto'));
                              }}
                              className="ph-btn ph-btn-s ph-btn-sm"
                              title="Вспышка"
                            >
                              <Zap width={13} height={13} color={cameraFlashMode === 'on' ? '#f0c264' : '#cfcbc1'} />
                              <span>{cameraFlashMode === 'auto' ? 'Авто' : cameraFlashMode === 'on' ? 'Вкл' : 'Выкл'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                playUiClick();
                                setCameraGridOn((g) => !g);
                              }}
                              className="ph-btn ph-btn-s ph-btn-sm"
                              title="Сетка"
                              aria-label="Сетка"
                            >
                              <Grid width={13} height={13} color={cameraGridOn ? '#e0ab45' : '#8f8b81'} />
                            </button>
                          </div>
                        </div>

                        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#050507' }}>
                          <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <canvas
                              ref={viewfinderCanvasRef}
                              width={360}
                              height={480}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />

                            {cameraGridOn && (
                              <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(3, 1fr)', pointerEvents: 'none', opacity: 0.22 }}>
                                <div style={{ borderRight: '1px solid #fff', borderBottom: '1px solid #fff' }} />
                                <div style={{ borderRight: '1px solid #fff', borderBottom: '1px solid #fff' }} />
                                <div style={{ borderBottom: '1px solid #fff' }} />
                                <div style={{ borderRight: '1px solid #fff', borderBottom: '1px solid #fff' }} />
                                <div style={{ borderRight: '1px solid #fff', borderBottom: '1px solid #fff' }} />
                                <div style={{ borderBottom: '1px solid #fff' }} />
                                <div style={{ borderRight: '1px solid #fff' }} />
                                <div style={{ borderRight: '1px solid #fff' }} />
                                <div />
                              </div>
                            )}

                            <div style={{ position: 'absolute', width: 58, height: 58, border: '1.5px solid rgba(224, 171, 69, 0.78)', borderRadius: 8, pointerEvents: 'none' }} />

                            {cameraShutterEffect && (
                              <div style={{ position: 'absolute', inset: 0, background: '#fff', zIndex: 20 }} />
                            )}
                          </div>

                          {/* Zoom & Mode Controls */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0 6px', background: '#09090b' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                              {availableZooms.map((z) => (
                                <button
                                  key={z}
                                  type="button"
                                  onClick={() => {
                                    playUiClick();
                                    setZoomLevel(z);
                                  }}
                                  style={{
                                    minWidth: 34,
                                    height: 26,
                                    padding: '0 8px',
                                    borderRadius: 13,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    background: zoomLevel === z ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)',
                                    color: zoomLevel === z ? '#f0c264' : '#cfcbc1'
                                  }}
                                >
                                  {z}x
                                </button>
                              ))}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: 18, fontSize: 12 }}>
                              <button
                                type="button"
                                onClick={() => setCameraMode('photo')}
                                style={{ fontWeight: cameraMode === 'photo' ? 700 : 500, color: cameraMode === 'photo' ? '#f0c264' : '#8f8b81' }}
                              >
                                Фото
                              </button>
                              <button
                                type="button"
                                onClick={() => setCameraMode('portrait')}
                                style={{ fontWeight: cameraMode === 'portrait' ? 700 : 500, color: cameraMode === 'portrait' ? '#f0c264' : '#8f8b81' }}
                              >
                                Портрет
                              </button>
                            </div>
                          </div>

                          {/* Shutter Bar */}
                          <div style={{ height: 86, background: '#09090b', display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '0 24px 18px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                playUiClick();
                                setGalleryInitialPhotoId(capturedPhotos[0]?.id || null);
                                setActiveApp('gallery');
                              }}
                              style={{
                                width: 44,
                                height: 44,
                                borderRadius: 10,
                                background: 'rgba(255,255,255,0.08)',
                                border: '1px solid rgba(255,255,255,0.16)',
                                overflow: 'hidden',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                              title="Открыть галерею"
                              aria-label="Открыть галерею"
                            >
                              {capturedPhotos.length > 0 ? (
                                <img src={capturedPhotos[0].dataUrl} alt="Галерея" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <ImageIcon width={18} height={18} color="#a29e93" />
                              )}
                            </button>

                            <button
                              id="camera-shutter-button"
                              type="button"
                              onClick={handleCapturePhoto}
                              style={{
                                width: 58,
                                height: 58,
                                borderRadius: '50%',
                                border: '3px solid #fff',
                                padding: 4,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                              aria-label="Сделать снимок"
                            >
                              <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: '#fff' }} />
                            </button>

                            <div style={{ width: 44, textAlign: 'center' }}>
                              <div className="ph-num-clean" style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>{capturedPhotos.length}</div>
                              <div className="ph-mut" style={{ fontSize: 10 }}>фото</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ====================== GALLERY APP ====================== */}
                    {activeApp === 'gallery' && (
                      <PhoneGalleryApp
                        photos={capturedPhotos}
                        initialPhotoId={galleryInitialPhotoId}
                        soundFeedbackOn={uiSettings.soundFeedbackOn}
                        onDeletePhoto={handleDeletePhoto}
                        onOpenCamera={() => handleAppOpen('camera')}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== NOTES APP ====================== */}
                    {activeApp === 'notes' && (
                      <PhoneNotesApp
                        notes={notesList}
                        currentTimeStr={currentTimeStr}
                        soundFeedbackOn={uiSettings.soundFeedbackOn}
                        onChangeNotes={handleNotesChange}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== WEATHER APP ====================== */}
                    {activeApp === 'weather' && (
                      <PhoneWeatherApp
                        world={world}
                        calendar={calendar}
                        atmo={atmo}
                        weatherIcon={WeatherIcon}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== CALCULATOR APP ====================== */}
                    {activeApp === 'calculator' && (
                      <PhoneCalculatorApp
                        soundFeedbackOn={uiSettings.soundFeedbackOn}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== CLOCK APP ====================== */}
                    {activeApp === 'clock' && (
                      <PhoneClockApp
                        timeStr={currentTimeStr}
                        areaLabel={getNearestLocationLabel()}
                        calendar={calendar}
                        swRunning={swRunning}
                        swElapsedMs={swElapsedMs}
                        onToggleStopwatch={() => setSwRunning((r) => !r)}
                        onResetStopwatch={() => {
                          setSwRunning(false);
                          setSwElapsedMs(0);
                        }}
                        timerRemainingSec={timerRemainingSec}
                        timerRunning={timerRunning}
                        onSetTimer={(sec) => {
                          setTimerRunning(false);
                          setTimerRemainingSec(sec);
                        }}
                        onToggleTimer={() => setTimerRunning((r) => !r)}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== TAXI FLEET APP ====================== */}
                    {activeApp === 'taxi' && (
                      <PhoneTaxiApp
                        player={player}
                        world={world}
                        onSetGpsTarget={onSetGpsTarget}
                        onBack={handleBack}
                      />
                    )}

                    {/* ====================== SETTINGS APP (WITH ABOUT DEVICE) ====================== */}
                    {activeApp === 'settings' && (
                      <PhoneSettingsApp
                        item={item}
                        specs={specs}
                        player={player}
                        batteryLevel={batteryLevel}
                        isCharging={isChargingInVehicle}
                        wifiNetworkName={wifiNetworkName}
                        signalBars={computedSignalBars}
                        photosCount={capturedPhotos.length}
                        notesCount={notesList.length}
                        settings={uiSettings}
                        onUpdateSettings={updateSettings}
                        onBack={handleBack}
                      />
                    )}
                  </div>

                  {/* Active Voice Call Screen */}
                  {activeCall && (
                    <ActiveCallScreen
                      call={activeCall}
                      onToggleMute={() => setActiveCall((c) => (c ? { ...c, muted: !c.muted } : null))}
                      onToggleSpeaker={() => setActiveCall((c) => (c ? { ...c, speaker: !c.speaker } : null))}
                      onEndCall={endActiveCall}
                    />
                  )}

                  {/* Pull-down Control Center */}
                  {controlCenterOpen && (
                    <PhoneControlCenter
                      settings={uiSettings}
                      wifiNetworkName={wifiNetworkName}
                      flashlightOn={flashlightOn}
                      unreadSms={unreadSmsCount}
                      batteryLevel={batteryLevel}
                      hasTaxiOffer={hasTaxiOffer}
                      activeGpsName={activeGps?.name || null}
                      lowFuelPct={currentVehicle?.fuelSystem?.tankLevel ?? null}
                      weatherAlert={weatherAlert}
                      onUpdateSettings={updateSettings}
                      onToggleFlashlight={toggleTorch}
                      onLockPhone={() => setIsLocked(true)}
                      onOpenMessages={() => handleAppOpen('messages')}
                      onOpenTaxi={() => handleAppOpen('taxi')}
                      onOpenGps={() => handleAppOpen('gps')}
                      onClose={() => setControlCenterOpen(false)}
                    />
                  )}

                  {/* Lock Screen */}
                  {isLocked && (
                    <PhoneLockScreen
                      timeStr={currentTimeStr}
                      calendar={calendar}
                      weatherTemp={weather.temp}
                      weatherLabel={weather.label}
                      unreadSms={unreadSmsCount}
                      flashlightOn={flashlightOn}
                      specs={specs}
                      onUnlock={() => {
                        playUiClick();
                        setIsLocked(false);
                      }}
                      onToggleFlashlight={toggleTorch}
                      onOpenCamera={() => {
                        playUiClick();
                        setIsLocked(false);
                        setActiveApp('camera');
                      }}
                    />
                  )}

                  {/* Floating Home Gesture Bar */}
                  {!isLocked && (
                    <div className="ph-home-bar-wrap">
                      <button
                        id="phone-home-gesture-bar"
                        type="button"
                        onClick={() => {
                          playUiClick();
                          setControlCenterOpen(false);
                          setIsBackNav(true);
                          triggerWipe();
                          setActiveApp('home');
                          setSelectedContact(null);
                        }}
                        className="ph-home-bar"
                        title="На главный экран"
                        aria-label="На главный экран"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {!hideHints && (
            <div className="ph-hint-strip">
              <span>
                <span className="ph-key">Esc</span>
                {activeApp === 'home' ? 'Убрать телефон' : 'Назад'}
              </span>
              {!isRetro && (
                <span>
                  <span className="ph-key">Статус-бар</span>
                  Центр управления
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </ShadowHost>
  );
};
