import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { refreshLive } from '../engine/index.js';
import Login from './Login.jsx';

/** Shows the app only to a signed-in supervisor (skipped when Supabase isn't configured). */
export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined); // undefined = still checking

  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Once signed in, ask the backend again whether live agents are available to this user.
  const uid = session?.user?.id;
  useEffect(() => { if (supabase && uid) refreshLive(); }, [uid]);

  if (!supabase) return children;
  if (session === undefined) return <div className="login-wrap"><p className="muted">جارٍ التحقق…</p></div>;
  return session ? children : <Login />;
}
