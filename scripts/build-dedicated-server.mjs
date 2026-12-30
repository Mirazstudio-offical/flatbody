/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-server');
const shimsDir = path.join(rootDir, 'dedicated-server', 'shims');

const shimMap = new Map([
  [path.join(rootDir, 'src', 'audio.ts'), path.join(shimsDir, 'audio.ts')],
  [path.join(rootDir, 'src', 'onlineSystem.ts'), path.join(shimsDir, 'onlineSystem.ts')],
  [path.join(rootDir, 'src', 'opticalBeamTextures.ts'), path.join(shimsDir, 'opticalBeamTextures.ts')],
  [path.join(rootDir, 'src', 'geminiTrafficDecisions.ts'), path.join(shimsDir, 'geminiTrafficDecisions.ts')],
]);

const headlessShimsPlugin = {
  name: 'headless-server-shims',
  setup(build) {
    build.onResolve({ filter: /^\.\.?\/(audio|onlineSystem|opticalBeamTextures|geminiTrafficDecisions)$/ }, (args) => {
      const candidate = path.resolve(args.resolveDir, `${args.path}.ts`);
      const replacement = shimMap.get(candidate);
      if (replacement) {
        return { path: replacement };
      }
      return undefined;
    });
  },
};

async function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const startedAt = Date.now();
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'dedicated-server', 'index.ts')],
    outfile: path.join(outDir, 'server.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    minify: true,
    sourcemap: false,
    legalComments: 'none',
    plugins: [headlessShimsPlugin],
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
    define: {
      'import.meta.env': '{}',
    },
  });

  const srcMapDir = path.join(rootDir, 'public', 'map');
  if (fs.existsSync(srcMapDir)) {
    fs.cpSync(srcMapDir, path.join(outDir, 'map'), { recursive: true });
  }
  const srcMap = path.join(rootDir, 'public', 'map.json');
  if (fs.existsSync(srcMap)) {
    fs.copyFileSync(srcMap, path.join(outDir, 'map.json'));
  }

  const autoUpdateSrc = path.join(rootDir, 'dedicated-server', 'auto-update');
  const autoUpdateOut = path.join(outDir, 'auto-update');
  if (fs.existsSync(autoUpdateSrc)) {
    fs.cpSync(autoUpdateSrc, autoUpdateOut, { recursive: true });
    for (const script of ['install.sh', 'flatbody-update.sh']) {
      const scriptPath = path.join(autoUpdateOut, script);
      if (fs.existsSync(scriptPath)) fs.chmodSync(scriptPath, 0o755);
    }
  }

  fs.writeFileSync(
    path.join(outDir, 'package.json'),
    JSON.stringify(
      {
        name: 'flatbody-dedicated-server',
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts: {
          start: 'node server.mjs',
        },
        engines: {
          node: '>=18.0.0',
        },
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  fs.writeFileSync(
    path.join(outDir, 'README.md'),
    [
      '# Flatbody Dedicated Server (Plain JS)',
      '',
      'Автоматически собран из `src/aiTraffic.ts`, `src/pedestrianSystem.ts`, `src/physics.ts`, `src/trainSystem.ts` и `src/loadMap.ts`.',
      'Внешние npm-зависимости не требуются — всё собрано в один файл `server.mjs`.',
      '',
      '## Запуск',
      '```bash',
      'node server.mjs',
      '```',
      '',
      '## Параметры (CLI или переменные окружения)',
      '- `PORT=3001` (`--port=3001`)',
      '- `HOST=0.0.0.0` (`--host=0.0.0.0`)',
      '- `ROOM_CODE=dedicated` (`--room=dedicated`)',
      '- `SERVER_NAME="Мой сервер"` (`--name=...`)',
      '- `GAME_MODE=freeroam` (`career` | `freeroam`, `--mode=freeroam`)',
      '- `MAX_PLAYERS=16` (`--maxPlayers=16`)',
      '- `TRAFFIC_ENABLED=true` (`--traffic=on|off`)',
      '- `VEHICLE_COUNT=15` (`--vehicles=15`)',
      '- `PEDESTRIAN_COUNT=10` (`--peds=10`)',
      '- `PASSWORD_REQUIRED=false` (`--password=true`)',
      '- `TICK_HZ=20` / `SYNC_HZ=8`',
      '- `DATA_DIR=./server-data`',
      '',
      'Подключение из игры: во вкладке «Онлайн → По коду» или главном меню введите `ws://IP:3001` (или `wss://домен`).',
      '',
      '## Автообновление (Linux, systemd)',
      'В архиве есть каталог `auto-update/` со скриптом и unit-файлами для автоматического обновления из релиза `latest`.',
      'Если сервер уже развёрнут в `/opt/flatbody-server` с сервисом `flatbody-server.service`:',
      '```bash',
      'sudo /opt/flatbody-server/auto-update/install.sh',
      '```',
      'Подробнее — `auto-update/README.md`.',
      '',
    ].join('\n'),
    'utf8'
  );

  const sizeKb = Math.round(fs.statSync(path.join(outDir, 'server.mjs')).size / 1024);
  console.log(`[build-dedicated-server] Built dist-server/server.mjs (${sizeKb} KB) in ${Date.now() - startedAt}ms`);
}

main().catch((err) => {
  console.error('[build-dedicated-server] Failed:', err);
  process.exit(1);
});
