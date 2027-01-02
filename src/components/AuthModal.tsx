/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, MailCheck, X } from 'lucide-react';
import { ShadowHost, attachStageFit } from './ShadowHost';
import { BrandMark, useTopmostEscape } from './gameUi';
import authCss from './authModal.css?inline';
import { onAuthDialogRequest } from '../authDialog';
import { sound } from '../audio';
import {
  clearAuthRedirectError,
  describeAuthError,
  dismissPasswordRecovery,
  fetchAuthProviders,
  getAuthRedirectError,
  isPasswordRecoveryPending,
  loginWithEmail,
  loginWithProvider,
  onPasswordRecovery,
  registerWithEmail,
  requestPasswordReset,
  resendSignupEmail,
  updatePassword,
  type AuthProviders,
  type AuthUser,
  type OAuthProviderId
} from '../supabase';

type View = 'signin' | 'signup' | 'forgot' | 'confirm-sent' | 'reset-sent' | 'new-password';

const PROVIDERS: { id: OAuthProviderId; name: string; letter: string }[] = [
  { id: 'google', name: 'Google', letter: 'G' },
  { id: 'github', name: 'GitHub', letter: 'GH' },
  { id: 'discord', name: 'Discord', letter: 'D' }
];

const MIN_PASSWORD = 6;

/** Keeps typing inside a field from reaching the game's global key handlers. */
const keepKeys = (event: React.KeyboardEvent) => {
  if (event.key === 'Escape') return;
  event.stopPropagation();
  event.nativeEvent.stopPropagation();
};

interface AuthModalProps {
  initialView: View;
  initialError: string;
  onClose: () => void;
}

const AuthModal: React.FC<AuthModalProps> = ({ initialView, initialError, onClose }) => {
  const [view, setView] = useState<View>(initialView);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'form' | OAuthProviderId | null>(null);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState('');
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const close = () => {
    if (view === 'new-password') dismissPasswordRecovery();
    onClose();
  };
  useTopmostEscape(close);

  useLayoutEffect(() => attachStageFit(() => wrapRef.current, () => stageRef.current), []);

  useEffect(() => {
    let active = true;
    void fetchAuthProviders().then((result) => { if (active) setProviders(result); });
    return () => { active = false; };
  }, []);

  const go = (next: View) => {
    sound.playButtonPress();
    setError('');
    setNotice('');
    setPassword('');
    setView(next);
  };

  const run = async (kind: 'form' | OAuthProviderId, action: () => Promise<void>) => {
    if (busy) return;
    sound.playButtonPress();
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run('form', async () => {
      if (view === 'signin') {
        await loginWithEmail(email, password);
        onClose();
      } else if (view === 'signup') {
        const { needsEmailConfirmation } = await registerWithEmail(email, password, name);
        if (needsEmailConfirmation) {
          setPassword('');
          setView('confirm-sent');
        } else {
          onClose();
        }
      } else if (view === 'forgot') {
        await requestPasswordReset(email);
        setView('reset-sent');
      } else if (view === 'new-password') {
        await updatePassword(password);
        onClose();
      }
    });
  };

  const needsEmail = view !== 'new-password';
  const needsPassword = view !== 'forgot';
  const passwordOk = view === 'signin' ? password.length > 0 : password.length >= MIN_PASSWORD;
  const canSubmit = !busy && (!needsEmail || /\S+@\S+\.\S+/.test(email.trim())) && (!needsPassword || passwordOk);
  const isEntry = view === 'signin' || view === 'signup';
  const isSent = view === 'confirm-sent' || view === 'reset-sent';

  const title = {
    signin: 'Вход в аккаунт',
    signup: 'Новый аккаунт',
    forgot: 'Восстановление пароля',
    'confirm-sent': 'Подтвердите почту',
    'reset-sent': 'Письмо отправлено',
    'new-password': 'Новый пароль'
  }[view];

  const submitLabel = view === 'signin' ? 'Войти'
    : view === 'signup' ? 'Создать аккаунт'
    : view === 'forgot' ? 'Отправить ссылку'
    : 'Сохранить пароль';

  return (
    <ShadowHost css={authCss} zIndex={1000} background="rgba(8,8,9,.82)">
      <div className="gmw" ref={wrapRef}>
        <div className="gm" ref={stageRef}>
          <div className={'dlg' + (isEntry ? '' : ' narrow')} role="dialog" aria-modal="true" aria-label={title}>
            <header className="head">
              <div className="head-l">
                {view === 'forgot' || isSent
                  ? <button type="button" className="icon" onClick={() => go('signin')} aria-label="Назад ко входу"><ArrowLeft size={20} /></button>
                  : <BrandMark size={34} />}
                <h2 className="cn">{title}</h2>
              </div>
              <button type="button" className="icon" onClick={close} aria-label="Закрыть"><X size={20} /></button>
            </header>

            <div className="body">
              {isEntry && (
                <section className="providers">
                  <div className="cn label">Войти через</div>
                  {PROVIDERS.map((provider) => {
                    const available = providers ? (providers.oauth ? providers.oauth[provider.id] : true) : false;
                    return (
                      <button
                        type="button"
                        key={provider.id}
                        className="provider"
                        disabled={!available || busy !== null}
                        onClick={() => run(provider.id, () => loginWithProvider(provider.id))}
                      >
                        <span className="mono cn">{provider.letter}</span>
                        <span className="provider-name">{provider.name}</span>
                        <span className="state">
                          {busy === provider.id || !providers ? <Loader2 size={16} className="spin" /> : available ? null : 'Не подключён'}
                        </span>
                      </button>
                    );
                  })}
                  <div className="foot">
                    <p className="mut">Играть локально и заходить на серверы по коду можно без аккаунта.</p>
                    <p className="legal-links">
                      <a href="./privacy.html" target="_blank" rel="noopener noreferrer">Конфиденциальность</a>
                      <span aria-hidden="true">·</span>
                      <a href="./tos.html" target="_blank" rel="noopener noreferrer">Условия использования</a>
                    </p>
                  </div>
                </section>
              )}

              <section className="main">
                {isEntry && (
                  <div className="seg-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={view === 'signin'} className={'seg-tab cn' + (view === 'signin' ? ' on' : '')} onClick={() => view !== 'signin' && go('signin')}>Вход</button>
                    <button type="button" role="tab" aria-selected={view === 'signup'} className={'seg-tab cn' + (view === 'signup' ? ' on' : '')} disabled={providers?.signupDisabled} onClick={() => view !== 'signup' && go('signup')}>Регистрация</button>
                  </div>
                )}

                {isSent ? (
                  <div className="sent">
                    <MailCheck size={44} color="#e0ab45" />
                    <p>
                      {view === 'confirm-sent'
                        ? 'Мы отправили ссылку для подтверждения на'
                        : 'Если аккаунт существует, ссылка для смены пароля придёт на'}
                    </p>
                    <p className="addr">{email.trim()}</p>
                    <p className="mut">Откройте ссылку один раз. Если письма нет, проверьте папку со спамом.</p>
                    {view === 'confirm-sent' && (
                      <button type="button" className="btn btn-s" disabled={busy !== null} onClick={() => run('form', async () => { await resendSignupEmail(email); setNotice('Письмо отправлено ещё раз.'); })}>
                        Отправить ещё раз
                      </button>
                    )}
                    <button type="button" className="btn btn-p" onClick={() => go('signin')}>Вернуться ко входу</button>
                  </div>
                ) : (
                  <form onSubmit={submit} noValidate>
                    {view === 'forgot' && <p className="mut">Укажите почту аккаунта, и мы пришлём ссылку для смены пароля.</p>}
                    {view === 'signup' && (
                      <label className="field">
                        <span>Позывной</span>
                        <input value={name} maxLength={20} autoComplete="nickname" placeholder="Можно изменить позже" onChange={(e) => setName(e.target.value)} onKeyDown={keepKeys} />
                      </label>
                    )}
                    {needsEmail && (
                      <label className="field">
                        <span>Почта</span>
                        <input type="email" value={email} autoComplete="email" placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} onKeyDown={keepKeys} />
                      </label>
                    )}
                    {needsPassword && (
                      <label className="field">
                        <span>{view === 'new-password' ? 'Новый пароль' : 'Пароль'}</span>
                        <span className="pass">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            autoComplete={view === 'signin' ? 'current-password' : 'new-password'}
                            placeholder={view === 'signin' ? '' : `Не меньше ${MIN_PASSWORD} символов`}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyDown={keepKeys}
                          />
                          <button type="button" className="eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>
                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </span>
                      </label>
                    )}
                    <button type="submit" className="btn btn-p wide" disabled={!canSubmit}>
                      {busy === 'form' && <Loader2 size={18} className="spin" />}
                      {submitLabel}
                    </button>
                    {view === 'signin' && <button type="button" className="link" onClick={() => go('forgot')}>Забыли пароль</button>}
                  </form>
                )}

                <div className="msg" aria-live="polite">
                  {error && <div className="note err"><AlertCircle size={17} /><span>{error}</span></div>}
                  {notice && <div className="note ok"><MailCheck size={17} /><span>{notice}</span></div>}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </ShadowHost>
  );
};

/** Single mount point: opens on request, after a password-reset link, or after a failed auth redirect. */
export const AuthDialogHost: React.FC<{ currentUser: AuthUser | null }> = ({ currentUser }) => {
  const [state, setState] = useState<{ view: View; error: string } | null>(() => {
    if (isPasswordRecoveryPending()) return { view: 'new-password', error: '' };
    const failure = getAuthRedirectError();
    return failure ? { view: 'signin', error: describeAuthError(failure) } : null;
  });

  useEffect(() => {
    clearAuthRedirectError();
    const offRequest = onAuthDialogRequest(() => setState({ view: 'signin', error: '' }));
    const offRecovery = onPasswordRecovery(() => setState({ view: 'new-password', error: '' }));
    return () => { offRequest(); offRecovery(); };
  }, []);

  // Close once the account appears (for example, confirmed in another tab).
  useEffect(() => {
    if (currentUser) setState((current) => (current && current.view !== 'new-password' ? null : current));
  }, [currentUser]);

  if (!state) return null;
  return <AuthModal key={state.view + state.error} initialView={state.view} initialError={state.error} onClose={() => setState(null)} />;
};
