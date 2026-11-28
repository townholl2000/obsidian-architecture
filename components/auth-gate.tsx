'use client';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { LoaderCircle, LockKeyhole, ArrowRight, LogIn } from 'lucide-react';
export type Account = { uid: string; email: string };
type Mode = 'login' | 'register' | 'reset';
export async function authRequest(action: string, fields: Record<string, string> = {}) {
  const response = await fetch('/api/auth', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Не удалось связаться с сервером авторизации.');
  return data as { user?: Account | null; message?: string };
}
export async function studioFetch(path: string, payload: unknown, uid: string) {
  const { user } = await authRequest('session');
  if (!user || user.uid !== uid) throw new Error('Сессия изменилась или истекла. Обновите страницу и войдите снова.');
  return fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Obsidian-User': uid }, body: JSON.stringify(payload) });
}
export function AuthGate({ children }: { children: (user: Account, logout: () => Promise<void>) => ReactNode }) {
  const [user, setUser] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    authRequest('session').then(d => { if (active) setUser(d.user || null); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  function change(next: Mode) { setMode(next); setPassword(''); setConfirm(''); setError(''); setNotice(''); }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(''); setNotice('');
    if (mode === 'register' && password !== confirm) { setError('Пароли не совпадают.'); return; }
    setBusy(true);
    try {
      const data = await authRequest(mode, mode === 'reset' ? { email } : { email, password });
      if (data.user) { setPassword(''); setConfirm(''); setUser(data.user); }
      else if (data.message) { setNotice(data.message); setMode('login'); setPassword(''); setConfirm(''); }
      else throw new Error('Сервер не вернул аккаунт.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка авторизации.'); }
    finally { setBusy(false); }
  }
  async function logout() {
    await authRequest('logout'); setUser(null); change('login'); setEmail('');
  }
  if (user) return <>{children(user, logout)}</>;
  return <div className="auth-layout">
    <section className="auth-visual" aria-hidden="true"><div className="auth-visual-copy"><div className="eyebrow">OBSIDIAN / ARCHITECTURE STUDIO</div><h2>От идеи<br/>к архитектуре.</h2><p>Эскизы, визуализации и материалы в одном рабочем пространстве.</p></div></section>
    <section className="auth-panel"><div className="auth-content"><div className="brand auth-brand"><svg width="31" height="35" viewBox="0 0 64 64" fill="none"><path d="M32 3 57 20 48 52 24 62 6 35 17 10Z" stroke="currentColor" strokeWidth="2.6"/><path d="m32 3-8 59M6 35l51-15M17 10l31 42" stroke="currentColor" strokeWidth="2"/></svg><span>obsidian<span className="brand-dot">.</span></span></div>
      {loading ? <div className="auth-loading" role="status"><LoaderCircle className="spin" size={22}/> Проверяем сессию…</div> : <>
        <div className="auth-intro"><div className="auth-symbol"><LockKeyhole size={21}/></div><div className="eyebrow">ЛИЧНОЕ РАБОЧЕЕ ПРОСТРАНСТВО</div><h1>{mode === 'login' ? 'Вход в студию' : mode === 'register' ? 'Создать аккаунт' : 'Восстановить пароль'}</h1><p>{mode === 'login' ? 'Войдите, чтобы продолжить работу над проектами.' : mode === 'register' ? 'Зарегистрируйтесь с помощью электронной почты.' : 'Укажите почту, связанную с вашим аккаунтом.'}</p></div>
        <form className="auth-form" onSubmit={submit}>
          <label>Электронная почта<input type="email" autoComplete="email" required maxLength={254} value={email} placeholder="name@example.com" onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
          {mode !== 'reset' && <label>Пароль<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 8 : 1} maxLength={128} placeholder={mode === 'register' ? 'Не менее 8 символов' : 'Ваш пароль'} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>}
          {mode === 'register' && <label>Повторите пароль<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} placeholder="Повторите пароль" value={confirm} onChange={e=>setConfirm(e.target.value)} disabled={busy}/></label>}
          {mode === 'login' && <button type="button" className="auth-link auth-forgot" disabled={busy} onClick={()=>change('reset')}>Забыли пароль?</button>}
          {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18}/> : mode === 'login' ? <LogIn size={18}/> : <ArrowRight size={18}/>} {mode === 'login' ? 'Войти' : mode === 'register' ? 'Зарегистрироваться' : 'Отправить ссылку'}</button>
        </form>
        <div className="auth-switch">{mode === 'login' ? <>Нет аккаунта? <button type="button" className="auth-link" disabled={busy} onClick={()=>change('register')}>Регистрация</button></> : <button type="button" className="auth-link" disabled={busy} onClick={()=>change('login')}>Вернуться ко входу</button>}</div>
      </>}
      <div className="auth-footer">OBSIDIAN · КОМАНДА MONOCHROME</div></div></section></div>;
}
