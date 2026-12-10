/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowDown, ArrowUp, Download, Puzzle, TriangleAlert, Trash2, Upload } from 'lucide-react';
import { describeContents, parseModArchive } from '../mods/modPackage';
import { installMod, listMods, moveMod, onModsChanged, removeMod, saveMod, type InstalledMod } from '../mods/modStorage';
import { getModSessionVersion, modLogs, subscribeModSession } from '../mods/modSession';

const formatSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1)} МБ`);

function useModIcon(mod: InstalledMod | undefined) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const data = mod?.files.get('icon.png');
    if (!data) { setUrl(''); return; }
    const next = URL.createObjectURL(new Blob([data as BlobPart], { type: 'image/png' }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [mod]);
  return url;
}

const ModIcon: React.FC<{ mod: InstalledMod; size: number }> = ({ mod, size }) => {
  const url = useModIcon(mod);
  return (
    <span className="mods-ic" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : <Puzzle size={size * 0.5} color="#e0ab45" />}
    </span>
  );
};

/** Body of the "Моды" screen. Lives inside the main menu stage and uses its stylesheet. */
export const ModsScreen: React.FC = () => {
  const [mods, setMods] = useState<InstalledMod[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmId, setConfirmId] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useSyncExternalStore(subscribeModSession, getModSessionVersion);

  const fail = (e: any) => setNotice({ ok: false, text: e?.message || 'Не удалось выполнить действие' });

  useEffect(() => {
    let alive = true;
    const load = () => listMods().then(list => { if (alive) setMods(list); }).catch(fail);
    void load();
    const off = onModsChanged(() => { void load(); });
    return () => { alive = false; off(); };
  }, []);

  const selected = mods.find(m => m.id === selectedId) || mods[0];
  useEffect(() => setConfirmId(''), [selected?.id]);

  const install = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    setBusy(true);
    setNotice(null);
    const done: string[] = [];
    try {
      for (const file of Array.from(files)) {
        try {
          const pack = await parseModArchive(await file.arrayBuffer());
          const updated = mods.some(m => m.id === pack.manifest.id);
          const mod = await installMod(pack.manifest, pack.files);
          setSelectedId(mod.id);
          done.push(`${updated ? 'Обновлён' : 'Установлен'}: ${mod.manifest.name}`);
        } catch (e: any) {
          throw new Error(`${file.name}: ${e?.message || 'не удалось установить'}`);
        }
      }
      setNotice({ ok: true, text: done.join('. ') });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const contents = selected ? describeContents(selected.files) : null;
  const logs = selected ? modLogs.get(selected.id) || [] : [];
  const tags = contents ? [
    contents.scripts > 0 && `Скрипты: ${contents.scripts}`,
    contents.maps.length > 0 && `Карты: ${contents.maps.join(', ')}`,
    contents.items && 'Предметы',
    contents.vehicles && 'Транспорт',
    contents.textures > 0 && `Картинки: ${contents.textures}`,
    contents.sounds > 0 && `Звуки: ${contents.sounds}`
  ].filter(Boolean) as string[] : [];

  return (
    <div
      className="a"
      style={{ inset: 0 }}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); void install(e.dataTransfer.files); }}
    >
      <div className={'a panel st d1 mods-list' + (dragging ? ' mods-drop' : '')}>
        <div className="mods-head">
          <span className="cn" style={{ fontSize: 20, fontWeight: 700 }}>Установленные</span>
          <span className="mut mods-num">{mods.filter(m => m.enabled).length} из {mods.length} включено</span>
        </div>
        <div className="scroll mods-rows">
          {mods.length === 0 && (
            <div className="empty">
              <Puzzle size={40} color="#c9922b" />
              <div className="cn" style={{ fontSize: 22, fontWeight: 700 }}>Модов пока нет</div>
              <div className="mut" style={{ fontSize: 14, maxWidth: 360 }}>Установите ZIP-архив с файлом mod.json или перетащите его сюда</div>
            </div>
          )}
          {mods.map(m => (
            <div key={m.id} className={'mods-row' + (selected?.id === m.id ? ' row-on' : '')}>
              <button className="mods-pick" onClick={() => setSelectedId(m.id)}>
                <ModIcon mod={m} size={42} />
                <span style={{ minWidth: 0 }}>
                  <span className="cn mods-name">{m.manifest.name}</span>
                  <span className="mut mods-sub">{m.manifest.author} · {m.manifest.version}</span>
                </span>
              </button>
              <button
                className={'tg' + (m.enabled ? ' on' : '')}
                role="switch"
                aria-checked={m.enabled}
                aria-label={'Включить мод ' + m.manifest.name}
                onClick={() => { void saveMod({ ...m, enabled: !m.enabled }).catch(fail); }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="a panel st d2 mods-info">
        {selected ? (
          <>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <ModIcon mod={selected} size={64} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="cn mods-title">{selected.manifest.name}</div>
                <div className="mut mods-sub">{selected.manifest.author} · версия {selected.manifest.version} · {formatSize(selected.size)}</div>
              </div>
            </div>
            <div className="mods-tags">{tags.map(t => <span key={t} className="mods-tag">{t}</span>)}</div>
            <div className="scroll mods-body">
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{selected.manifest.description || 'Автор не добавил описание'}</div>
              {logs.length > 0 && (
                <>
                  <div className="cn" style={{ color: '#e0ab45', fontSize: 14, margin: '14px 0 6px' }}>Журнал последнего запуска</div>
                  {logs.map((l, i) => <div key={i} className={'mods-log ' + (l.level === 'error' ? 'pr' : l.level === 'warn' ? 'py' : 'mut')}>{l.message}</div>)}
                </>
              )}
            </div>
            <div className="mods-actions">
              <button className="btn btn-s btn-sm" aria-label="Загружать раньше" disabled={mods[0]?.id === selected.id} onClick={() => { void moveMod(selected.id, -1).catch(fail); }}><ArrowUp size={16} />Выше</button>
              <button className="btn btn-s btn-sm" aria-label="Загружать позже" disabled={mods[mods.length - 1]?.id === selected.id} onClick={() => { void moveMod(selected.id, 1).catch(fail); }}><ArrowDown size={16} />Ниже</button>
              <span style={{ flex: 1 }} />
              <button
                className="btn btn-s btn-sm"
                style={{ color: '#e08a70' }}
                onClick={() => {
                  if (confirmId !== selected.id) { setConfirmId(selected.id); return; }
                  void removeMod(selected.id).then(() => setNotice({ ok: true, text: 'Мод удалён' })).catch(fail);
                }}
              >
                <Trash2 size={16} />{confirmId === selected.id ? 'Подтвердить удаление' : 'Удалить'}
              </button>
            </div>
          </>
        ) : (
          <div className="empty" style={{ flex: 1 }}>
            <Puzzle size={40} color="#c9922b" />
            <div className="cn" style={{ fontSize: 22, fontWeight: 700 }}>Мод не выбран</div>
            <div className="mut" style={{ fontSize: 14, maxWidth: 360 }}>
              Выберите установленный мод слева, чтобы посмотреть описание и настройки, или установите новый архив (.zip / .fbmod)
            </div>
          </div>
        )}
      </div>

      <div className="a st d3 mods-bar">
        <div className="mods-safe">
          <TriangleAlert size={20} color="#e0ab45" />
          {notice
            ? <span className={notice.ok ? 'pg' : 'pr'}>{notice.text}</span>
            : <span className="mut">Native-моды выполняют произвольный код вместе с игрой и могут получить доступ к данным аккаунта. Устанавливайте только то, чему доверяете</span>}
        </div>
        <a className="btn btn-s" href={`${(import.meta as any).env?.BASE_URL || './'}mods/example-mod.zip`} download="example-mod.zip"><Download size={17} />Пример мода</a>
        <label
          tabIndex={0}
          role="button"
          className="btn btn-p"
          style={{ cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}
          onKeyDown={e => {
            if (!busy && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.fbmod,application/zip,application/x-zip-compressed"
            multiple
            disabled={busy}
            aria-label="Установить мод"
            onClick={e => { (e.currentTarget as HTMLInputElement).value = ''; }}
            onChange={e => { void install(e.target.files); }}
            style={{ position: 'fixed', left: '-9999px', top: 0, width: '1px', height: '1px', opacity: 0 }}
          />
          <Upload size={17} />{busy ? 'Установка...' : 'Установить мод'}
        </label>
      </div>
    </div>
  );
};
