/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React from 'react';
import { ExternalLink, ShieldCheck, FileText, Lock, Globe, Database, Scale, CheckCircle2 } from 'lucide-react';

export interface LegalScreenProps {
  activeTab: 'privacy' | 'tos';
  onTabChange: (tab: 'privacy' | 'tos') => void;
}

export const LegalScreen: React.FC<LegalScreenProps> = ({ activeTab, onTabChange }) => {
  return (
    <>
      {/* Navigation tabs */}
      <div className="legal-tabs st d1">
        <div className="row2" style={{ gap: 8 }}>
          <button
            type="button"
            className={'tab cn' + (activeTab === 'privacy' ? ' tab-on' : '')}
            onClick={() => onTabChange('privacy')}
          >
            <ShieldCheck size={18} style={{ marginRight: 8, opacity: activeTab === 'privacy' ? 1 : 0.6 }} />
            Политика конфиденциальности
          </button>
          <button
            type="button"
            className={'tab cn' + (activeTab === 'tos' ? ' tab-on' : '')}
            onClick={() => onTabChange('tos')}
          >
            <FileText size={18} style={{ marginRight: 8, opacity: activeTab === 'tos' ? 1 : 0.6 }} />
            Условия использования
          </button>
        </div>
        <div>
          <a
            href={activeTab === 'privacy' ? './privacy.html' : './tos.html'}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-s"
            style={{ height: 36, padding: '0 14px', fontSize: 13 }}
          >
            <ExternalLink size={14} />
            <span>Открыть в новой вкладке</span>
          </a>
        </div>
      </div>

      {/* Main document viewer */}
      <div className="panel legal-main st d2">
        <div className="legal-body scroll">
          {activeTab === 'privacy' ? (
            <>
              <div className="legal-sec">
                <h3><span className="num">01.</span> Общие положения</h3>
                <p>
                  Настоящая Политика конфиденциальности определяет порядок сбора, использования и защиты данных игроков симулятора <strong>Flatbody</strong> (разработчики — команда <strong>MinServices</strong> / <strong>MirazStudio</strong>).
                </p>
                <p>
                  Игра построена по принципу максимальной децентрализации и локальности: все физические вычисления мягких тел, управление транспортом и сохранения по умолчанию выполняются и сохраняются в вашем браузере.
                </p>
                <div className="legal-callout">
                  Мы принципиально не продаём данные пользователей, не размещаем стороннюю баннерную рекламу и не используем следящие рекламные трекеры.
                </div>
              </div>

              <div className="legal-sec">
                <h3><span className="num">02.</span> Какие данные обрабатываются</h3>
                <p><strong>А. Локальные данные в браузере:</strong></p>
                <ul>
                  <li>Слоты сохранений: координаты игрока, состояние автопарка, повреждения кузова, инвентарь и баланс.</li>
                  <li>Настройки: графический пресет, громкость, чувствительность мыши, раскладка клавиш.</li>
                  <li>Файлы модификаций: установленные .zip пакеты машин и карт в IndexedDB.</li>
                </ul>
                <p><strong>Б. Данные аккаунта (при регистрации):</strong></p>
                <ul>
                  <li>Адрес электронной почты и позывной (никнейм) для отображения в сетевой игре.</li>
                  <li>Идентификаторы авторизации при добровольном входе через Google, GitHub или Discord. Пароли от сторонних аккаунтов нам не передаются.</li>
                </ul>
                <p><strong>В. Диагностические журналы (Blackbox Crash Logger):</strong></p>
                <ul>
                  <li>Стек вызовов при критических ошибках Canvas или физического движка. Хранится локально и передаётся разработчикам только если вы лично сохраняете файл отчёта.</li>
                </ul>
              </div>

              <div className="legal-sec">
                <h3><span className="num">03.</span> Сетевая игра и P2P</h3>
                <p>
                  В многопользовательском режиме используется технология <strong>WebRTC (Peer-to-Peer)</strong>:
                </p>
                <ul>
                  <li>Передача физики, движения машин и позиций происходит напрямую между браузерами игроков.</li>
                  <li>В процессе согласования прямого соединения участники обмениваются IP-адресами согласно открытому стандарту ICE/STUN.</li>
                  <li>Текстовые сообщения в чате передаются только участникам активной сессии.</li>
                </ul>
              </div>

              <div className="legal-sec">
                <h3><span className="num">04.</span> Третьи лица и сервисы</h3>
                <p>В инфраструктуре игры задействованы проверенные платформы:</p>
                <ul>
                  <li><strong>Supabase:</strong> аутентификация, список друзей и комнаты серверов (HTTPS/TLS шифрование).</li>
                  <li><strong>GitHub Pages:</strong> раздача статичных файлов веб-приложения.</li>
                  <li><strong>OpenStreetMap:</strong> тайлы и координаты дорог при генерации карт по реальным координатам.</li>
                </ul>
              </div>

              <div className="legal-sec">
                <h3><span className="num">05.</span> Права игрока</h3>
                <p>
                  Вы можете играть полностью анонимно без учётной записи. Авторизованные пользователи могут в любой момент изменить никнейм, очистить локальные сохранения или запросить удаление аккаунта, написав на <span style={{ color: '#e0ab45' }}>miraz.shilenin@gmail.com</span>.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="legal-sec">
                <h3><span className="num">01.</span> Принятие соглашения</h3>
                <p>
                  Использование симулятора <strong>Flatbody</strong>, включая запуск игры, сетевые сессии и установку модификаций, означает ваше полное согласие с данными Условиями использования и Политикой конфиденциальности.
                </p>
                <div className="legal-callout">
                  Если вы не согласны с какими-либо положениями, пожалуйста, воздержитесь от запуска игры и закройте страницу.
                </div>
              </div>

              <div className="legal-sec">
                <h3><span className="num">02.</span> Лицензия PolyForm Strict 1.0.0</h3>
                <p>
                  Проект Flatbody защищён лицензией <strong>PolyForm Strict License 1.0.0</strong>:
                </p>
                <ul>
                  <li><strong>Разрешено:</strong> запуск, изучение кода, создание бесплатных пользовательских модификаций и некоммерческое использование.</li>
                  <li><strong>Запрещено:</strong> коммерческое распространение, монетизация исходного кода без согласия MinServices, продажа сборок или включение в закрытые платные продукты.</li>
                  <li>Все права на наименование Flatbody, графику и симуляцию мягких тел принадлежат MinServices.</li>
                </ul>
              </div>

              <div className="legal-sec">
                <h3><span className="num">03.</span> Правила мультиплеера</h3>
                <p>
                  При подключении к сетевым комнатам запрещается:
                </p>
                <ul>
                  <li>Отправка заведомо повреждённых сетевых пакетов с целью вызвать сбой у других игроков или хоста;</li>
                  <li>Использование уязвимостей для несанкционированного доступа к серверам;</li>
                  <li>Оскорбления, спам и деструктивное поведение в игровом чате.</li>
                </ul>
                <p>Хосты серверов вправе исключать нарушителей из своих сессий.</p>
              </div>

              <div className="legal-sec">
                <h3><span className="num">04.</span> Модификации и контент (UGC)</h3>
                <p>
                  Игроки могут создавать и подключать собственные карты и транспорт:
                </p>
                <ul>
                  <li>Вы гарантируете, что созданные вами модификации не нарушают авторские права третьих лиц и не содержат вредоносных скриптов.</li>
                  <li>Разработчики Flatbody не несут ответственности за сторонние моды, загруженные пользователем из внешних источников.</li>
                </ul>
              </div>

              <div className="legal-sec">
                <h3><span className="num">05.</span> Симуляция физики и отказ от ответственности</h3>
                <p>
                  Flatbody — симулятор с физической моделью деформации кузова. Симуляция столкновений и дорожных ситуаций носит исключительно развлекательный характер и не является пособием для реального вождения. Всегда соблюдайте ПДД в реальной жизни.
                </p>
                <p>
                  Игра предоставляется по принципу <strong>«КАК ЕСТЬ» (AS IS)</strong>. Разработчики не несут ответственности за потерю несохраненного прогресса при очистке кэша браузера или перебои внешних сетей.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Side summary card on desktop */}
      <div className="legal-aside st d3">
        <div className="panel" style={{ padding: 20 }}>
          <div className="cn" style={{ fontSize: 13, color: '#e0ab45', marginBottom: 12 }}>
            Ключевые принципы проекта
          </div>
          <div className="legal-badge-grid">
            <div className="legal-pill-item">
              <Lock size={16} color="#e0ab45" />
              <span>Без рекламы</span>
            </div>
            <div className="legal-pill-item">
              <Database size={16} color="#e0ab45" />
              <span>Локальные сейвы</span>
            </div>
            <div className="legal-pill-item">
              <Globe size={16} color="#e0ab45" />
              <span>WebRTC P2P</span>
            </div>
            <div className="legal-pill-item">
              <Scale size={16} color="#e0ab45" />
              <span>PolyForm 1.0.0</span>
            </div>
          </div>

          <div style={{ marginTop: 18, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
            <div className="cn mut" style={{ fontSize: 12, marginBottom: 4 }}>Статус соглашения</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#9ac985', fontSize: 13, fontWeight: 600 }}>
              <CheckCircle2 size={15} />
              <span>Действующая редакция: 2027</span>
            </div>
          </div>

          <div style={{ marginTop: 14, fontSize: 13, color: '#a29e93', lineHeight: 1.5 }}>
            Подробные тексты для публичных ссылок и сервисов OAuth доступны по ссылкам:
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            <a
              href="./privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-s"
              style={{ height: 38, fontSize: 13, justifyContent: 'space-between' }}
            >
              <span>Политика (privacy.html)</span>
              <ExternalLink size={14} color="#e0ab45" />
            </a>
            <a
              href="./tos.html"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-s"
              style={{ height: 38, fontSize: 13, justifyContent: 'space-between' }}
            >
              <span>Условия (tos.html)</span>
              <ExternalLink size={14} color="#e0ab45" />
            </a>
          </div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <div className="cn" style={{ fontSize: 13, color: '#e0ab45', marginBottom: 6 }}>
            Контакты разработчиков
          </div>
          <div style={{ fontSize: 13, color: '#a29e93', lineHeight: 1.5 }}>
            По вопросам приватности, лицензирования и удаления данных:
          </div>
          <div style={{ marginTop: 8 }}>
            <a
              href="mailto:miraz.shilenin@gmail.com"
              style={{ color: '#fff', fontSize: 13, textDecoration: 'underline' }}
            >
              miraz.shilenin@gmail.com
            </a>
          </div>
        </div>
      </div>
    </>
  );
};
