# perf/KNOWLEDGE.md — Карта проекта и база знаний по производительности

> Актуальная оценка движка, замеры и план работ: `perf/ENGINE_ASSESSMENT_AND_PLAN.md`. Часть сведений ниже устарела (карта, размеры файлов), см. раздел 10 там.

## 1. Стек, версии и среда выполнения
- **Приложение**: `flatbody` — 2D/псевдо-3D open-world симулятор вождения и выживания с видом сверху.
- **Фреймворк**: React `19.0.1`, React DOM `19.0.1`, Vite `6.4.3`, TypeScript (`~5.8.2`), Tailwind CSS `4.1.14`, Express `4.21.2` (`server.ts` отдаёт `dist/` в production при `NODE_ENV=production node server.ts` на порту `3000`).
- **Рендеринг**:
  - Основная сцена: **HTML5 Canvas 2D** (`src/renderer.ts`, ~16 400+ строк; вспомогательные модули: `src/terrainRenderer.ts`, `src/shadowSystem.ts`, `src/vehicleRenderer.ts`, `src/pedestrianRenderer.ts` и др.).
  - Постобработка и шейдерные эффекты: **WebGL2** (`src/gpu/postFx.ts`, `src/gpu/fireShader.ts`, `src/gpu/smokeParticleShader.ts`, `src/gpu/webglUtils.ts`).
  - Критичный нюанс среды (`src/gpu/webglUtils.ts`): функция `isSoftwareWebGL(gl)` проверяет `WEBGL_debug_renderer_info` на подстроки `swiftshader`, `llvmpipe`, `softpipe`, `software rasterizer`, `microsoft basic render`, `mesa offscreen`, `angle`+`warp` и при совпадении бросает исключение, переводя `GpuPostFx`, `GpuFireRenderer` и `GpuParticleShaderRenderer` в 2D fallback (`null`). Поэтому в headless-профилировании нужно фиксировать фактический WebGL-рендерер браузера (GPU vs Software fallback).
- **Карта мира (`public/map.json`)**: размер **18 MB** (в `dist/` общий размер билда **35 MB**, главный JS-чанк `dist/assets/index-*.js` ~**7.03 MB** / `1.83 MB` gzip).
  - Сущности в статике карты: `buildings: 433`, `roads: 211`, `intersections: 99`, `trees: 38 980`, `props: 8 877`, `vehicles: 71` (предустановленные), `sidewalks: 79`, `groundItems: 131`.
- **Инструментарий и окружение**:
  - Node.js + Puppeteer `^23.6.0` (Chromium 131 `/root/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome`).
  - `.git` отсутствует в `/app/applet` (перед Фазой D понадобится `git init` с соблюдением `.gitignore`, где уже исключены `node_modules/`, `dist/`, `build/`).

## 2. Базовые проверки и ограничения проекта
- **`npm run build` (`vite build`)**: собирается успешно за ~36.1s (2368 модулей), предупреждение Rollup о `ShopModal.tsx` (динамически и статически импортирован одновременно) и чанках >1600 kB.
- **`npm run lint` (`tsc --noEmit`)**: имеет **предсуществующие** ошибки типизации в нетронутых файлах:
  - `src/interactionCrafting.ts` (2669–2705)
  - `src/interactionSystem.ts` (326–327, 1578–1579)
  - `src/liquidSystem.ts` (3707–4638)
  - `src/passengerCarModels.ts` (1288, 1572) и `src/renderer.ts:11557`
  - `src/storageOrganization.ts` (519, 593, 671, 677–678)
  - `src/vehicleMasterRegistry.ts` (6881, 7018)
  - При верификации правок в Фазе D сравниваем вывод `tsc --noEmit` с этим baseline (0 новых ошибок TS) + обязательный `npm run build`.
- **Правила из `AGENTS.md` и постановки**:
  - Запрещено ухудшать качество/лимиты ради FPS (нельзя молча урезать `renderScale`, `shadowResolutionScale`, `drawDistance`, лимиты сущностей/травы, отключать PostFX/тени/свет).
  - Не добавлять отладочную телеметрию/индикаторы в игровой UI.
  - Без эмодзи в UI и коде.
  - Не спавнить статические объекты мира скриптами; `public/editor.html` держать однофайловым.

## 3. Архитектура главного цикла (`src/App.tsx`, `gameLoop` ~4474–6183)
Каждый кадр `requestAnimationFrame`:
0. **Синхронизация/Сеть** (`onlineManager.update(dt, world)`), пауза при `isMainMenuOpenRef || isPauseMenuOpenRef || isLoadingRef`, гибернация при скрытой вкладке, frame cap (`fpsLimitRef`).
1. **Пространственные сетки** (`src/spatialGrid.ts`):
   - `vehGrid.clear(); world.vehicles.forEach(...)`
   - `pedGrid.clear(); world.pedestrians.forEach(...)`
   - `bldGrid`, `spatialGridTreesRef`, `spatialGridPropsRef`, `spatialGridSidewalksRef` — статические сетки.
2. **Светофоры, поезда, сигнализация ЖД и ИИ-трафик** (`aiTrafficTime`):
   - `updateTrafficLights`, `TrainSystem.update`, `RailwaySignalingSystem.update`
   - `updateAITraffic(world, dt, vehGrid, pedGrid, playerPos, player, propGrid)`
3. **Пешеходы, животные, баллистика** (`pedestriansTime`):
   - `updatePedestrians` (`src/pedestrianSystem.ts`)
   - `AnimalSystem.updateAnimals`
   - `updateWorldBallistics`
4. **Физика игрока, транспорта и мира** (`physicsTime`):
   - `updatePlayerPedestrianPhysics` / проверка интерьеров зданий
   - Цикл по `world.vehicles` (усыпление далёких/неподвижных машин кроме каждого 30-го кадра): `updateVehiclePhysics` (`src/physics.ts`)
   - `updatePlayerNeedsAndVitals`, `updateGasPumps`, `updateConsumption`
   - Throttled React HUD state updates (~10 Hz)
   - `updateSkidMarksAndParticles`, `updateBreakablePropsAndLivingWorld`, `updateTowingRopesPhysics`, `updateTrailerTowingPhysics`
   - Лерп камеры и сглаживание времени суток/погоды
5. **Отбор видимых объектов (OBB + `capNearest`)** (`viewportTime`):
   - `bldGrid.queryRect` + OBB
   - `vehGrid`, `pedGrid`, `treesGrid`, `propsGrid`, `sidewalksGrid` + `capNearest`
6. **Рендер сцены** (`renderTime`):
   - Пропускается при открытом полноэкранном непрозрачном модальном окне.
   - `rendererRef.current.render(...)`: тайловый террейн/чанки -> трава (`renderDynamicFieldGrass`) -> следы/лужи/пятна -> единые тени (`renderUnifiedWorldShadows`) -> здания/транспорт/пешеходы/деревья/пропсы -> карта света (`renderLightmap`) -> (при включённом `GpuPostFx`) рендер `materialMap` (`renderMaterialBuffer`) и композитный WebGL2-проход `fx.render(...)`.
7. **Миникарта** (`minimapTime` из `Minimap.tsx`) и запись метрик в `performanceStatsRef.current`.

## 4. Подозрительные места (гипотезы для проверки профайлером в Фазе B/C)
> Важно: на текущем этапе это **гипотезы** (нужны данные профайлера).
1. **`renderMaterialBuffer` (`src/renderer.ts:9312`) + WebGL2 `texSubImage2D` (`src/gpu/postFx.ts`)**: при активном `enableGpuPostFx` (включён по умолчанию на desktop/High) за кадр перерисовывает в отдельный `materialCanvas` террейн, следы шин (4 прохода), лужи, пятна жидкостей (`save/translate/rotate/scale/fill` на каждое), здания, машины, пешеходов, деревья, ЖД, а затем загружает до 4 canvas через `texSubImage2D` + Dual-Kawase bloom + тяжёлый `FS_COMPOSITE` шейдер (сплайны реки, до 32 волн, 16 огней, CAS).
2. **`renderDynamicFieldGrass` (`src/terrainRenderer.ts:1424-2320`)**: каждый кадр аллоцирует ~30 экземпляров `new Path2D()`, массив `activeGrassVehicles`, обходит ячейки сетки и строит тысячи `quadraticCurveTo`/`ellipse` подпутей.
3. **`renderUnifiedWorldShadows` (`src/shadowSystem.ts:2944`) и `renderLightmap` (`src/renderer.ts:14945`)**: частые переключения `globalCompositeOperation` (`destination-out` / `source-over` на каждое здание + `flushEraseMasks`), создание замыканий на кадр, линейный поиск `world.intersections.find(...)` для светофоров в свете.
4. **`renderVehicles` (`src/renderer.ts:10642`)**: на каждую видимую машину каждый кадр вызывает `getVehicleBasePolygon`, при softbody-массиве перестраивает `densifyBasePolyForSoftbody`, `mapPolyToDeformVerts`, `basePoly.map(...)`, и создаёт замыкания-хэлперы `deform` / `drawDeformedRect` и др.
5. **`aiTraffic.ts` спавн/сканы без сеток (`6750`, `6812`, `3581`)**: `getCandidateSpawnPoints` обходит все 211 дорог, вызывая `isRoadSegmentBlocked` (который обходит все `world.vehicles`); `isSpawnPositionClear` линейно обходит **все 8 877 `world.props`** и **433 здания** без использования `propGrid`/`bldGrid`!
6. **`physics.ts` (`14271`, `8808`)**: повторные вызовы `calculateClimateAtmosphere` и `getEffectiveWeatherWeights` на каждый тик/машину, линейный обход `world.buildings` в `isShelteredSpot`, `.find()` при буксировке/прицепах, спам частиц/состояний.
7. **Холодный старт и память**: загрузка и `structuredClone` `public/map.json` (18 MB) + индексация `38 980` деревьев и `8 877` пропсов + единый JS-бандл `7.03 MB`.

## 5. Журнал известных особенностей и истории
- Встроенный профайлер (`src/components/PerformanceProfiler.tsx`) открывается клавишей `` ` `` (`Backquote`) и читает `performanceStatsRef` из `src/App.tsx`.
- В `PROJECT_STATE.md` / коде видны уже сделанные ранее оптимизации:
  - SpatialGrid (`src/spatialGrid.ts`) с `queryRect`/`queryRadius` в scratch-массивы.
  - OBB-куллинг + `capNearest` (quickselect на `Float64Array`/`Int32Array` в `src/performanceConfig.ts`).
  - Сон далёких припаркованных машин в `App.tsx:5129` и пропуск 29/30 кадров для стоящих машин с живыми соседями (`App.tsx:5142`).
  - Кэширование карты в IndexedDB (`src/loadMap.ts`).
  - Кэш спрайтов теней деревьев (`treeShadowSpriteCache` в `src/shadowSystem.ts`).
- `navigator.webdriver` или headless Chrome может запускаться с `--use-gl=angle` / SwiftShader — необходимо проверить поведение `isSoftwareWebGL` на целевой тестовой конфигурации в начале Фазы B.

## 6. Открытые вопросы (для проверки в Фазе B и C)
1. Какой именно WebGL-рендерер активен в headless Chromium (проверить `gl.getParameter(UNMASKED_RENDERER_WEBGL)` и включает ли `App` по факту `GpuPostFx` или падает в 2D fallback)?
2. Какие реальные доли времени в `totalFrameTime` занимают `renderTime` (внутри: террейн vs трава vs тени vs машины vs свет vs `renderMaterialBuffer` vs `GpuPostFx.render`), `physicsTime`, `aiTrafficTime`, `pedestriansTime`, `minimapTime`, `viewportTime`, `spatialGridTime`?
3. Есть ли GC-пики / утечки / фризы (p99 vs avg) при движении по городу на высокой скорости и генерации чанков (`terrainChunk`, `materialChunk`)?
