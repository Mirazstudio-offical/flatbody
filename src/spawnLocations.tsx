/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React from 'react';
import { 
  Building2, 
  Car, 
  Compass, 
  Fuel, 
  HeartPulse, 
  Home, 
  Map, 
  MapPin, 
  Mountain, 
  Navigation, 
  Shield, 
  ShoppingBag, 
  Train, 
  TreePine, 
  Truck, 
  Wrench, 
  Flame 
} from 'lucide-react';
import { GameWorld } from './types';

export interface SpawnLocation {
  id: string;
  name: string;
  nameRu: string;
  x: number;
  y: number;
  description: string;
  icon: React.ReactNode;
  category?: 'city' | 'highway' | 'nature' | 'industrial' | 'mountain';
}

export const SPAWN_LOCATIONS: SpawnLocation[] = [
  {
    id: 'railway_station_loc',
    name: 'Railway Station Stepnaya',
    nameRu: 'Ж/Д Вокзал «Станция Степная»',
    x: 11144,
    y: 7987,
    description: 'Новый вокзальный комплекс: двухэтажный вокзал РЖД, платформы, поезда, переезд и путевая сеть',
    icon: <Train className="w-7 h-7 text-sky-400" />,
    category: 'city'
  },
  {
    id: 'central_park',
    name: 'Central Park Promenade',
    nameRu: 'Центральный Парк (Фонтан & Сквер)',
    x: 4400,
    y: 2400,
    description: 'Парковый фонтан, аллеи со скамейками, сквер и прогулочные зоны',
    icon: <TreePine className="w-7 h-7 text-emerald-400" />,
    category: 'city'
  },
  {
    id: 'real_estate_agency_loc',
    name: 'Real Estate Agency GlavNedvizhimost',
    nameRu: 'Агентство Недвижимости «ГлавНедвижимость»',
    x: 5030,
    y: 4610,
    description: 'Официальный риелторский центр и Росреестр: покупка квартир, выдача ключей и ЕГРН',
    icon: <Building2 className="w-7 h-7 text-yellow-400" />,
    category: 'city'
  },
  {
    id: 'car_dealership_loc',
    name: 'Car Dealership & Showroom',
    nameRu: 'Автосалон "Премиум Авто"',
    x: 252,
    y: 5600,
    description: 'Официальный автосалон: выставка авто, выбор цвета и КПП, покупка с ПТС и ключом',
    icon: <Car className="w-7 h-7 text-amber-400" />,
    category: 'city'
  },
  {
    id: 'downtown_plaza',
    name: 'Downtown Commercial Plaza',
    nameRu: 'Деловой Центр (Парковка & Небоскребы)',
    x: 4000,
    y: 2000,
    description: 'Оживленный перекрёсток проспектов, высотные офисы и парковочный комплекс',
    icon: <Building2 className="w-7 h-7 text-slate-300" />,
    category: 'city'
  },
  {
    id: 'residential_courtyard',
    name: 'Residential Courtyard',
    nameRu: 'Жилой Двор (Многоэтажки & Дворовая парковка)',
    x: 2750,
    y: 2400,
    description: 'Уютный закрытый двор, подъезды, скамейки, урны, баки и припаркованные авто',
    icon: <Home className="w-7 h-7 text-amber-400" />,
    category: 'city'
  },
  {
    id: 'garage_coop_loc',
    name: 'Lada Garage Cooperative',
    nameRu: 'ГСК «Лада»',
    x: 400,
    y: 1520,
    description: 'Массив частных кирпичных гаражей, ремонтные ямы и эстакады',
    icon: <Wrench className="w-7 h-7 text-slate-400" />,
    category: 'industrial'
  },
  {
    id: 'cottage_district_loc',
    name: 'Zelyony Rukav Cottage Settlement',
    nameRu: 'Коттеджный посёлок «Зелёный Рукав»',
    x: 5900,
    y: 4825,
    description: 'Тихий частный сектор, загородные дома, коттеджи и живописные улички',
    icon: <Home className="w-7 h-7 text-emerald-400" />,
    category: 'nature'
  },
  {
    id: 'auto_service_pitstop',
    name: 'PIT-STOP Auto Repair Service',
    nameRu: 'Автотехцентр "PIT-STOP" & Тюнинг',
    x: 3363,
    y: 2160,
    description: 'СТО, ремонт двигателя, замена жидкостей, шин и покупка автозапчастей',
    icon: <Wrench className="w-7 h-7 text-amber-500" />,
    category: 'city'
  },
  {
    id: 'gas_station_main_loc',
    name: 'Neft-Magistral Gas Station 24/7',
    nameRu: 'АЗС «Нефть-Магистраль 24/7»',
    x: 5340,
    y: 4950,
    description: 'Заправка всех видов топлива (АИ-92, 95, 98, ДТ, СУГ) и хот-доги',
    icon: <Fuel className="w-7 h-7 text-blue-400" />,
    category: 'city'
  },
  {
    id: 'hospital_city_1',
    name: 'City Emergency Hospital #1',
    nameRu: 'Городская Больница №1 / ОРИТ',
    x: 3520,
    y: 1040,
    description: 'Круглосуточный медицинский комплекс, травматология и скорая помощь',
    icon: <HeartPulse className="w-7 h-7 text-rose-500" />,
    category: 'city'
  },
  {
    id: 'gallery_mall_loc',
    name: 'Gallery Shopping Mall',
    nameRu: 'ТРЦ «Галерея»',
    x: 3615,
    y: 3100,
    description: 'Крупный Торгово-Развлекательный Центр: продукты, электроника, одежда и кафе',
    icon: <ShoppingBag className="w-7 h-7 text-purple-400" />,
    category: 'city'
  },
  {
    id: 'industrial_district',
    name: 'Freight Logistics Yard',
    nameRu: 'Промзона (Грузовая база & Склады)',
    x: 6400,
    y: 1030,
    description: 'Логистический хаб, стоянки спецтехники, грузовые терминалы и ангары',
    icon: <Truck className="w-7 h-7 text-stone-400" />,
    category: 'industrial'
  },
  {
    id: 'pine_forest',
    name: 'Pine Ridge Forest Reserve',
    nameRu: 'Лесной Заповедник & Поляна «Охота»',
    x: 1600,
    y: 1950,
    description: 'Живой сосново-берёзовый бор: белки, зайцы, косули, грибные поляны, муравейники и магазин снаряжения',
    icon: <TreePine className="w-7 h-7 text-emerald-500" />,
    category: 'nature'
  },
  {
    id: 'taiga_deep_forest',
    name: 'Northern Taiga Wilderness',
    nameRu: 'Северная Тайга & Берег Быстрицы',
    x: 9250,
    y: 1450,
    description: 'Вековая сибирская тайга у изгиба реки: бурелом, замшелые валуны, дикие звери, черничники и белые грибы',
    icon: <Map className="w-7 h-7 text-emerald-400" />,
    category: 'nature'
  },
  {
    id: 'steppe_highway',
    name: 'Steppe Highway M-12',
    nameRu: 'Степное Шоссе М-12 (Трасса 90 км/ч)',
    x: 9500,
    y: 4000,
    description: 'Прямая 2-полосная загородная трасса через степь со съездами к станции, деревне и лесным просекам',
    icon: <Navigation className="w-7 h-7 text-amber-500" />,
    category: 'highway'
  },
  {
    id: 'steppe_village',
    name: 'Polynovka Settlement',
    nameRu: 'Посёлок Полыновка',
    x: 11480,
    y: 2500,
    description: 'Большой посёлок: улицы с дворами, школа, клуб, магазин, администрация и фельдшерский пункт',
    icon: <Home className="w-7 h-7 text-emerald-500" />,
    category: 'nature'
  },
  {
    id: 'east_gate_terminal',
    name: 'Far East Gate Terminal (199 km)',
    nameRu: 'Восточные Ворота (Терминал 199-й км)',
    x: 194771,
    y: 12764,
    description: 'Дальний рубеж автомагистрали М-12: разворотная петля и пограничный пост',
    icon: <Shield className="w-7 h-7 text-indigo-400" />,
    category: 'highway'
  }
];

function iconAndCategoryForKey(iconKey?: string): { icon: React.ReactNode; category: SpawnLocation['category'] } {
  switch (iconKey) {
    case 'train':
      return { icon: <Train className="w-7 h-7 text-sky-400" />, category: 'city' };
    case 'agency':
      return { icon: <Building2 className="w-7 h-7 text-yellow-400" />, category: 'city' };
    case 'car':
      return { icon: <Navigation className="w-7 h-7 text-amber-400" />, category: 'highway' };
    case 'nature':
      return { icon: <TreePine className="w-7 h-7 text-emerald-400" />, category: 'nature' };
    case 'industrial':
      return { icon: <Truck className="w-7 h-7 text-stone-400" />, category: 'industrial' };
    case 'garage':
      return { icon: <Wrench className="w-7 h-7 text-amber-500" />, category: 'industrial' };
    case 'hospital':
      return { icon: <HeartPulse className="w-7 h-7 text-rose-500" />, category: 'city' };
    case 'fuel':
      return { icon: <Fuel className="w-7 h-7 text-blue-400" />, category: 'highway' };
    case 'police':
      return { icon: <Shield className="w-7 h-7 text-indigo-400" />, category: 'city' };
    case 'fire':
      return { icon: <Flame className="w-7 h-7 text-orange-400" />, category: 'city' };
    case 'mall':
      return { icon: <ShoppingBag className="w-7 h-7 text-purple-400" />, category: 'city' };
    case 'mountain':
      return { icon: <Mountain className="w-7 h-7 text-cyan-400" />, category: 'mountain' };
    default:
      return { icon: <MapPin className="w-7 h-7 text-sky-400" />, category: 'city' };
  }
}

export function resolveSpawnLocationsFromRaw(rawSpawns: any[] | null | undefined, fallbackToBuiltin = true): SpawnLocation[] {
  if (!Array.isArray(rawSpawns) || rawSpawns.length === 0) {
    return fallbackToBuiltin ? [...SPAWN_LOCATIONS] : [];
  }
  const byId = new globalThis.Map(SPAWN_LOCATIONS.map(s => [s.id, s]));
  const result: SpawnLocation[] = [];
  for (const sp of rawSpawns) {
    if (!sp || !sp.id) continue;
    const preset = byId.get(sp.id);
    const derived = iconAndCategoryForKey(sp.iconKey);
    result.push({
      id: sp.id,
      name: sp.nameEn || preset?.name || sp.nameRu || sp.id,
      nameRu: sp.nameRu || preset?.nameRu || sp.id,
      x: typeof sp.x === 'number' ? sp.x : (preset?.x ?? 4400),
      y: typeof sp.y === 'number' ? sp.y : (preset?.y ?? 2400),
      description: sp.description || preset?.description || 'Точка старта на карте',
      icon: preset?.icon || derived.icon,
      category: preset?.category || derived.category,
    });
  }
  return result.length > 0 ? result : (fallbackToBuiltin ? [...SPAWN_LOCATIONS] : []);
}

export function getAllSpawnLocations(world: GameWorld | null): SpawnLocation[] {
  // Coordinates of the map file win over the built-in presets
  const list = resolveSpawnLocationsFromRaw(world?.spawnPoints, false);
  return [...list, ...SPAWN_LOCATIONS.filter(preset => !list.some(s => s.id === preset.id))];
}
