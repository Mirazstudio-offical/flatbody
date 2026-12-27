# perf/KNOWLEDGE.md — Карта проекта и база знаний по производительности

> Актуальная оценка движка, замеры и план работ: `perf/ENGINE_ASSESSMENT_AND_PLAN.md`.
>
> Редакция 2026-12-17: сверена с `origin/main` (`9fea6e2`) чтением кода. Обновлены размеры, пути к карте и номера строк, исправлены устаревшие утверждения про `.git` и ошибки типов. Номера строк быстро расходятся с кодом, при расхождении искать по имени функции. Гипотезы раздела 4 по-прежнему гипотезы: профайлер на реальных устройствах не запускался.

## 1. Стек, версии и среда выполнения
- **Приложение**: `flatbody` — 2D/псевдо-3D open-world симулятор вождения и выживания с видом сверху.
- **Фреймворк**: React `19.0.1`, React DOM `19.0.1`, Vite `6.4.3`, TypeScript (`~5.8.2`), Tailwind CSS `4.1.14`, Express `4.21.2` (`server.ts` отдаёт `dist/` в production при `NODE_ENV=production node server.ts` на порту `3000`).
- **Рендеринг**:
  - Основная сцена: **HTML5 Canvas 2D** (`src/renderer.ts`, ~19 200 строк; вспомогательные модули: `src/terrainRenderer.ts`, `src/shadowSystem.ts`, `src/vehicleRenderer.ts`, `src/pedestrianRenderer.ts` и др.).
  - Постобработка и шейдерные эффекты: **WebGL2** (`src/gpu/postFx.ts`, `src/gpu/fireShader.ts`, `src/gpu/smokeParticleShader.ts`, `src/gpu/webglUtils.ts`).
  - Критичный нюанс среды (`src/gpu/webglUtils.ts`): функция `isSoftwareWebGL(gl)` проверяет `WEBGL_debug_renderer_info` на подстроки `swiftshader`, `llvmpipe`, `softpipe`, `software rasterizer`, `microsoft basic render`, `mesa offscreen`, `angle`+`warp` и при совпадении бросает исключение, переводя `GpuPostFx`, `GpuFireRenderer` и `GpuParticleShaderRenderer` в 2D fallback (`null`). Поэтому в headless-профилировании нужно фиксировать фактический WebGL-рендерер браузера (GPU vs Software fallback).
- **Карта мира (`public/map/flatbody/*.json`, 12 файлов; прежнего единого `public/map.json` больше нет)**: суммарно **20,4 MB**. Крупнейшие: `interiors.json` 11,06 MB, `trees.json` 5,09 MB, `props.json` 1,64 MB, `roads.json` 1,30 MB, `shops.json` 0,56 MB. Размер сборки `dist/` и главного JS-чанка в этой редакции не перемерялся (сборка в сессии недоступна, зависимости не установлены). Последний замер на `4361fd5`: главный чанк 6,73 MB (1,83 MB gzip); в первой версии этого файла было 7,03 MB.
  - Сущности в статике карты (2026-12-17): `buildings: 433`, `roads: 211`, `intersections: 99`, `trees: 38 914`, `props: 8 425`, `guardrails: 18`, `gasPumps: 5`, `vehicles: 71` (предустановленные), `sidewalks: 79`, `groundItems: 131`, `litter: 431`.
- **Инструментарий и окружение**:
  - Node.js + Puppeteer `^23.6.0` (Chromium 131 `/root/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome`).
  - О `.git` см. раздел «Восстановление `.git`» в `AGENTS.md`: в контейнере с автосохранением папка `.git` может пропадать при пересоздании, в обычном клоне она есть.

## 2. Базовые проверки и ограничения проекта
- **`npm run build` (`vite build`)**: собирается успешно за ~36.1s (2368 модулей), предупреждение Rollup о `ShopModal.tsx` (динамически и статически импортирован одновременно) и чанках >1600 kB.
- **`tsc --noEmit`**: в проекте есть известный остаток ошибок типов. Его размер хранится в `.github/tsc-baseline.txt` (на 2026-12-17 это 96), CI не допускает роста, подробности и порядок проверки в `AGENTS.md`, раздел «Типы TypeScript: число ошибок не должно расти». Прежний список файлов с ошибками удалён как устаревший. Для проверки правок: `bash scripts/tsc-new-errors.sh`, затем `npx tsc --noEmit | grep -c "error TS"` и `npm run build`.
  - Замечание: CI теперь запускает проверки и при пуше в `main` (коммит `9fea6e2`), раньше только на PR.
- **Правила из `AGENTS.md` и постановки**:
  - Запрещено ухудшать качество/лимиты ради FPS (нельзя молча урезать `renderScale`, `shadowResolutionScale`, `drawDistance`, лимиты сущностей/травы, отключать PostFX/тени/свет).
  - Не добавлять отладочную телеметрию/индикаторы в игровой UI.
  - Без эмодзи в UI и коде.
  - Не спавнить статические объекты мира скриптами; `public/editor.html` держать однофайловым.
  - Исключение, записанное в оценке движка: плашка FPS и пинга (`src/components/PerfBadge.tsx`, настройка `showPerfBadge`) добавлена по прямой просьбе владельца, выключена по умолчанию, расширять её нельзя.

## 3. Архитектура главного цикла (`src/App.tsx`, `gameLoop` начинается около строки 5279)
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
1. **`renderMaterialBuffer` (`src/renderer.ts:9635`) + WebGL2 `texSubImage2D` (`src/gpu/postFx.ts`)**: при активном `enableGpuPostFx` (включён по умолчанию на desktop/High) за кадр перерисовывает в отдельный `materialCanvas` террейн, следы шин (4 прохода), лужи, пятна жидкостей (`save/translate/rotate/scale/fill` на каждое), здания, машины, пешеходов, деревья, ЖД, а затем загружает до 4 canvas через `texSubImage2D` + Dual-Kawase bloom + тяжёлый `FS_COMPOSITE` шейдер (сплайны реки, до 32 волн, 16 огней, CAS).
2. **`renderDynamicFieldGrass` (`src/terrainRenderer.ts`, начало на строке ~1426)**: каждый кадр аллоцирует до ~30 экземпляров `new Path2D()` (в файле 44 вхождения `new Path2D`, точное число на кадр не подсчитывалось), массив `activeGrassVehicles`, обходит ячейки сетки и строит тысячи `quadraticCurveTo`/`ellipse` подпутей.
3. **`renderUnifiedWorldShadows` (`src/shadowSystem.ts:2806`) и `renderLightmap` (`src/renderer.ts:15761`)**: частые переключения `globalCompositeOperation` (`destination-out` / `source-over` на каждое здание + `flushEraseMasks`), создание замыканий на кадр, линейный поиск `world.intersections.find(...)` для светофоров в свете.
4. **`renderVehicles` (`src/renderer.ts:11410`)**: на каждую видимую машину каждый кадр вызывает `getVehicleBasePolygon`, при softbody-массиве перестраивает `densifyBasePolyForSoftbody`, `mapPolyToDeformVerts`, `basePoly.map(...)`, и создаёт замыкания-хэлперы `deform` / `drawDeformedRect` и др.
5. **`aiTraffic.ts` спавн/сканы без сеток** (2026-12-17 подтверждено чтением, функция `isSpawnPositionClear` на строке ~7994, `getCandidateSpawnPoints` на ~7931): `getCandidateSpawnPoints` обходит все 211 дорог, вызывая `isRoadSegmentBlocked` (который обходит все `world.vehicles`); `isSpawnPositionClear` линейно обходит все машины, **все 8 425 `world.props`** и **433 здания**. Сама функция не принимает пространственные сетки, в проекте они есть (`propGrid`, `bldGrid`). Вызывается из `respawnCarNearPlayer` (~8053) и из соседнего пути выбора точки (~8142); как часто это происходит за кадр и сколько стоит, не измерено.
6. **`physics.ts`** (на 2026-12-17: `calculateClimateAtmosphere` на строках ~7263 и ~9273, `getEffectiveWeatherWeights` на ~6459, ~6888, ~7169, ~7607, ~9275, `isShelteredSpot` на ~16769): повторные вызовы `calculateClimateAtmosphere` и `getEffectiveWeatherWeights` на каждый тик/машину, линейный обход `world.buildings` в `isShelteredSpot`, `.find()` при буксировке/прицепах, спам частиц/состояний.
7. **Холодный старт и память**: загрузка и `structuredClone` карты из `public/map/flatbody/*.json` (20,4 MB, из них интерьеры 11,06 MB подмешиваются к зданиям при загрузке, `src/loadMap.ts`) + индексация `38 914` деревьев и `8 425` пропсов + единый JS-бандл (около 6,7-7,0 MB на момент последнего замера).

## 5. Журнал известных особенностей и истории
- Встроенный профайлер (`src/components/PerformanceProfiler.tsx`) открывается клавишей `` ` `` (`Backquote`) и читает `performanceStatsRef` из `src/App.tsx`.
- В `PROJECT_STATE.md` / коде видны уже сделанные ранее оптимизации:
  - SpatialGrid (`src/spatialGrid.ts`) с `queryRect`/`queryRadius` в scratch-массивы.
  - OBB-куллинг + `capNearest` (quickselect на `Float64Array`/`Int32Array` в `src/performanceConfig.ts`).
  - Сон далёких припаркованных машин и пропуск 29/30 кадров для стоящих машин с живыми соседями (в `gameLoop`, `App.tsx`; прежние ссылки на строки 5129 и 5142 устарели).
  - Мягкотелая деформация: шаг интегрирования больше не ограничен демпфированием (около 6x дешевле удар), прогрев удара за экраном загрузки (коммиты `238eac5`, `0a8ff8d`).
  - Сеть: `world_state_sync` для припаркованных машин передаёт дельту с лёгким повреждением и пропускается, если никого нет в сети (`e33f1cf`).
  - Отбойники: отсечение по видимой части отрезка (`src/guardrailRenderer.ts`, PR #60).
  - Кэширование карты в IndexedDB (`src/loadMap.ts`).
  - Кэш спрайтов теней деревьев (`treeShadowSpriteCache` в `src/shadowSystem.ts`).
- `navigator.webdriver` или headless Chrome может запускаться с `--use-gl=angle` / SwiftShader — необходимо проверить поведение `isSoftwareWebGL` на целевой тестовой конфигурации в начале Фазы B.

## 6. Открытые вопросы (для проверки в Фазе B и C)
1. Какой именно WebGL-рендерер активен в headless Chromium (проверить `gl.getParameter(UNMASKED_RENDERER_WEBGL)` и включает ли `App` по факту `GpuPostFx` или падает в 2D fallback)?
2. Какие реальные доли времени в `totalFrameTime` занимают `renderTime` (внутри: террейн vs трава vs тени vs машины vs свет vs `renderMaterialBuffer` vs `GpuPostFx.render`), `physicsTime`, `aiTrafficTime`, `pedestriansTime`, `minimapTime`, `viewportTime`, `spatialGridTime`?
3. Есть ли GC-пики / утечки / фризы (p99 vs avg) при движении по городу на высокой скорости и генерации чанков (`terrainChunk`, `materialChunk`)?
