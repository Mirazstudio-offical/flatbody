# Предметы

## Из инвентаря и из рук

When adding or modifying usable items in this codebase, you **must** implement their activation logic in both files/functions:
1. **From Inventory:** `useItemOnPlayer(player, itemIndex, world, ...)` in `src/items.ts`
2. **From Hands (Equipped):** `useHandItemOnPlayer(player, hand, world, ...)` in `src/items.ts` (triggered by pressing the **E** key while holding the item in the active hand)

> **CRITICAL:** If you only implement item usage in `useItemOnPlayer` and forget `useHandItemOnPlayer`, using the item from the player's hand (with **E**) will fallback to default consumption logic, which treats the item like generic food or drink, causing the item to disappear ("be eaten") without triggering its actual functional effect!

## Стопки предметов

- Стопку нельзя молча урезать: не пишите `item.count = 1` и не обнуляйте слот, не проверив `count`.
- Из слота в руку берётся одна штука: `takeOneToHand`. Приёмник на один предмет берёт из руки через `takeOneFromHand`, откат через `returnToHand`.
- Отделить часть стопки: `splitStack`. `removeItemFromPlayer(player, idx, n)` убирает ровно `n`.
- Объект из слота после `removeItemFromPlayer` не переиспользуйте: берите то, что функция вернула.
- Проверка: `npx tsx scripts/inventory_stack_test.ts` (CI запускает на каждом PR).

## Мешок с песком и пустой мешок

- **Sandbag (`sandbag`)**:
  - Drops 1 kg of silica sand when activated.
  - Generates sand mounds (`stain` with `type: 'sand'`) on the ground.
  - Instantly extinguishes nearby fire stains and vehicle engine/fuel fires.
  - Absorbs/dries out flammable or wet oil, fuel, and coolant spills on the ground in a ~75px radius.
  - Consuming a sandbag replaces it in the inventory/hand with an **Empty Sack** (`sack_empty`).
- **Empty Sack (`sack_empty`)**:
  - Standard non-usable storage/fabric item (`usable: false`). Light and durable burlap canvas.

## Принцип добавления производных предметов (Composite Derived Items Rule)

- **Не создавать новые отдельные предметы под каждый готовый, нарезанный, приготовленный или упакованный вариант продукта.**
- Производный предмет собирается декларативно (в `public/map/flatbody/shops.json` и резервном каталоге `src/components/ShopModal.tsx`) как композиция уже существующих базовых сущностей и их физических/кулинарных состояний:
  1. **Тара (контейнер):** универсальная упаковка (`pouch_sealed_snack_mini`, лоток, банка, пакет и т. д.) с визуальными атрибутами (`labelColor`, `labelAccentColor`, `containerTintColor`, `labelText`, `packagingSize`, `materialFinish`, `closureType`).
  2. **Базовое сырьё:** исходный предмет (например, `potato_whole` вместо отдельного «чипса»), описанный через физические атрибуты (`produceAttributes`: `cutForm`, `cutFormRu`, `part`, `isPeeled`, `isDried`, `juiciness`, `weightGrams`, `remainingFraction`, `dimensionCm`, `color`, `fleshColor`, `modelKey`).
  3. **Состояние обработки:** существующие поля готовки и термообработки (`cookMethod`, `cookProgress`, `brownLevel`, `charLevel`), а не «жареный/сушёный/готовый» в новом `itemId`.
  4. **Покрытие и пропитка:** существующие среды/«жидкости», включая сухие специи и соль (`isGranular: true`), через `soakedLiquidId`, `soakedLiquidNameRu`, `soakedColor`, `wetness`, `infusionProgress`, `sauteSeasonings`. Сухие сыпучие покрытия (`LIQUID_REGISTRY[id].isGranular`) не должны испаряться в термосистеме (`src/itemThermalSystem.ts`).
- **Если для описания нужного состояния не хватает передачи уже существующих полей** (например, в `ShopInnerItemSpec` / `createItemFromShopEntry`), расширяйте проброс существующих полей `InventoryItem`, а не добавляйте одноразовые предметы-дубли.
- **Эталонный пример (PR #198):** чипсы в магазинах (`gas_chips`, `sup_chips`) не используют отдельные `chips` / `chip_potato_single` / `chips_bag`. Вместо этого в `pouch_sealed_snack_mini` лежат 15–20 шт. `potato_whole` по 2 г (`cutForm: 'slice'`, `cutFormRu: 'Тонкий ломтик'`, `isPeeled: true`, `isDried: true`, `juiciness: 2`), обжаренные (`cookMethod: 'fried'`, `cookProgress: 1`, `brownLevel: 0.55`) и пропитанные/покрытые специями как жидкостью (`soakedLiquidId: 'spice_dry'`, `wetness: 18`, `infusionProgress: 0.7`, `sauteSeasonings`).
- **Результат:** производный предмет остаётся полноценным физическим объектом, с которым работают все системы игры (инвентарь, вскрытие тары, эффекты потребления, термосистема, визуализация), а не статичной заглушкой.
