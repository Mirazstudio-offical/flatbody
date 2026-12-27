import type { RoofLightbarId, VehicleLiveryId } from './types';

/**
 * Готовые комплектации, как конфиги в BeamNG: мотор, коробка, прошивка, шины и внешний вид одним выбором.
 * Не указанная деталь берётся из заводской сборки (getFactoryPowertrain).
 * Каждый id должен входить в набор деталей категории машины, иначе меню молча возьмёт другую деталь.
 * «Заводская» и «Максимум» есть у всех машин и добавляются в VehicleSelect, здесь их нет.
 */
export interface VehicleTrim {
  id: string;
  nameRu: string;
  noteRu: string;
  engineId?: string;
  transmissionId?: string;
  tuneId?: string;
  tireSetId?: string;
  turboKitId?: string;
  liveryId?: VehicleLiveryId;
  lightbarId?: RoofLightbarId;
}

export const VEHICLE_TRIMS: Record<string, VehicleTrim[]> = {
  sedan: [
    { id: 'base', nameRu: 'База', noteRu: 'Простой мотор, механика и дешёвая резина', engineId: 'eng_14_8v', transmissionId: 'trn_mt5_city', tireSetId: 'tir_summer_econ' },
    { id: 'taxi', nameRu: 'Такси', noteRu: 'Длинная коробка, ограничитель, шашки на крыше', engineId: 'eng_16_8v', transmissionId: 'trn_mt5_econ_long', tuneId: 'tune_taxi_limiter', tireSetId: 'tir_allseason', liveryId: 'taxi', lightbarId: 'taxi_sign' },
    { id: 'turbo', nameRu: 'Турбо', noteRu: 'Турбомотор с роботом DSG и спортивной резиной', engineId: 'eng_14_t', transmissionId: 'trn_dsg7', tuneId: 'tune_stage1', tireSetId: 'tir_summer_uhp' },
  ],
  hatch_samara: [
    { id: 'dacha', nameRu: 'Дачная', noteRu: 'Четыре ступени, 92-й бензин, диагоналки', transmissionId: 'trn_mt4_retro', tuneId: 'tune_eco_92', tireSetId: 'tir_retro_diagonal' },
    { id: 'diesel', nameRu: 'Дизель', noteRu: 'Медленный атмосферный дизель', engineId: 'eng_22_na_d', tireSetId: 'tir_allseason' },
    { id: 'garage', nameRu: 'Гаражный спорт', noteRu: 'Спортивный распредвал, малая турбина, короткий ряд', engineId: 'eng_16_boost_95', transmissionId: 'trn_mt5_short', turboKitId: 'trb_t25', tireSetId: 'tir_summer_city' },
  ],
  suv: [
    { id: 'diesel', nameRu: 'Дизель', noteRu: 'Тяговитый турбодизель и всесезонные шины', engineId: 'eng_28_td_lux', tireSetId: 'tir_allseason' },
    { id: 'expedition', nameRu: 'Экспедиция', noteRu: 'Дизель, механика, грязевая резина, жёлтая люстра', engineId: 'eng_24_td', transmissionId: 'trn_mt5_city', tireSetId: 'tir_mud', lightbarId: 'amber_bar' },
    { id: 'turbo', nameRu: 'Турбо', noteRu: 'Пятицилиндровый турбомотор для асфальта', engineId: 'eng_25_t5', tuneId: 'tune_stage1', tireSetId: 'tir_summer_uhp' },
  ],
  pickup: [
    { id: 'petrol', nameRu: 'Бензиновый', noteRu: 'Атмосферный бензиновый мотор и механика', engineId: 'eng_20_na', transmissionId: 'trn_mt5_city' },
    { id: 'service', nameRu: 'Дорожная служба', noteRu: 'Служебная окраска и жёлтая люстра', engineId: 'eng_28_td_lux', transmissionId: 'trn_at6', liveryId: 'road_service', lightbarId: 'amber_bar' },
    { id: 'v8', nameRu: 'V8 дизель', noteRu: 'Большой дизель, восьмиступенчатый автомат, грязевая резина', engineId: 'eng_44_v8_td', transmissionId: 'trn_at8', tireSetId: 'tir_mud' },
  ],
  sports: [
    { id: 'atmo', nameRu: 'Лёгкая', noteRu: 'Атмосферный 1.6 и механика, ехать оборотами', engineId: 'eng_16_boost_95', transmissionId: 'trn_mt6_sport', tireSetId: 'tir_summer_city' },
    { id: 'track', nameRu: 'Трек-день', noteRu: 'Короткий ряд, Stage 2, полуслики', engineId: 'eng_20_t', transmissionId: 'trn_mt6_sport_short', tuneId: 'tune_stage2', tireSetId: 'tir_summer_semi_slick' },
    { id: 'v10', nameRu: 'V10', noteRu: 'Атмосферный V10 с роботом PDK', engineId: 'eng_52_v10', transmissionId: 'trn_dsg8_sport', tuneId: 'tune_sport_flow', tireSetId: 'tir_summer_uhp' },
  ],
  muscle_classic: [
    { id: 'cruiser', nameRu: 'Круизер', noteRu: 'Старый трёхступенчатый автомат и спокойная резина', transmissionId: 'trn_at3_retro', tireSetId: 'tir_summer_city' },
    { id: 'drag', nameRu: 'Дрэг', noteRu: 'Компрессорный V8, десять ступеней, полуслики', engineId: 'eng_50_sc_v8', transmissionId: 'trn_at10', tuneId: 'tune_stage2', tireSetId: 'tir_summer_semi_slick' },
    { id: 'hellion', nameRu: 'Большой компрессор', noteRu: '6.2 литра и механика', engineId: 'eng_62_w12', transmissionId: 'trn_mt6_sport', tuneId: 'tune_sport_flow' },
  ],
};
