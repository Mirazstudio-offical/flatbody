/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  Phone,
  PhoneOff,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Delete,
  Mic,
  MicOff,
  Volume2,
  Grid3x3,
  MessageSquare,
  Send,
  Users,
  Clock,
  Wifi,
  WifiOff,
  Plane,
  Flashlight,
  VolumeX,
  Sun,
  Lock,
  Camera,
  Ambulance,
  Wrench,
  Car,
  ShieldAlert,
  Shield,
  Building2,
  Navigation,
  Bell
} from 'lucide-react';
import type { GameWorld, Player, PhoneSpecs, Vehicle } from '../types';
import { PHONE_CONTACTS, type PhoneContact } from '../phoneData';
import type { PhoneCallEntry, PhoneChatEntry, PhoneUiSettings } from '../saveStorage';
import { sound } from '../audio';
import { dispatchFireEngine, isFireEngineDispatchedFor } from '../aiTraffic';
import { TaxiFleetSystem } from '../taxiSystem';
import {
  formatGameDate,
  calculateClimateAtmosphere,
  createInitialCalendarState,
  getRussianWeatherDescription,
  describeRoadCondition
} from '../calendarSystem';
import type { GameCalendarState } from '../types';
import { collectLandmarks, type Landmark } from '../map/landmarks';
import { hasFlatbodyStatics } from '../worldBounds';
import { pxToMeters } from '../worldScale';
import { formatDistance } from '../map/mapTheme';
import { getCityApartments } from '../propertySystem';
import { DEALERSHIP_CARS } from './CarDealershipModal';
import { CAR_CONFIGS, PX_S_TO_SPEED_KMH } from '../vehicleHelpers';

export interface ActiveCallSession {
  id: string;
  contact?: PhoneContact;
  name: string;
  number: string;
  status: 'dialing' | 'connected' | 'ended';
  durationSec: number;
  muted: boolean;
  speaker: boolean;
  transcript: string;
}

const CONTACT_ICON_MAP: Record<string, React.ComponentType<{ width?: number; height?: number; color?: string }>> = {
  Ambulance,
  Wrench,
  Car,
  ShieldAlert,
  Shield,
  Building2
};

export function ContactAvatar({ contact, size = 38 }: { contact: PhoneContact; size?: number }) {
  const Icon = CONTACT_ICON_MAP[contact.avatarIcon] || Phone;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.34),
        background: `${contact.avatarColor}26`,
        border: `1px solid ${contact.avatarColor}66`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none'
      }}
    >
      <Icon width={Math.round(size * 0.48)} height={Math.round(size * 0.48)} color={contact.avatarColor} />
    </div>
  );
}

/** Builds world-aware phone contacts linked to real buildings/services on the current map. */
export function buildWorldPhoneContacts(world: GameWorld | null | undefined, player: Player | null): PhoneContact[] {
  const landmarks = world ? collectLandmarks(world, hasFlatbodyStatics(world)) : [];
  const nearestMark = (pred: (m: Landmark) => boolean): { mark: Landmark; distMeters: number } | null => {
    if (landmarks.length === 0) return null;
    let best: Landmark | null = null;
    let bestPx = Infinity;
    for (const m of landmarks) {
      if (!pred(m)) continue;
      const d = player ? Math.hypot(m.x - player.x, m.y - player.y) : 0;
      if (d < bestPx) {
        bestPx = d;
        best = m;
      }
    }
    if (!best) return null;
    return { mark: best, distMeters: player ? pxToMeters(bestPx, world) : 0 };
  };

  const fire = nearestMark((m) => m.iconKey === 'fire' || m.nameRu.toLowerCase().includes('пожар'));
  const hosp = nearestMark((m) => m.iconKey === 'hospital' || m.nameRu.toLowerCase().includes('больниц'));
  const police = nearestMark((m) => m.iconKey === 'police' || m.nameRu.toLowerCase().includes('полиц') || m.nameRu.toLowerCase().includes('увд'));
  const pitstop = nearestMark((m) => m.iconKey === 'garage' || m.nameRu.toLowerCase().includes('pit-stop') || m.nameRu.toLowerCase().includes('автосервис'));
  const agency = nearestMark((m) => m.iconKey === 'agency' || m.nameRu.toLowerCase().includes('недвижимост'));
  const dealer = nearestMark((m) => m.iconKey === 'car' || m.nameRu.toLowerCase().includes('автосалон'));

  const out: PhoneContact[] = [
    {
      id: 'contact_mchs',
      nameRu: fire ? fire.mark.nameRu : 'Служба спасения 112',
      role: 'ЕДДС и Пожарная охрана',
      number: '112',
      avatarColor: '#f97316',
      avatarIcon: 'ShieldAlert',
      description: 'Единая дежурно-диспетчерская служба. Вызов пожарного расчёта к очагу возгорания.',
      actionType: 'emergency',
      coords: fire ? { x: fire.mark.x, y: fire.mark.y } : undefined,
      distanceMeters: fire?.distMeters
    },
    {
      id: 'contact_hospital',
      nameRu: hosp ? hosp.mark.nameRu : 'Скорая помощь',
      role: 'Приёмный покой',
      number: '103',
      avatarColor: '#ef4444',
      avatarIcon: 'Ambulance',
      description: 'Оценка состояния здоровья, травм и маршрут до приёмного покоя.',
      actionType: 'hospital',
      coords: hosp ? { x: hosp.mark.x, y: hosp.mark.y } : undefined,
      distanceMeters: hosp?.distMeters
    },
    {
      id: 'contact_police',
      nameRu: police ? police.mark.nameRu : 'Полиция',
      role: 'Дежурная часть',
      number: '102',
      avatarColor: '#3b82f6',
      avatarIcon: 'Shield',
      description: 'Городское управление внутренних дел и дорожная инспекция.',
      actionType: 'police',
      coords: police ? { x: police.mark.x, y: police.mark.y } : undefined,
      distanceMeters: police?.distMeters
    },
    {
      id: 'contact_pitstop',
      nameRu: pitstop ? pitstop.mark.nameRu : 'Автотехцентр',
      role: 'Сервис и диагностика',
      number: '115',
      avatarColor: '#0284c7',
      avatarIcon: 'Wrench',
      description: 'Диагностика текущего автомобиля, шиномонтаж и заправка.',
      actionType: 'pitstop',
      coords: pitstop ? { x: pitstop.mark.x, y: pitstop.mark.y } : undefined,
      distanceMeters: pitstop?.distMeters
    },
    {
      id: 'contact_taxi',
      nameRu: 'Степь-Такси',
      role: 'Диспетчерская смены',
      number: '700',
      avatarColor: '#eab308',
      avatarIcon: 'Car',
      description: 'Линия таксопарка и статус активной смены.',
      actionType: 'taxi'
    }
  ];

  if (agency) {
    out.push({
      id: 'contact_agency',
      nameRu: agency.mark.nameRu,
      role: 'Недвижимость и сделки',
      number: '240',
      avatarColor: '#10b981',
      avatarIcon: 'Building2',
      description: agency.mark.description || 'Оформление квартир и проверка объектов в городе.',
      actionType: 'agency',
      coords: { x: agency.mark.x, y: agency.mark.y },
      distanceMeters: agency.distMeters
    });
  }

  if (dealer) {
    out.push({
      id: 'contact_dealer',
      nameRu: dealer.mark.nameRu,
      role: 'Автосалон',
      number: '250',
      avatarColor: '#8b5cf6',
      avatarIcon: 'Car',
      description: dealer.mark.description || 'Продажа новых и подержанных автомобилей.',
      actionType: 'dealership',
      coords: { x: dealer.mark.x, y: dealer.mark.y },
      distanceMeters: dealer.distMeters
    });
  }

  return out.length > 0 ? out : PHONE_CONTACTS;
}

export function normalizeDigits(num: string): string {
  return num.replace(/\D/g, '');
}

export function findContactByNumber(contacts: PhoneContact[], raw: string): PhoneContact | undefined {
  const digits = normalizeDigits(raw);
  if (!digits) return undefined;
  return contacts.find((c) => {
    const parts = c.number.split('/').map((p) => normalizeDigits(p));
    return parts.some((p) => p === digits || (digits.length >= 6 && p.endsWith(digits)));
  });
}

export function buildCallTranscript(
  contact: PhoneContact | undefined,
  dialedNumber: string,
  world: GameWorld | null | undefined,
  player: Player | null
): { connected: boolean; transcript: string } {
  const digits = normalizeDigits(dialedNumber);
  if (!contact && !['112', '03', '103', '101', '102', '115', '700', '240', '250'].includes(digits)) {
    return {
      connected: false,
      transcript: 'Набранный номер не обслуживается или абонент вне зоны действия сети.'
    };
  }

  const actionType =
    contact?.actionType ||
    (digits === '03' || digits === '103'
      ? 'hospital'
      : digits === '102'
      ? 'police'
      : digits === '115'
      ? 'pitstop'
      : digits === '700'
      ? 'taxi'
      : 'emergency');

  const distText =
    typeof contact?.distanceMeters === 'number' && contact.distanceMeters > 0
      ? ` Расстояние до объекта: ${formatDistance(contact.distanceMeters)}.`
      : '';

  if (actionType === 'emergency') {
    let activeFirePos: { x: number; y: number } | null = null;
    if (world && player) {
      let bestDistSq = 2400 * 2400;
      for (const v of world.vehicles) {
        if (v.damage && !v.damage.isFullyBurnt) {
          const onFire =
            v.damage.engineFire ||
            v.damage.fuelTankFire ||
            v.damage.cabinFire ||
            v.damage.underHoodSmolder ||
            (v.damage.fireIntensity || 0) > 0;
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
        return {
          connected: true,
          transcript: 'Оператор 112: Пожарный расчёт уже в пути к вашему участку. Освободите проезд.'
        };
      }
      if (dispatchFireEngine(world, { x: player.x, y: player.y }, activeFirePos.x, activeFirePos.y, player)) {
        return {
          connected: true,
          transcript: 'Оператор 112: Сигнал принят, пожарный расчёт выехал по вашему местоположению.'
        };
      }
      return {
        connected: true,
        transcript: 'Оператор 112: Все расчёты на выезде. Используйте огнетушитель или песок до прибытия бригады.'
      };
    }

    return {
      connected: true,
      transcript: `Дежурный МЧС 112: Очагов возгорания вблизи вас не зафиксировано.${distText}`
    };
  }

  if (actionType === 'hospital') {
    const hp = Math.round(player?.needs?.health ?? 100);
    const bloodLoss = Math.round(player?.bodyState?.bloodLoss ?? 0);
    const allInjuries = player?.bodyState?.bodyParts ? Object.values(player.bodyState.bodyParts).flat() : [];
    const activeWounds = allInjuries.filter((inj) => !inj?.treated).length;
    if (hp < 50 || bloodLoss > 10 || activeWounds > 0) {
      return {
        connected: true,
        transcript: `Дежурный врач (103): Зафиксированы показатели — здоровье ${hp}%, кровопотеря ${bloodLoss}%, активных травм ${activeWounds}. Наложите бинт и направляйтесь в приёмный покой.${distText}`
      };
    }
    return {
      connected: true,
      transcript: `Дежурный врач (103): Показатели в норме (${hp}%). Приёмное отделение открыто круглосуточно.${distText}`
    };
  }

  if (actionType === 'police') {
    return {
      connected: true,
      transcript: `Дежурная часть 102: Линия открыта, обстановка на дорогах под контролем.${distText}`
    };
  }

  if (actionType === 'pitstop') {
    const currentVeh = player?.isInVehicle && player.currentVehicleId && world
      ? world.vehicles.find((v) => v.id === player.currentVehicleId)
      : null;
    if (currentVeh) {
      const issues: string[] = [];
      const tankPct = currentVeh.fuelSystem?.tankLevel;
      const es = currentVeh.engineState;
      if (typeof tankPct === 'number' && tankPct < 15) issues.push(`низкий уровень топлива (${Math.round(tankPct)}%)`);
      if (es && es.batteryCharge < 20) issues.push(`разряжена АКБ (${Math.round(es.batteryCharge)}%)`);
      if (es && es.engineHealth < 55) issues.push(`износ/повреждение двигателя (${Math.round(es.engineHealth)}%)`);
      if (es && es.radiatorPunctured) issues.push('пробит радиатор');
      if (es && es.isSeized) issues.push('двигатель заклинил');
      if (issues.length > 0) {
        return {
          connected: true,
          transcript: `Мастер PIT-STOP: По вашему авто зафиксировано — ${issues.join(', ')}.${distText}`
        };
      }
      return {
        connected: true,
        transcript: `Приёмка PIT-STOP: Критических отказов по двигателю и топливу не обнаружено.${distText}`
      };
    }
    return {
      connected: true,
      transcript: `Приёмка PIT-STOP: Подъёмник и шиномонтаж работают круглосуточно.${distText}`
    };
  }

  if (actionType === 'taxi') {
    const taxi = TaxiFleetSystem.getInstance();
    if (taxi.activeOrder) {
      return {
        connected: true,
        transcript: `Диспетчер: Выполняется заказ («${taxi.activeOrder.passengerName}» -> ${taxi.activeOrder.dropoff.name}).`
      };
    }
    if (taxi.profile.isShiftActive) {
      return {
        connected: true,
        transcript: `Диспетчер: Смена активна, рейтинг ${taxi.profile.rating.toFixed(2)}. Ожидайте входящих вызовов в приложении «Такси».`
      };
    }
    return {
      connected: true,
      transcript: `Диспетчер: Линия свободна. Сядьте в автомобиль и начните смену в приложении «Такси».`
    };
  }

  if (actionType === 'agency') {
    return {
      connected: true,
      transcript: `Агентство «ГлавНедвижимость»: Приём заявок на покупку и оформление квартир в городе.${distText}`
    };
  }

  if (actionType === 'dealership') {
    return {
      connected: true,
      transcript: `Автосалон: В продаже легковые и коммерческие автомобили. Заезжайте на площадку.${distText}`
    };
  }

  return {
    connected: true,
    transcript: `Соединение установлено.${distText}`
  };
}

/** Generates a world-connected, intent-aware SMS reply based on live game state and user text. */
export function buildWorldSmsReply(
  contact: PhoneContact,
  sentText: string,
  world: GameWorld | null | undefined,
  player: Player | null,
  currentVehicle: Vehicle | null
): string {
  const q = sentText.trim().toLowerCase();
  const distTxt =
    typeof contact.distanceMeters === 'number' && contact.distanceMeters > 0
      ? ` Расстояние: ${formatDistance(contact.distanceMeters)}.`
      : '';

  if (contact.actionType === 'emergency') {
    let fireCount = 0;
    let nearestFire: { x: number; y: number; distPx: number; kind: string } | null = null;
    if (world && player) {
      for (const v of world.vehicles) {
        if (v.damage && !v.damage.isFullyBurnt) {
          const onFire =
            v.damage.engineFire ||
            v.damage.fuelTankFire ||
            v.damage.cabinFire ||
            v.damage.underHoodSmolder ||
            (v.damage.fireIntensity || 0) > 0;
          if (onFire) {
            fireCount += 1;
            const d = Math.hypot(v.x - player.x, v.y - player.y);
            if (!nearestFire || d < nearestFire.distPx) {
              nearestFire = { x: v.x, y: v.y, distPx: d, kind: v.nameRu || CAR_CONFIGS[v.type]?.name || 'транспорт' };
            }
          }
        }
      }
      if (world.stains) {
        for (const st of world.stains) {
          if (st.onFire && (st.fireIntensity || 0) > 0) {
            fireCount += 1;
            const d = Math.hypot(st.x - player.x, st.y - player.y);
            if (!nearestFire || d < nearestFire.distPx) {
              nearestFire = { x: st.x, y: st.y, distPx: d, kind: 'очаг на грунте/асфальте' };
            }
          }
        }
      }
    }

    if (/(погод|ветер|шторм|метел|темп|прогноз|мороз|дожд|туман)/.test(q)) {
      const cal = world?.calendar || createInitialCalendarState(2026, 10, 8, world?.timeHour ?? 12);
      const w = world?.weather || 'clear';
      const atmo = calculateClimateAtmosphere(
        cal,
        w,
        world?.previousWeather,
        typeof world?.weatherTransition === 'number' ? world.weatherTransition : 1.0
      );
      const liveTemp = typeof world?.outsideTemp === 'number' && Number.isFinite(world.outsideTemp) ? world.outsideTemp : atmo.temperature;
      const liveHum = typeof world?.humidity === 'number' && Number.isFinite(world.humidity)
        ? (world.humidity <= 1 ? Math.round(world.humidity * 100) : Math.round(world.humidity))
        : atmo.humidity;
      const wMs = world?.wind ? Math.round(world.wind.speed * (world.wind.gust ?? 1) * 0.1 * 10) / 10 : 0;
      const roadInfo = describeRoadCondition({
        roadIceLevel: world?.roadIceLevel,
        roadSnowCover: world?.roadSnowCover,
        slushLevel: world?.slushLevel,
        surfaceWetness: world?.surfaceWetness,
        outsideTemp: liveTemp,
      });
      const roadHazard = roadInfo.code !== 'dry' ? ` Дорожная обстановка: ${roadInfo.label.toLowerCase()}.` : '';
      return `ЕДДС 112: Сейчас ${getRussianWeatherDescription(w, liveTemp <= 0, liveTemp)}, ${Math.round(liveTemp)}°C, ветер ${wMs} м/с, влажность ${liveHum}%.${roadHazard}`;
    }

    if (/(пожар|огон|горит|дым|возгор|чс|вызв|расч)/.test(q)) {
      if (nearestFire && world && player) {
        const distM = formatDistance(pxToMeters(nearestFire.distPx, world));
        if (isFireEngineDispatchedFor(world, nearestFire.x, nearestFire.y)) {
          return `МЧС 112: Расчёт уже выехал к очагу (${nearestFire.kind}, в ${distM} от вас). Освободите проезд.`;
        }
        if (dispatchFireEngine(world, { x: player.x, y: player.y }, nearestFire.x, nearestFire.y, player)) {
          return `МЧС 112: Вызов принят, пожарный автомобиль направлен к очагу (${nearestFire.kind}, ${distM} от вас).`;
        }
        return `МЧС 112: Фиксируем очаг (${nearestFire.kind}, ${distM}), но свободные экипажи сейчас заняты. Используйте огнетушитель или песок.`;
      }
      return `МЧС 112: По мониторингу карты активных возгораний сейчас не обнаружено.${distTxt}`;
    }

    return fireCount > 0 && nearestFire && world
      ? `МЧС 112: Зафиксировано возгораний на карте: ${fireCount} (ближайшее — ${nearestFire.kind}, ${formatDistance(pxToMeters(nearestFire.distPx, world))}). Для отправки расчёта напишите «Пожар».${distTxt}`
      : `МЧС 112: Обстановка спокойная, активных пожаров нет.${distTxt}`;
  }

  if (contact.actionType === 'hospital') {
    if (/(адрес|где|маршрут|доехат|найти|прием|покой)/.test(q)) {
      return `${contact.nameRu}: ${contact.description}.${distTxt} Кнопкой «Курс» в шапке можно проложить маршрут на карте.`;
    }
    const hp = Math.round(player?.needs?.health ?? 100);
    const temp = (player?.bodyState?.temperature ?? 36.6).toFixed(1);
    const bloodLoss = Math.round(player?.bodyState?.bloodLoss ?? 0);
    const pain = Math.round(player?.bodyState?.painLevel ?? 0);
    const allInjuries = player?.bodyState?.bodyParts ? Object.values(player.bodyState.bodyParts).flat() : [];
    const activeWounds = allInjuries.filter((inj) => !inj?.treated).length;
    return `Скорая 103: Здоровье ${hp}%, температура ${temp}°C, кровопотеря ${bloodLoss}%, боль ${pain}%, необработанных травм: ${activeWounds}.${activeWounds > 0 || bloodLoss > 10 ? ' Рекомендуем наложить бинт или обратиться в приёмный покой.' : ' Показатели стабильные.'}${distTxt}`;
  }

  if (contact.actionType === 'police') {
    if (/(адрес|где|участ|отдел|маршрут)/.test(q)) {
      return `${contact.nameRu} (102): Дежурная часть работает круглосуточно.${distTxt}`;
    }
    const vehCount = world ? world.vehicles.length : 0;
    const crashedCount = world
      ? world.vehicles.filter((v) => v.damage && (v.damage.frontCrumple > 4 || v.damage.leftDent > 4 || v.damage.rightDent > 4 || v.damage.isFullyBurnt)).length
      : 0;
    const roadInfo102 = describeRoadCondition({
      roadIceLevel: world?.roadIceLevel,
      roadSnowCover: world?.roadSnowCover,
      slushLevel: world?.slushLevel,
      surfaceWetness: world?.surfaceWetness,
      outsideTemp: world?.outsideTemp,
    });
    const roadCond = roadInfo102.code === 'ice'
      ? `${roadInfo102.label.toLowerCase()}, повышенная дистанция`
      : roadInfo102.label.toLowerCase();
    const curKmh = currentVehicle ? Math.round(Math.abs(currentVehicle.speed) * PX_S_TO_SPEED_KMH) : null;
    const speedNote = curKmh !== null ? ` Ваша текущая скорость: ${curKmh} км/ч.` : '';
    return `Дежурная часть 102: Транспорта в мире: ${vehCount}, повреждённых/ДТП: ${crashedCount}. Дорожная обстановка: ${roadCond}.${speedNote}${distTxt}`;
  }

  if (contact.actionType === 'pitstop') {
    if (/(адрес|где|график|режим|работа)/.test(q)) {
      return `${contact.nameRu}: Работаем круглосуточно (ремонт, шиномонтаж, замена масла и заправка).${distTxt}`;
    }
    let targetVeh: Vehicle | null = currentVehicle;
    let vehDistanceTxt = '';
    if (!targetVeh && world && player) {
      let bestD = Infinity;
      for (const v of world.vehicles) {
        const isOwned = v.ownerId === 'player' || (v as any).playerOwned || (v as any).isSpawnedByPlayer;
        if (!isOwned) continue;
        const d = Math.hypot(v.x - player.x, v.y - player.y);
        if (d < bestD) {
          bestD = d;
          targetVeh = v;
        }
      }
      if (targetVeh) {
        vehDistanceTxt = ` (${formatDistance(pxToMeters(bestD, world))} от вас)`;
      }
    }
    if (targetVeh) {
      const model = targetVeh.nameRu || CAR_CONFIGS[targetVeh.type]?.name || targetVeh.type;
      const es = targetVeh.engineState;
      const tankPct = targetVeh.fuelSystem?.tankLevel;
      const fuelStr = typeof tankPct === 'number' ? `, топливо ${Math.round(tankPct)}%` : '';
      const engStr = es
        ? `двигатель ${Math.round(es.engineHealth)}%, АКБ ${Math.round(es.batteryCharge)}%, масло ${Math.round(es.oilLevel ?? 100)}%${es.radiatorPunctured ? ', радиатор пробит' : ''}${es.isSeized ? ', двигатель заклинил' : ''}`
        : 'данные ЭБУ недоступны';
      return `${contact.nameRu}: Диагностика «${model}»${vehDistanceTxt} — ${engStr}${fuelStr}.${distTxt}`;
    }
    return `${contact.nameRu}: Сядьте в автомобиль или оставьте своё авто поблизости для удалённой диагностики.${distTxt}`;
  }

  if (contact.actionType === 'taxi') {
    const taxi = TaxiFleetSystem.getInstance();
    if (taxi.activeOrder) {
      const meter = Math.round(
        taxi.activeOrder.baseFare +
          (taxi.activeOrder.distanceDrivenMeters / 1000) * taxi.activeOrder.ratePerKm +
          taxi.activeOrder.paidWaitingFare
      );
      return `Степь-Такси: Активный заказ (${taxi.activeOrder.passengerName}), маршрут: ${taxi.activeOrder.pickup.name} -> ${taxi.activeOrder.dropoff.name}. По счётчику: ${meter} ₽.`;
    }
    if (taxi.pendingOffer) {
      return `Степь-Такси: Входящий заказ от ${taxi.pendingOffer.passengerName} (${taxi.pendingOffer.pickup.name} -> ${taxi.pendingOffer.dropoff.name}, ~${taxi.pendingOffer.estimatedFare} ₽). Откройте приложение «Такси» для принятия.`;
    }
    return taxi.profile.isShiftActive
      ? `Степь-Такси: Вы на линии. Рейтинг ${taxi.profile.rating.toFixed(2)}, выполнено поездок: ${taxi.profile.totalRidesCompleted}, выручка: ${taxi.profile.totalIncome} ₽.`
      : `Степь-Такси: Смена закрыта. Рейтинг ${taxi.profile.rating.toFixed(2)}, выполнено поездок: ${taxi.profile.totalRidesCompleted}. Откройте «Такси» в автомобиле для выхода на линию.`;
  }

  if (contact.actionType === 'agency') {
    const apts = getCityApartments();
    const owned = apts.filter((a) => a.isOwned);
    const available = apts.filter((a) => !a.isOwned);
    if (/(каталог|квартир|дом|цен|куп)/.test(q)) {
      if (available.length === 0) {
        return `ГлавНедвижимость: Все ${apts.length} объектов уже находятся в вашей собственности.`;
      }
      const listTxt = available
        .slice(0, 3)
        .map((a) => `${a.roomsCount}-к (${a.areaSqM} м², ${a.address}) — ${a.priceRub.toLocaleString('ru-RU')} ₽`)
        .join('; ');
      return `ГлавНедвижимость: Свободные объекты: ${listTxt}.${distTxt}`;
    }
    return `ГлавНедвижимость: В собственности объектов: ${owned.length} из ${apts.length}. Офис открыт для сделок.${distTxt}`;
  }

  if (contact.actionType === 'dealership') {
    const ownedCars = world
      ? world.vehicles.filter((v) => v.ownerId === 'player' || (v as any).playerOwned || (v as any).isSpawnedByPlayer).length
      : 0;
    const sorted = [...DEALERSHIP_CARS].sort((a, b) => a.priceRub - b.priceRub);
    if (/(наличи|модел|каталог|цен|авто|куп)/.test(q) && sorted.length > 0) {
      const entry = sorted[0];
      const top = sorted[sorted.length - 1];
      return `${contact.nameRu}: В салоне ${sorted.length} моделей: от ${entry.nameRu} (${entry.priceRub.toLocaleString('ru-RU')} ₽) до ${top.nameRu} (${top.priceRub.toLocaleString('ru-RU')} ₽).${distTxt}`;
    }
    return `${contact.nameRu}: Автомобилей в вашем владении: ${ownedCars}. Площадка работает ежедневно.${distTxt}`;
  }

  return `${contact.nameRu}: Сообщение получено.${distTxt}`;
}

// =========================================================================
// 1. PHONE DIALER & CONTACTS APP
// =========================================================================
interface PhoneDialerAppProps {
  contacts: PhoneContact[];
  callLog: PhoneCallEntry[];
  soundFeedbackOn: boolean;
  airplaneMode: boolean;
  onStartCall: (number: string, contact?: PhoneContact) => void;
  onOpenChat: (contact: PhoneContact) => void;
  onNavigateToContact?: (contact: PhoneContact) => void;
  onBack: () => void;
}

type DialerTab = 'keypad' | 'recents' | 'contacts';

const KEYPAD_KEYS: Array<{ digit: string; letters: string; freq: number }> = [
  { digit: '1', letters: '', freq: 697 },
  { digit: '2', letters: 'АБВГ', freq: 697 },
  { digit: '3', letters: 'ДЕЖЗ', freq: 697 },
  { digit: '4', letters: 'ИЙКЛ', freq: 770 },
  { digit: '5', letters: 'МНОП', freq: 770 },
  { digit: '6', letters: 'РСТУ', freq: 770 },
  { digit: '7', letters: 'ФХЦЧ', freq: 852 },
  { digit: '8', letters: 'ШЩЪЫ', freq: 852 },
  { digit: '9', letters: 'ЬЭЮЯ', freq: 852 },
  { digit: '*', letters: '', freq: 941 },
  { digit: '0', letters: '+', freq: 941 },
  { digit: '#', letters: '', freq: 941 }
];

export const PhoneDialerApp: React.FC<PhoneDialerAppProps> = ({
  contacts,
  callLog,
  soundFeedbackOn,
  airplaneMode,
  onStartCall,
  onOpenChat,
  onNavigateToContact,
  onBack
}) => {
  const [tab, setTab] = useState<DialerTab>('keypad');
  const [dialed, setDialed] = useState<string>('');

  const matchedContact = findContactByNumber(contacts, dialed);

  const pressDigit = (d: string, freq: number) => {
    if (soundFeedbackOn) sound.playPhoneKeypad(freq);
    setDialed((prev) => (prev.length < 16 ? prev + d : prev));
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button type="button" onClick={onBack} className="ph-back" aria-label="Назад">
            <ChevronLeft width={18} height={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="ph-app-ttl">Телефон</div>
            <div className="ph-app-sub">
              {airplaneMode ? 'Авиарежим · Только 112' : 'Голосовая связь и контакты'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {tab === 'keypad' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '12px 18px 14px' }}>
            {/* Number Display */}
            <div style={{ textAlign: 'center', minHeight: 68, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div
                className="ph-num-clean"
                style={{
                  fontSize: dialed.length > 10 ? 24 : 30,
                  fontWeight: 600,
                  color: '#fff',
                  letterSpacing: '0.04em',
                  minHeight: 36
                }}
              >
                {dialed || <span style={{ color: '#6b6860', fontSize: 16, fontWeight: 400 }}>Введите номер</span>}
              </div>
              <div style={{ fontSize: 12, color: '#e0ab45', minHeight: 18, marginTop: 2 }}>
                {matchedContact ? matchedContact.nameRu : dialed === '03' ? 'Скорая медицинская помощь' : ''}
              </div>
            </div>

            {/* Keypad Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, maxWidth: 264, width: '100%', margin: '0 auto' }}>
              {KEYPAD_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  onClick={() => pressDigit(k.digit, k.freq)}
                  className="ph-dial-key"
                >
                  <span style={{ fontSize: 23, fontWeight: 500, lineHeight: 1 }}>{k.digit}</span>
                  {k.letters && (
                    <span style={{ fontSize: 8.5, color: '#a29e93', letterSpacing: '0.06em', marginTop: 2 }}>
                      {k.letters}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Call & Backspace Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', maxWidth: 264, width: '100%', margin: '6px auto 0' }}>
              <div />
              <button
                type="button"
                onClick={() => {
                  const target = dialed || (callLog[0]?.number ?? '');
                  if (!target) return;
                  if (!dialed) {
                    setDialed(target);
                    return;
                  }
                  onStartCall(target, matchedContact);
                }}
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: '50%',
                  background: '#22c55e',
                  color: '#06210f',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 20px rgba(34, 197, 94, 0.3)'
                }}
                aria-label="Позвонить"
              >
                <Phone width={24} height={24} fill="#06210f" />
              </button>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                {dialed && (
                  <button
                    type="button"
                    onClick={() => {
                      if (soundFeedbackOn) sound.click();
                      setDialed((p) => p.slice(0, -1));
                    }}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#cfcbc1'
                    }}
                    aria-label="Удалить цифру"
                  >
                    <Delete width={20} height={20} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'recents' && (
          <div className="ph-scroll">
            {callLog.length === 0 ? (
              <div className="ph-panel" style={{ textAlign: 'center', padding: 24 }}>
                <div className="ph-mut" style={{ fontSize: 13 }}>Журнал вызовов пуст</div>
              </div>
            ) : (
              <div className="ph-list">
                {callLog.map((c) => {
                  const matched = contacts.find((ct) => ct.id === c.contactId) || findContactByNumber(contacts, c.number);
                  const DirIcon =
                    c.direction === 'missed'
                      ? PhoneMissed
                      : c.direction === 'outgoing'
                      ? PhoneOutgoing
                      : PhoneIncoming;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onStartCall(c.number, matched)}
                      className="ph-row clickable"
                      style={{ width: '100%' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <DirIcon
                          width={16}
                          height={16}
                          color={c.direction === 'missed' ? '#ef4444' : c.direction === 'outgoing' ? '#60a5fa' : '#9ac985'}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 600,
                              color: c.direction === 'missed' ? '#fca5a5' : '#fff',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {c.name}
                          </div>
                          <div className="ph-mut" style={{ fontSize: 11 }}>
                            {c.number} · {c.durationSec > 0 ? formatDuration(c.durationSec) : 'Не отвечен'}
                          </div>
                        </div>
                      </div>
                      <span className="ph-mut ph-num-clean" style={{ fontSize: 11.5, flex: 'none' }}>
                        {c.timestamp}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'contacts' && (
          <div className="ph-scroll">
            <div className="ph-list">
              {contacts.map((c) => (
                <div key={c.id} className="ph-row" style={{ padding: '10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                    <ContactAvatar contact={c} size={38} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.nameRu}
                      </div>
                      <div className="ph-mut ph-num-clean" style={{ fontSize: 11, marginTop: 1 }}>
                        {c.number}
                        {typeof c.distanceMeters === 'number' && c.distanceMeters > 0 ? ` · ${formatDistance(c.distanceMeters)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                    {c.coords && onNavigateToContact && (
                      <button
                        type="button"
                        onClick={() => onNavigateToContact(c)}
                        className="ph-icon-circle"
                        title="Маршрут в GPS"
                        aria-label={`Маршрут до ${c.nameRu}`}
                      >
                        <Navigation width={14} height={14} color="#e0ab45" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenChat(c)}
                      className="ph-icon-circle"
                      title="Написать SMS"
                      aria-label={`Написать ${c.nameRu}`}
                    >
                      <MessageSquare width={15} height={15} color="#60a5fa" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(c.number.split('/')[0].trim(), c)}
                      className="ph-icon-circle green"
                      title="Позвонить"
                      aria-label={`Позвонить ${c.nameRu}`}
                    >
                      <Phone width={15} height={15} color="#4ade80" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom In-App Tab Bar */}
      <div className="ph-bottom-tabs">
        <button type="button" onClick={() => setTab('recents')} className={'ph-btab' + (tab === 'recents' ? ' on' : '')}>
          <Clock width={17} height={17} />
          <span>Недавние</span>
        </button>
        <button type="button" onClick={() => setTab('contacts')} className={'ph-btab' + (tab === 'contacts' ? ' on' : '')}>
          <Users width={17} height={17} />
          <span>Контакты</span>
        </button>
        <button type="button" onClick={() => setTab('keypad')} className={'ph-btab' + (tab === 'keypad' ? ' on' : '')}>
          <Grid3x3 width={17} height={17} />
          <span>Клавиши</span>
        </button>
      </div>
    </div>
  );
};

// =========================================================================
// 2. ACTIVE CALL SCREEN OVERLAY
// =========================================================================
export const ActiveCallScreen: React.FC<{
  call: ActiveCallSession;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onEndCall: () => void;
}> = ({ call, onToggleMute, onToggleSpeaker, onEndCall }) => {
  const m = Math.floor(call.durationSec / 60);
  const s = call.durationSec % 60;
  const timerStr = `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 38,
        background: 'linear-gradient(180deg, #121722 0%, #090b10 100%)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '54px 24px 36px'
      }}
    >
      <div style={{ textAlign: 'center' }}>
        {call.contact && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <ContactAvatar contact={call.contact} size={64} />
          </div>
        )}
        <div style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>{call.name}</div>
        <div className="ph-mut ph-num-clean" style={{ fontSize: 13, marginTop: 4 }}>{call.number}</div>
        <div
          className="ph-num-clean"
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: call.status === 'connected' ? '#4ade80' : '#f0c264',
            marginTop: 10
          }}
        >
          {call.status === 'dialing'
            ? 'Вызов...'
            : call.status === 'ended'
            ? 'Вызов завершён'
            : timerStr}
        </div>
      </div>

      {/* Live Dispatcher Line */}
      {call.transcript && call.status !== 'dialing' && (
        <div
          style={{
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 14,
            padding: '12px 14px',
            fontSize: 12.5,
            lineHeight: 1.5,
            color: '#e9e6df',
            textAlign: 'center'
          }}
        >
          {call.transcript}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 28 }}>
          <button
            type="button"
            onClick={onToggleMute}
            className={'ph-call-opt' + (call.muted ? ' active' : '')}
          >
            {call.muted ? <MicOff width={20} height={20} /> : <Mic width={20} height={20} />}
            <span>Микрофон</span>
          </button>
          <button
            type="button"
            onClick={onToggleSpeaker}
            className={'ph-call-opt' + (call.speaker ? ' active' : '')}
          >
            <Volume2 width={20} height={20} />
            <span>Динамик</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onEndCall}
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: '#ef4444',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 24px rgba(239, 68, 68, 0.35)'
          }}
          aria-label="Завершить вызов"
        >
          <PhoneOff width={25} height={25} />
        </button>
      </div>
    </div>
  );
};

// =========================================================================
// 3. MESSAGES (SMS) APP
// =========================================================================
interface PhoneMessagesAppProps {
  contacts: PhoneContact[];
  messages: PhoneChatEntry[];
  selectedContact: PhoneContact | null;
  onSelectContact: (c: PhoneContact | null) => void;
  onSendMessage: (contact: PhoneContact, text: string) => void;
  onStartCall: (number: string, contact: PhoneContact) => void;
  onNavigateToContact?: (contact: PhoneContact) => void;
  onBack: () => void;
}

export const PhoneMessagesApp: React.FC<PhoneMessagesAppProps> = ({
  contacts,
  messages,
  selectedContact,
  onSelectContact,
  onSendMessage,
  onStartCall,
  onNavigateToContact,
  onBack
}) => {
  const [replyInput, setReplyInput] = useState('');

  const handleSend = () => {
    if (!replyInput.trim() || !selectedContact) return;
    onSendMessage(selectedContact, replyInput.trim());
    setReplyInput('');
  };

  const quickPresetsFor = (c: PhoneContact): string[] => {
    if (c.actionType === 'emergency') return ['Пожар — нужен расчёт', 'Запрос погоды', 'Сводка ЧС'];
    if (c.actionType === 'hospital') return ['Оценка состояния', 'Адрес больницы'];
    if (c.actionType === 'pitstop') return ['Диагностика авто', 'Где сервис'];
    if (c.actionType === 'police') return ['Обстановка на дорогах', 'Где участок'];
    if (c.actionType === 'agency') return ['Каталог квартир', 'Мои объекты'];
    if (c.actionType === 'dealership') return ['Авто в наличии', 'Где автосалон'];
    return ['Статус смены', 'Где заказы'];
  };

  const activeThreads = contacts
    .map((c) => {
      const thread = messages.filter((m) => m.contactId === c.id);
      return {
        contact: c,
        lastMsg: thread[thread.length - 1] || null,
        unreadCount: thread.filter((m) => !m.read && m.sender === 'contact').length
      };
    })
    .filter((item) => item.lastMsg !== null);

  const otherServices = contacts.filter(
    (c) => !activeThreads.some((t) => t.contact.id === c.id)
  );

  return (
    <div className="ph-view">
      <div className="ph-app-top">
        <div className="ph-app-top-l">
          <button type="button" onClick={onBack} className="ph-back" aria-label="Назад">
            <ChevronLeft width={18} height={18} />
          </button>
          {selectedContact ? (
            <div style={{ minWidth: 0 }}>
              <div className="ph-app-ttl">{selectedContact.nameRu}</div>
              <div className="ph-app-sub">
                {selectedContact.number}
                {typeof selectedContact.distanceMeters === 'number' && selectedContact.distanceMeters > 0
                  ? ` · ${formatDistance(selectedContact.distanceMeters)}`
                  : ''}
              </div>
            </div>
          ) : (
            <div style={{ minWidth: 0 }}>
              <div className="ph-app-ttl">Сообщения</div>
              <div className="ph-app-sub">Диалоги и службы города</div>
            </div>
          )}
        </div>
        {selectedContact && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
            {selectedContact.coords && onNavigateToContact && (
              <button
                type="button"
                onClick={() => onNavigateToContact(selectedContact)}
                className="ph-icon-circle"
                title="Маршрут в GPS"
                aria-label="Маршрут в GPS"
              >
                <Navigation width={14} height={14} color="#e0ab45" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartCall(selectedContact.number.split('/')[0].trim(), selectedContact)}
              className="ph-icon-circle green"
              title="Позвонить"
              aria-label="Позвонить"
            >
              <Phone width={15} height={15} color="#4ade80" />
            </button>
          </div>
        )}
      </div>

      {selectedContact ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {messages
              .filter((m) => m.contactId === selectedContact.id)
              .map((m) => {
                const isPlayer = m.sender === 'player';
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: isPlayer ? 'flex-end' : 'flex-start',
                      maxWidth: '84%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isPlayer ? 'flex-end' : 'flex-start'
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 12px',
                        borderRadius: isPlayer ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                        fontSize: 12.5,
                        lineHeight: 1.45,
                        background: isPlayer ? '#2563eb' : 'rgba(34, 35, 40, 0.96)',
                        color: '#fff',
                        border: isPlayer ? 'none' : '1px solid rgba(255,255,255,0.08)'
                      }}
                    >
                      {m.text}
                    </div>
                    <span className="ph-mut ph-num-clean" style={{ fontSize: 10, marginTop: 3, padding: '0 4px' }}>
                      {m.dateLabel ? `${m.dateLabel}, ` : ''}{m.timestamp}
                    </span>
                  </div>
                );
              })}
            {messages.filter((m) => m.contactId === selectedContact.id).length === 0 && (
              <div className="ph-mut" style={{ textAlign: 'center', fontSize: 12, marginTop: 28, padding: '0 16px' }}>
                {selectedContact.description}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 6, padding: '6px 12px', overflowX: 'auto', borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(16,16,18,0.9)' }}>
            {quickPresetsFor(selectedContact).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onSendMessage(selectedContact, preset)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  fontSize: 11,
                  color: '#cfcbc1',
                  whiteSpace: 'nowrap'
                }}
              >
                {preset}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, padding: '9px 12px', background: 'rgba(18,18,20,0.96)', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <input
              id="chat-reply-input"
              type="text"
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') return;
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
                if (e.key === 'Enter') handleSend();
              }}
              placeholder="Сообщение..."
              className="ph-inp"
              style={{ flex: 1, height: 36, borderRadius: 18 }}
            />
            <button
              id="chat-reply-send-btn"
              type="button"
              onClick={handleSend}
              disabled={!replyInput.trim()}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: replyInput.trim() ? '#2563eb' : 'rgba(255,255,255,0.08)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 'none'
              }}
              aria-label="Отправить"
            >
              <Send width={15} height={15} />
            </button>
          </div>
        </div>
      ) : (
        <div className="ph-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activeThreads.length > 0 && (
            <>
              <div className="ph-grp">Недавние диалоги</div>
              <div className="ph-list">
                {activeThreads.map(({ contact: c, lastMsg, unreadCount }) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContact(c)}
                    className="ph-row clickable"
                    style={{ width: '100%', padding: '10px 12px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: 1 }}>
                      <ContactAvatar contact={c} size={40} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                          <span style={{ fontSize: 13.5, fontWeight: unreadCount > 0 ? 700 : 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.nameRu}
                          </span>
                          <span className="ph-mut ph-num-clean" style={{ fontSize: 10.5, flex: 'none' }}>
                            {lastMsg?.timestamp || ''}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 3 }}>
                          <span style={{ fontSize: 11.5, color: unreadCount > 0 ? '#e9e6df' : '#a29e93', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {lastMsg ? `${lastMsg.sender === 'player' ? 'Вы: ' : ''}${lastMsg.text}` : ''}
                          </span>
                          {unreadCount > 0 && (
                            <span
                              style={{
                                minWidth: 18,
                                height: 18,
                                padding: '0 5px',
                                borderRadius: 9,
                                background: '#2563eb',
                                color: '#fff',
                                fontSize: 10.5,
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flex: 'none'
                              }}
                            >
                              {unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {otherServices.length > 0 && (
            <>
              <div className="ph-grp">{activeThreads.length > 0 ? 'Начать чат со службой' : 'Службы города'}</div>
              <div className="ph-list">
                {otherServices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContact(c)}
                    className="ph-row clickable"
                    style={{ width: '100%', padding: '10px 12px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: 1 }}>
                      <ContactAvatar contact={c} size={38} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.nameRu}
                          </span>
                          <span className="ph-mut ph-num-clean" style={{ fontSize: 10.5, flex: 'none' }}>
                            {c.number}
                          </span>
                        </div>
                        <div className="ph-mut ph-num-clean" style={{ fontSize: 11.5, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.role}
                          {typeof c.distanceMeters === 'number' && c.distanceMeters > 0 ? ` · ${formatDistance(c.distanceMeters)}` : ''}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 4. CONTROL CENTER (PULL-DOWN QUICK SETTINGS & NOTIFICATIONS)
// =========================================================================
export const PhoneControlCenter: React.FC<{
  settings: PhoneUiSettings;
  wifiNetworkName: string | null;
  flashlightOn: boolean;
  unreadSms: number;
  batteryLevel: number;
  hasTaxiOffer: boolean;
  activeGpsName?: string | null;
  lowFuelPct?: number | null;
  weatherAlert?: string | null;
  onUpdateSettings: (patch: Partial<PhoneUiSettings>) => void;
  onToggleFlashlight: () => void;
  onLockPhone: () => void;
  onOpenMessages: () => void;
  onOpenTaxi: () => void;
  onOpenGps: () => void;
  onClose: () => void;
}> = ({
  settings,
  wifiNetworkName,
  flashlightOn,
  unreadSms,
  batteryLevel,
  hasTaxiOffer,
  activeGpsName,
  lowFuelPct,
  weatherAlert,
  onUpdateSettings,
  onToggleFlashlight,
  onLockPhone,
  onOpenMessages,
  onOpenTaxi,
  onOpenGps,
  onClose
}) => {
  const hasAnyAlert =
    unreadSms > 0 ||
    hasTaxiOffer ||
    batteryLevel < 20 ||
    Boolean(activeGpsName) ||
    (typeof lowFuelPct === 'number' && lowFuelPct < 15) ||
    Boolean(weatherAlert);

  return (
    <div
      className="ph-cc-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ph-cc-sheet">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>Центр управления</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockPhone();
              }}
              className="ph-cc-mini"
              title="Заблокировать экран"
              aria-label="Заблокировать экран"
            >
              <Lock width={14} height={14} />
            </button>
            <button type="button" onClick={onClose} className="ph-cc-mini" style={{ width: 'auto', padding: '0 10px', fontSize: 11 }}>
              Скрыть
            </button>
          </div>
        </div>

        {/* 4 Quick Toggles */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => onUpdateSettings({ airplaneMode: !settings.airplaneMode })}
            className={'ph-cc-tile' + (settings.airplaneMode ? ' amber' : '')}
          >
            <Plane width={18} height={18} />
            <span>Авиа</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ wifiEnabled: !settings.wifiEnabled })}
            className={'ph-cc-tile' + (settings.wifiEnabled && !settings.airplaneMode && wifiNetworkName ? ' blue' : '')}
            title={wifiNetworkName || 'Нет доступных сетей поблизости'}
          >
            {settings.wifiEnabled && !settings.airplaneMode ? <Wifi width={18} height={18} /> : <WifiOff width={18} height={18} />}
            <span>{wifiNetworkName && settings.wifiEnabled && !settings.airplaneMode ? 'Wi-Fi' : settings.wifiEnabled ? 'Поиск' : 'Выкл'}</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ soundFeedbackOn: !settings.soundFeedbackOn })}
            className={'ph-cc-tile' + (settings.soundFeedbackOn ? ' blue' : '')}
          >
            {settings.soundFeedbackOn ? <Volume2 width={18} height={18} /> : <VolumeX width={18} height={18} />}
            <span>{settings.soundFeedbackOn ? 'Звук' : 'Тихо'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleFlashlight}
            className={'ph-cc-tile' + (flashlightOn ? ' amber' : '')}
          >
            <Flashlight width={18} height={18} />
            <span>Фонарик</span>
          </button>
        </div>

        {/* Brightness & Volume Sliders */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          <div className="ph-cc-slider-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#cfcbc1', marginBottom: 5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Sun width={12} height={12} /> Яркость
              </span>
              <span className="ph-num-clean">{settings.brightnessPct}%</span>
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
          <div className="ph-cc-slider-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#cfcbc1', marginBottom: 5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Volume2 width={12} height={12} /> Громкость
              </span>
              <span className="ph-num-clean">{settings.volumePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.volumePct}
              onChange={(e) => onUpdateSettings({ volumePct: Number(e.target.value) })}
              className="ph-range"
            />
          </div>
        </div>

        {/* Real World Notifications */}
        <div style={{ fontSize: 11, fontWeight: 600, color: '#a29e93', marginBottom: 6 }}>
          Уведомления
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {unreadSms > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMessages();
              }}
              className="ph-notif-card"
            >
              <MessageSquare width={15} height={15} color="#60a5fa" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>Новые сообщения</div>
                <div style={{ fontSize: 11, color: '#a29e93' }}>Непрочитанных: {unreadSms}</div>
              </div>
            </button>
          )}
          {hasTaxiOffer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTaxi();
              }}
              className="ph-notif-card"
            >
              <Car width={15} height={15} color="#e0ab45" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>Степь-Такси</div>
                <div style={{ fontSize: 11, color: '#a29e93' }}>Доступен новый заказ поблизости</div>
              </div>
            </button>
          )}
          {activeGpsName && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGps();
              }}
              className="ph-notif-card"
            >
              <Navigation width={15} height={15} color="#e0ab45" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>Навигатор активен</div>
                <div style={{ fontSize: 11, color: '#a29e93', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeGpsName}</div>
              </div>
            </button>
          )}
          {typeof lowFuelPct === 'number' && lowFuelPct < 15 && (
            <div className="ph-notif-card">
              <Wrench width={15} height={15} color="#f97316" />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fdba74' }}>Мало топлива в авто ({Math.round(lowFuelPct)}%)</div>
                <div style={{ fontSize: 11, color: '#a29e93' }}>Заправьтесь на АЗС поблизости</div>
              </div>
            </div>
          )}
          {weatherAlert && (
            <div className="ph-notif-card">
              <ShieldAlert width={15} height={15} color="#60a5fa" />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>Метеообстановка</div>
                <div style={{ fontSize: 11, color: '#a29e93' }}>{weatherAlert}</div>
              </div>
            </div>
          )}
          {batteryLevel < 20 && (
            <div className="ph-notif-card">
              <Bell width={15} height={15} color="#d9745a" />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#fca5a5' }}>Низкий заряд ({batteryLevel}%)</div>
                <div style={{ fontSize: 11, color: '#a29e93' }}>Подключите питание в автомобиле</div>
              </div>
            </div>
          )}
          {!hasAnyAlert && (
            <div style={{ fontSize: 12, color: '#8f8b81', textAlign: 'center', padding: '10px 0' }}>
              Новых уведомлений нет
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. LOCK SCREEN
// =========================================================================
export const PhoneLockScreen: React.FC<{
  timeStr: string;
  calendar: GameCalendarState;
  weatherTemp: string;
  weatherLabel: string;
  unreadSms: number;
  flashlightOn: boolean;
  specs: PhoneSpecs;
  onUnlock: () => void;
  onToggleFlashlight: () => void;
  onOpenCamera: () => void;
}> = ({
  timeStr,
  calendar,
  weatherTemp,
  weatherLabel,
  unreadSms,
  flashlightOn,
  onUnlock,
  onToggleFlashlight,
  onOpenCamera
}) => {
  return (
    <div className="ph-lockscreen">
      <div style={{ textAlign: 'center', marginTop: 28 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#cfcbc1', marginBottom: 6 }}>
          <Lock width={13} height={13} />
          <span>Экран заблокирован</span>
        </div>
        <div className="ph-lock-clock">{timeStr}</div>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: '#f0c264', marginTop: 4 }}>
          {formatGameDate(calendar, 'full')}
        </div>
        <div style={{ fontSize: 12, color: '#cfcbc1', marginTop: 4 }}>
          {weatherTemp} · {weatherLabel}
        </div>
      </div>

      {/* Lock Screen Notifications */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
        {unreadSms > 0 && (
          <button type="button" onClick={onUnlock} className="ph-notif-card">
            <MessageSquare width={16} height={16} color="#60a5fa" />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>Сообщения</div>
              <div style={{ fontSize: 11.5, color: '#cfcbc1' }}>Непрочитанных сообщений: {unreadSms}</div>
            </div>
          </button>
        )}
      </div>

      {/* Bottom Lock Shortcuts + Unlock CTA */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 8px' }}>
          <button
            type="button"
            onClick={onToggleFlashlight}
            className={'ph-lock-shortcut' + (flashlightOn ? ' on' : '')}
            title="Фонарик"
            aria-label="Фонарик"
          >
            <Flashlight width={20} height={20} />
          </button>
          <button
            type="button"
            onClick={onUnlock}
            style={{
              padding: '10px 20px',
              borderRadius: 22,
              background: 'rgba(255,255,255,0.14)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.2)',
              fontSize: 12.5,
              fontWeight: 600,
              color: '#fff'
            }}
          >
            Разблокировать
          </button>
          <button
            type="button"
            onClick={onOpenCamera}
            className="ph-lock-shortcut"
            title="Камера"
            aria-label="Камера"
          >
            <Camera width={20} height={20} />
          </button>
        </div>
      </div>
    </div>
  );
};
