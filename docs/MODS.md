# Моды flatbody

Мод — это ZIP-архив (расширение `.zip` или `.fbmod`). Устанавливается в главном меню: **Моды → Установить мод** или перетаскиванием файла в окно. Изменения вступают в силу при следующем запуске или загрузке сессии. Моды выполняются в native runtime вместе с ядром игры во всех режимах сессии.

Готовый пример: `docs/mods/example/` (упаковка: `python3 scripts/pack_example_mod.py`).

## Структура архива

```
mod.json                  обязательный манифест
icon.png                  значок (необязательно)
scripts/main.js           точка входа
scripts/*.js              остальные модули
data/items.json           новые и изменённые предметы
data/vehicles.json        новые и изменённые машины
map/<id>/manifest.json    новая карта
map/<id>/<часть>.json     части новой карты или замена частей встроенной
textures/  sounds/        картинки и звуки
```

Можно упаковать и саму папку мода: одна общая папка-обёртка допускается. Ограничения: архив до 32 МБ, после распаковки до 96 МБ, до 800 файлов.

## mod.json

```json
{
  "id": "author.mod_name",
  "name": "Название",
  "version": "1.0.0",
  "author": "Автор",
  "description": "Что делает мод",
  "main": "scripts/main.js"
}
```

`id`: 2–48 символов `a-z 0-9 . _ -`. Установка архива с тем же `id` обновляет мод.

## Данные

`data/items.json` и `data/vehicles.json` — объект «ключ → поля». Существующий ключ изменяется (поля верхнего уровня заменяются). Для нового ключа нужно поле `base` с ключом-образцом.

```json
{ "golden_apple": { "base": "apple", "nameRu": "Золотое яблоко", "effects": { "health": 50 } } }
```

## Карты

Формат тот же, что в `public/map/<id>/`. Для встроенной карты достаточно положить только заменяемые части, например `map/flatbody/props.json`. Если несколько модов заменяют один файл, побеждает тот, что ниже в списке.

## Скрипты

Код выполняется как CommonJS-модуль в основном JS-контексте страницы: `require('scripts/util.js')`, `module.exports`. Доступен объект `game`. Мод может использовать обычные браузерные API без iframe или worker. Прямые обращения к live-контексту игры синхронные; сетевые и асинхронные API браузера остаются асинхронными.

```js
const core = game.core;
core.player.x = 100;
core.world.vehicles.push(...);
window.localStorage.setItem('mod-data', 'value');
await fetch('https://example.com/api');
```

- `game.core` — live-контекст мира: `world`, `player`, `camera`, `input`, `calendar`, `weather`, `items`, `vehicles`, `activeWorld`
- `game.host` — методы и live-ссылки хоста сессии
- `game.window`, `game.document`, `game.globalThis` — браузерный контекст
- `game.fetch`, `game.XMLHttpRequest`, `game.WebSocket`, `game.localStorage`, `game.sessionStorage`, `game.indexedDB` — стандартные браузерные API

### События

| Событие | Аргументы |
| --- | --- |
| `game.on('start', fn)` | `state` |
| `game.on('tick', fn)` | `dt` в секундах, `state` |
| `game.on('key', fn)` | `code` (`KeyboardEvent.code`), `down` |
| `game.on('button', fn)` | `buttonId`, `panelId` |

`state`: `player`, `vehicle` (или `null`), `timeHour`, `weather`, `mode`, `mapId`. Последнее значение всегда в `game.state`.

### Доступ ко всему состоянию игры

Разделы: `world`, `player`, `camera`, `input`, `items`, `vehicles` (последние два — каталоги, изменения откатываются при выходе из сессии). Путь пишется через точку, элемент массива по `id` — `#id`.

```js
await game.get('player.needs');
await game.set('player.needs.health', 100);
await game.set('world.vehicles.#' + game.state.vehicle.id + '.color', '#ff0000');
await game.merge('vehicles.sedan', { maxSpeed: 900 });
await game.find('world.vehicles', { near: game.state.player, radius: 500, limit: 5 });
await game.push('world.groundItems', item);
await game.splice('world.pedestrians', 0, 5);
await game.remove('world.trees.0');
await game.keys('world');
```

`get(path, depth)` принимает глубину: на больших разделах запрашивайте только нужное. Изменения мира попадают в сохранения.

### Команды

```js
game.notify(text)
game.teleport(x, y)
game.setTime(hour)                 // 0..24
game.setWeather('rain')            // clear overcast rain drizzle storm fog snow blizzard
game.setTraffic(false)
game.spawnVehicle('sedan', { x, y, angle, color })   // возвращает id
game.giveItem('apple', 3)
game.beep(frequency, seconds)
game.playSound('sounds/horn.ogg', { volume: 0.5, loop: false })
game.draw('layer', [ ...ops ])     // null удаляет слой
game.ui.panel('id', { title, lines: [], buttons: [{ id, label }], corner: 'tl' })
game.ui.remove('id')
game.storage.set(key, value) / game.storage.get(key)
game.file('data/anything.json')    // текст файла из архива
```

Рисование: `rect {x,y,w,h,angle,stroke}`, `circle {x,y,r,stroke}`, `line {x,y,x2,y2}`, `text {x,y,text,size}`, `image {src,x,y,w,h,angle}`; общие поля `color`, `alpha`, `width`, `space` (`world` по умолчанию или `screen`).

## Ответственность и полномочия модов

Native-мод не изолируется от аккаунта или сети. Он выполняется вместе с ядром игры и может читать и изменять данные страницы, браузерное хранилище, сессии Supabase и выполнять сетевые запросы.

Устанавливайте только проверенный код или исходники, которым доверяете. Ответственность за утечку аккаунта, данных или повреждение локальной сессии целиком лежит на владельце установленного мода.
