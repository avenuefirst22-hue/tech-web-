import React, { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { brand } from '../config/brand.js';
import { LogoMark } from './TopBar.jsx';
import '../login.css';

const message = (err) =>
  /invalid login credentials/i.test(err.message) ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
  : /email not confirmed/i.test(err.message) ? 'لم يتم تأكيد البريد الإلكتروني بعد.'
  : 'تعذر تسجيل الدخول. حاول مرة أخرى.';

/** Supervisor sign-in. No sign-up here: accounts are created by the admin in Supabase. */
export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) setError(message(err));
    setBusy(false);
  };

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <div className="login-brand">
          <LogoMark />
          <div><b>{brand.company}</b><span>{brand.product}</span></div>
        </div>
        <h1>تسجيل دخول المشرف الفني</h1>
        <label>البريد الإلكتروني
          <input type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>كلمة المرور
          <input type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !email || !password}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
        <small className="muted">الدخول للمشرفين المعتمدين فقط.</small>
      </form>
    </div>
  );
}
