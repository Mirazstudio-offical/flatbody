# Автообновление выделенного сервера Flatbody

Каталог `auto-update/` входит в архив релиза `latest` (`flatbody-server.zip`). Скрипт и
systemd-юниты автоматически обновляют уже развёрнутый сервер из GitHub-релиза `latest`.

## Требования

- Linux с systemd, запуск от root;
- установленный и работающий сервис выделенного сервера (по умолчанию
  `/opt/flatbody-server` и `flatbody-server.service`);
- `node`, `curl`, `python3`, `flock`, `sha256sum` в `PATH`.

## Установка

Если релиз распакован в `/opt/flatbody-server` и сервис называется `flatbody-server`:

```bash
sudo /opt/flatbody-server/auto-update/install.sh
```

Другой каталог или имя сервиса можно указать аргументами:

```bash
sudo ./auto-update/install.sh /path/to/server my-flatbody.service-name
```

Установщик кладёт:

- `/usr/local/sbin/flatbody-update` — скрипт обновления;
- `/etc/systemd/system/flatbody-update.service` и `flatbody-update.timer`;
- `/etc/default/flatbody-update` — путь к серверу, имя сервиса и URL `/health`.

Затем он включает таймер `flatbody-update.timer`.

## Как работает

1. Таймер запускает проверку через 1 минуту после загрузки и далее каждые 10 минут.
2. Скрипт скачивает `flatbody-server.zip` из `releases/download/latest` (без GitHub API и
   токена), проверяет пути и целостность архива, распаковывает его во временный каталог.
3. Считает fingerprint содержимого релиза. Если он совпадает с
   `/var/lib/flatbody-updater/deployed.fingerprint`, сервер не трогается.
4. Проверяет `node --check` и запускает новый релиз на свободном локальном порту с временным
   `DATA_DIR`; ждёт ответа `/health`.
5. Останавливает сервис, меняет местами `<app-dir>` и `<app-dir>.prev`, запускает сервис и
   до 30 секунд ждёт `/health`.
6. При неудаче возвращает предыдущий каталог, запускает его и записывает fingerprint
   неудачного релиза в `failed.fingerprint`, чтобы не повторять его каждые 10 минут до выхода
   нового релиза.

Данные сервера в `DATA_DIR` и настройки systemd при обновлении не меняются. Во время
обновления сервис перезапускается, поэтому игроки переподключаются.

## Управление

```bash
systemctl list-timers flatbody-update.timer      # расписание
systemctl start flatbody-update.service          # проверить обновление сейчас
/usr/local/sbin/flatbody-update --dry-run        # скачать и проверить без замены
journalctl -u flatbody-update.service -n 50 --no-pager
```

Переменные окружения для `/etc/default/flatbody-update` (все необязательные):
`FLATBODY_APP_DIR`, `FLATBODY_SERVICE`, `FLATBODY_HEALTH_URL`, `FLATBODY_RELEASE_URL`,
`FLATBODY_STATE_DIR`, `FLATBODY_SMOKE_TIMEOUT`, `FLATBODY_HEALTH_TIMEOUT`.
