# Правила UI меню и модальных окон

Все новые и перерабатываемые игровые меню, экраны и полноэкранные модальные окна **ОБЯЗАНЫ** соблюдать следующие правила:

## 1. Единый стиль Главного Меню (`ShadowHost` + `attachStageFit`)
- **Только архитектура Главного Меню**: использовать `ShadowHost` (`src/components/ShadowHost.tsx`) + `attachStageFit` с визуальным языком главного меню и меню паузы (палитра обсидиан/уголь + янтарный акцент `#c9922b` / `#e0ab45`, шрифты `Barlow` / `Barlow Condensed`, `font-variant-numeric: tabular-nums` для всех чисел, весов, цен и объёмов).
- **Не использовать `ModalShell`** (`src/components/ModalShell.tsx`) для новых или переписываемых экранов — он не даёт сценического масштабирования на горизонтальных телефонах и приводит к обрезанию интерфейса.
- **Эталонные реализации**: `SelfInspectionModal.tsx` (`selfInspection.css`), `RealEstateAgencyModal.tsx` (`realEstate.css`), `InventoryModal.tsx` (`inventoryModal.css`).

## 2. Всё помещается в экран без обрезаний и наложений (Desktop + Landscape Phone)
- Интерфейс обязан полностью помещаться в видимую область **и на десктопе (`1440×900`), и на горизонтальных телефонах (`[data-mob]`, логическая высота `560px`, включая реальные экраны ~`850×330` CSS px под адресной строкой браузера и узкие ~`667×375`)**.
- Ни один блок, карточка, кнопка или текст не должны выходить за границы экрана, обрезаться или накрывать соседние элементы.
- Заголовки групп, вкладки и статусные чипы не должны ломаться переносом на лишние строки: задавать `white-space: nowrap`, `min-width: 0` на flex/grid-родителях и `overflow: hidden; text-overflow: ellipsis` для длинных подписей.
- Избегать «многоэтажных» баннеров, фильтров и шапок — собирать управление, фильтры и статистику в компактные однострочные полосы, оставляя максимум высоты рабочему контенту.

## 3. Скролл разрешён ТОЛЬКО для списков и сеток
- **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** вешать общий скролл на всё модальное окно, корневую сцену (`.gm`) или статические панели/формы/верстаки.
- Вертикальный скролл (`overflow-y: auto` на контейнере с `min-height: 0`) допустим **исключительно** внутри явных списков и сеток переменной длины (список слотов инвентаря, каталог недвижимости/предметов, список одежды, длинный список характеристик).

## 4. Технические требования `ShadowHost` и `menuCompact.css`
- **Порядок каскада CSS**: `ShadowHost` вставляет `menuCompact.css` **ПОСЛЕ** локального CSS модалки. В `.gm[data-mob]` уже заданы `.top { left: 28px; right: 28px; top: 12px; height: 46px }` (нижний край `58px`), `.hint { left: 28px; right: 28px; bottom: 8px }`, `.chip { height: 44px }`, `.btn { height: 50px }`, `.btn-sm { height: 42px }`.
  - В `.gm[data-mob]` выравнивать контент по `left: 28px; right: 28px` и начинать блоки ниже `top: 62px`, чтобы не было наезда на `.top`.
  - Если в компактном режиме нужны более компактные кнопки, перебивать `menuCompact.css` более высокой специфичностью (например `.gm[data-mob] .btn.btn-sm`).
- **DOM-запросы внутри Shadow DOM**: `document.querySelectorAll` и `document.elementFromPoint` не видят элементы внутри ShadowRoot — использовать `gmRef.current.querySelectorAll(...)` и `(gmRef.current.getRootNode() as ShadowRoot).elementFromPoint(x, y)`.
- **Плавающие `position: fixed` элементы** (например превью при drag-and-drop) рендерить **снаружи** `.gm` (соседним элементом внутри `#w`), иначе `transform: scale(...)` на `.gm` собьёт экранные координаты `clientX/clientY`.
- **Изоляция клавиатуры и `Escape`**: поля ввода (`<input>`, `<textarea>`) должны вызывать `e.stopPropagation(); e.nativeEvent.stopPropagation()` в `onKeyDown` (кроме `Escape`), чтобы набор текста не триггерил игровые клавиши на `window`; закрытие по `Escape` подключать через `useTopmostEscape`.
- **Чистота подачи**: строго без эмодзи (только `lucide-react` и чистый SVG/Canvas) и без восклицательных знаков в интерфейсных текстах.

## Без эмодзи

- **DO NOT USE EMOJIS IN UI OR CODE.** Use Lucide React icons or clean vector graphics/canvas drawings instead of emojis.
- In user interface components, buttons, tabs, overlays, and map markers, strictly use Lucide React icons (`lucide-react`) or clean canvas shapes. Never use raw emoji characters.
