/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState } from 'react';
import { Battery, Signal, Flashlight, Phone, MessageSquare, FileText, Settings, ArrowUp, ArrowDown, PhoneOff } from 'lucide-react';
import type { PhoneSpecs } from '../types';
import type { PhoneContact } from '../phoneData';
import type { PhoneChatEntry, PhoneNoteEntry } from '../saveStorage';
import { sound } from '../audio';
import { findContactByNumber } from './PhoneCommsApps';

type RetroScreen = 'idle' | 'menu' | 'dial' | 'calling' | 'contacts' | 'messages' | 'msg_view' | 'notes' | 'about';

const RETRO_MENU_ITEMS: Array<{ id: RetroScreen | 'torch'; label: string }> = [
  { id: 'contacts', label: '1. Контакты' },
  { id: 'messages', label: '2. Сообщения' },
  { id: 'notes', label: '3. Заметки' },
  { id: 'torch', label: '4. Фонарик' },
  { id: 'about', label: '5. Информация' }
];

export const PhoneRetroView: React.FC<{
  specs: PhoneSpecs;
  timeStr: string;
  dateStr: string;
  batteryLevel: number;
  signalBars: number;
  flashlightOn: boolean;
  airplaneMode: boolean;
  contacts: PhoneContact[];
  messages: PhoneChatEntry[];
  notes: PhoneNoteEntry[];
  onToggleFlashlight: () => void;
  onStartCall: (number: string, contact?: PhoneContact) => { connected: boolean; transcript: string };
  onClose: () => void;
}> = ({
  specs,
  timeStr,
  dateStr,
  batteryLevel,
  signalBars,
  flashlightOn,
  airplaneMode,
  contacts,
  messages,
  notes,
  onToggleFlashlight,
  onStartCall,
  onClose
}) => {
  const [screen, setScreen] = useState<RetroScreen>('idle');
  const [menuIdx, setMenuIdx] = useState(0);
  const [contactIdx, setContactIdx] = useState(0);
  const [msgIdx, setMsgIdx] = useState(0);
  const [noteIdx, setNoteIdx] = useState(0);
  const [dialed, setDialed] = useState('');
  const [callStatus, setCallStatus] = useState<{ title: string; number: string; text: string } | null>(null);

  const pressTone = (freq = 770) => {
    sound.playPhoneKeypad(freq);
  };

  const handleDigit = (d: string, freq: number) => {
    pressTone(freq);
    if (screen === 'idle' || screen === 'dial') {
      setScreen('dial');
      setDialed((p) => (p.length < 14 ? p + d : p));
    }
  };

  const handleGreenCall = () => {
    pressTone(941);
    if (screen === 'dial' && dialed) {
      const matched = findContactByNumber(contacts, dialed);
      const res = onStartCall(dialed, matched);
      setCallStatus({
        title: matched?.nameRu || dialed,
        number: dialed,
        text: res.transcript
      });
      setScreen('calling');
    } else if (screen === 'contacts') {
      const c = contacts[contactIdx];
      if (c) {
        const num = c.number.split('/')[0].trim();
        const res = onStartCall(num, c);
        setCallStatus({ title: c.nameRu, number: num, text: res.transcript });
        setScreen('calling');
      }
    } else if (screen === 'idle') {
      setScreen('contacts');
    }
  };

  const handleRedEnd = () => {
    sound.click();
    if (screen === 'idle') {
      onClose();
      return;
    }
    setCallStatus(null);
    setDialed('');
    setScreen('idle');
  };

  const handleSoftLeft = () => {
    sound.click();
    if (screen === 'idle') {
      setScreen('menu');
    } else if (screen === 'menu') {
      const item = RETRO_MENU_ITEMS[menuIdx];
      if (item.id === 'torch') {
        onToggleFlashlight();
      } else {
        setScreen(item.id);
      }
    } else if (screen === 'contacts') {
      handleGreenCall();
    } else if (screen === 'messages' && messages.length > 0) {
      setScreen('msg_view');
    } else if (screen === 'dial' && dialed) {
      handleGreenCall();
    }
  };

  const handleSoftRight = () => {
    sound.click();
    if (screen === 'dial') {
      if (dialed.length > 1) setDialed((d) => d.slice(0, -1));
      else {
        setDialed('');
        setScreen('idle');
      }
    } else if (screen === 'msg_view') {
      setScreen('messages');
    } else if (screen === 'calling') {
      handleRedEnd();
    } else if (screen !== 'idle') {
      setScreen(screen === 'menu' ? 'idle' : 'menu');
    }
  };

  const handleNav = (dir: -1 | 1) => {
    sound.click();
    if (screen === 'menu') {
      setMenuIdx((i) => (i + dir + RETRO_MENU_ITEMS.length) % RETRO_MENU_ITEMS.length);
    } else if (screen === 'contacts' && contacts.length > 0) {
      setContactIdx((i) => (i + dir + contacts.length) % contacts.length);
    } else if (screen === 'messages' && messages.length > 0) {
      setMsgIdx((i) => (i + dir + messages.length) % messages.length);
    } else if (screen === 'notes' && notes.length > 0) {
      setNoteIdx((i) => (i + dir + notes.length) % notes.length);
    }
  };

  const keys = [
    { d: '1', sub: '.,?', f: 697 },
    { d: '2', sub: 'АБВ', f: 697 },
    { d: '3', sub: 'ДЕЖ', f: 697 },
    { d: '4', sub: 'ИЙК', f: 770 },
    { d: '5', sub: 'МНО', f: 770 },
    { d: '6', sub: 'РСТ', f: 770 },
    { d: '7', sub: 'УФХ', f: 852 },
    { d: '8', sub: 'ЦЧШ', f: 852 },
    { d: '9', sub: 'ЩЫЭ', f: 852 },
    { d: '*', sub: '+', f: 941 },
    { d: '0', sub: '␣', f: 941 },
    { d: '#', sub: '⇧', f: 941 }
  ];

  const activeMsg = messages[msgIdx];
  const activeNote = notes[Math.min(noteIdx, Math.max(0, notes.length - 1))];

  return (
    <div className="ph-retro-body">
      {/* Top Speaker Grill */}
      <div className="ph-retro-speaker">
        <span />
        <span />
        <span />
      </div>
      <div className="ph-retro-brand">{(specs.seriesName || 'MATRIX 3310').toUpperCase()}</div>

      {/* Monochrome Green STN LCD Display */}
      <div className="ph-retro-lcd">
        <div className="ph-retro-status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Signal width={11} height={11} />
            <span>{airplaneMode ? 'OFF' : `GSM ${signalBars}/4`}</span>
          </span>
          <span>{timeStr}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {flashlightOn && <Flashlight width={11} height={11} />}
            <span>{batteryLevel}%</span>
            <Battery width={12} height={12} />
          </span>
        </div>

        <div className="ph-retro-lcd-main">
          {screen === 'idle' && (
            <div style={{ textAlign: 'center', padding: '16px 6px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em' }}>
                {airplaneMode ? 'АВИАРЕЖИМ' : signalBars > 0 ? 'СЕТЬ GSM' : 'ПОИСК СЕТИ'}
              </div>
              <div style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.1, margin: '8px 0 4px', fontVariantNumeric: 'tabular-nums' }}>
                {timeStr}
              </div>
              <div style={{ fontSize: 11 }}>{dateStr}</div>
              {flashlightOn && <div style={{ fontSize: 10.5, fontWeight: 700, marginTop: 8 }}>[ ФОНАРИК ВКЛ ]</div>}
            </div>
          )}

          {screen === 'menu' && (
            <div className="ph-retro-list">
              {RETRO_MENU_ITEMS.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMenuIdx(idx);
                    if (m.id === 'torch') onToggleFlashlight();
                    else setScreen(m.id);
                  }}
                  className={'ph-retro-row' + (idx === menuIdx ? ' on' : '')}
                >
                  <span>{m.label}</span>
                  {m.id === 'torch' && <span>{flashlightOn ? 'ВКЛ' : 'ВЫКЛ'}</span>}
                </button>
              ))}
            </div>
          )}

          {screen === 'dial' && (
            <div style={{ padding: '18px 8px', textAlign: 'center' }}>
              <div style={{ fontSize: 11 }}>Набор номера:</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 8, wordBreak: 'break-all' }}>{dialed}</div>
            </div>
          )}

          {screen === 'calling' && callStatus && (
            <div style={{ padding: '8px 6px', fontSize: 11.5, lineHeight: 1.35 }}>
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Phone width={12} height={12} /> {callStatus.title}
              </div>
              <div style={{ fontSize: 10.5, marginBottom: 6 }}>{callStatus.number}</div>
              <div style={{ borderTop: '1px solid rgba(19, 38, 15, 0.35)', paddingTop: 6 }}>
                {callStatus.text}
              </div>
            </div>
          )}

          {screen === 'contacts' && (
            <div className="ph-retro-list">
              {contacts.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setContactIdx(idx);
                    const num = c.number.split('/')[0].trim();
                    const res = onStartCall(num, c);
                    setCallStatus({ title: c.nameRu, number: num, text: res.transcript });
                    setScreen('calling');
                  }}
                  className={'ph-retro-row' + (idx === contactIdx ? ' on' : '')}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nameRu}</span>
                  <span>{c.number.split('/')[0].trim()}</span>
                </button>
              ))}
            </div>
          )}

          {screen === 'messages' && (
            <div className="ph-retro-list">
              {messages.length === 0 ? (
                <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: 11 }}>Сообщений нет</div>
              ) : (
                messages.slice().reverse().map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMsgIdx(messages.length - 1 - idx);
                      setScreen('msg_view');
                    }}
                    className={'ph-retro-row' + (messages.length - 1 - idx === msgIdx ? ' on' : '')}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.text}
                    </span>
                    <span>{m.timestamp}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {screen === 'msg_view' && activeMsg && (
            <div style={{ padding: '6px 8px', fontSize: 11.5, lineHeight: 1.35 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                <MessageSquare width={11} height={11} style={{ display: 'inline', marginRight: 4 }} />
                {activeMsg.timestamp}
              </div>
              <div>{activeMsg.text}</div>
            </div>
          )}

          {screen === 'notes' && (
            <div style={{ padding: '6px 8px', fontSize: 11.5, lineHeight: 1.35 }}>
              {activeNote ? (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 4, display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                      <FileText width={11} height={11} style={{ display: 'inline', marginRight: 4 }} />
                      {activeNote.title || 'Заметка'}
                    </span>
                    {notes.length > 1 && <span>{noteIdx + 1}/{notes.length}</span>}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{activeNote.body || 'Пусто'}</div>
                </>
              ) : (
                <div style={{ padding: '14px 4px', textAlign: 'center', fontSize: 11 }}>Заметок нет</div>
              )}
            </div>
          )}

          {screen === 'about' && (
            <div style={{ padding: '6px 8px', fontSize: 11.5, lineHeight: 1.4 }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>
                <Settings width={11} height={11} style={{ display: 'inline', marginRight: 4 }} />
                {specs.modelName}
              </div>
              <div>ОС: {specs.osName} {specs.osVersion}</div>
              <div>Экран: 84×48 STN ({specs.refreshRateHz || 60} Гц)</div>
              <div>АКБ: {specs.batteryCapacityMah} мА·ч ({batteryLevel}%)</div>
            </div>
          )}
        </div>

        {/* Softkey Footer */}
        <div className="ph-retro-softlabels">
          <span>
            {screen === 'idle' ? 'Меню' : screen === 'contacts' ? 'Вызов' : screen === 'dial' ? 'Вызов' : screen === 'messages' ? 'Читать' : 'Выбор'}
          </span>
          <span>
            {screen === 'idle' ? 'Контакты' : screen === 'dial' ? 'Стереть' : 'Назад'}
          </span>
        </div>
      </div>

      {/* Physical Softkeys & D-Pad */}
      <div className="ph-retro-nav">
        <button type="button" onClick={handleSoftLeft} className="ph-retro-softbtn">━</button>
        <div className="ph-retro-dpad">
          <button type="button" onClick={() => handleNav(-1)} aria-label="Вверх"><ArrowUp width={13} height={13} /></button>
          <button type="button" onClick={() => handleNav(1)} aria-label="Вниз"><ArrowDown width={13} height={13} /></button>
        </div>
        <button type="button" onClick={screen === 'idle' ? () => setScreen('contacts') : handleSoftRight} className="ph-retro-softbtn">━</button>
      </div>

      {/* Call / End Keys */}
      <div className="ph-retro-callrow">
        <button type="button" onClick={handleGreenCall} className="ph-retro-callbtn green" aria-label="Вызов">
          <Phone width={15} height={15} />
        </button>
        <button type="button" onClick={handleRedEnd} className="ph-retro-callbtn red" aria-label="Сброс">
          <PhoneOff width={15} height={15} />
        </button>
      </div>

      {/* T9 3x4 Rubber Keypad */}
      <div className="ph-retro-t9">
        {keys.map((k) => (
          <button
            key={k.d}
            type="button"
            onClick={() => handleDigit(k.d, k.f)}
            className="ph-retro-key"
          >
            <span style={{ fontSize: 15, fontWeight: 700 }}>{k.d}</span>
            <span style={{ fontSize: 8.5, opacity: 0.72 }}>{k.sub}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
