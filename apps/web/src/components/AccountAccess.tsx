"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { LogIn, LogOut, UserPlus } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type AuthNotice = { text: string; error: boolean };

export function AccountAccess({ id = "account" }: { id?: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const configured = isSupabaseConfigured();

  // Read the recovery flag after mount so server and client render the same first HTML
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("password-recovery") === "true") setRecoveryMode(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    void client.auth.getSession().then(({ data, error }) => {
      if (error) {
        setNotice({ text: `Could not check your sign-in status: ${error.message}`, error: true });
        return;
      }
      setUser(data.session?.user ?? null);
    }).catch((error: unknown) => {
      setNotice({
        text: error instanceof Error ? error.message : "Could not check your sign-in status.",
        error: true,
      });
    });

    const subscription = client.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
    }).data.subscription;
    return () => subscription.unsubscribe();
  }, []);

  const authenticate = async (action: "sign-in" | "sign-up") => {
    const client = getSupabaseClient();
    if (!client) {
      setNotice({ text: "Account sign-in is not configured for this app.", error: true });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const result = action === "sign-in"
        ? await client.auth.signInWithPassword({ email: email.trim(), password })
        : await client.auth.signUp({ email: email.trim(), password });
      if (result.error) {
        setNotice({ text: result.error.message, error: true });
      } else if (action === "sign-up" && !result.data.session) {
        setNotice({ text: "Account created. Check your email if confirmation is required.", error: false });
      } else {
        setPassword("");
        setNotice({ text: action === "sign-in" ? "Signed in." : "Account created and signed in.", error: false });
      }
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : "Account request failed. Please try again.",
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const sendPasswordReset = async () => {
    const client = getSupabaseClient();
    if (!client || !email.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/settings/?password-recovery=true#account`,
      });
      if (error) throw error;
      setNotice({ text: "If an account exists for that email, a password-reset link has been sent.", error: false });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Could not send the password-reset email.", error: true });
    } finally {
      setBusy(false);
    }
  };

  const saveNewPassword = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    if (resetPassword.length < 8) {
      setNotice({ text: "Use a password with at least 8 characters.", error: true });
      return;
    }
    if (resetPassword !== confirmPassword) {
      setNotice({ text: "The passwords do not match.", error: true });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await client.auth.updateUser({ password: resetPassword });
      if (error) throw error;
      setRecoveryMode(false);
      setResetPassword("");
      setConfirmPassword("");
      setNotice({ text: "Your password has been updated.", error: false });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Could not update your password.", error: true });
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    const client = getSupabaseClient();
    if (!client) return;

    setBusy(true);
    setNotice(null);
    try {
      const { error } = await client.auth.signOut();
      if (error) {
        setNotice({ text: `Could not sign out: ${error.message}`, error: true });
      } else {
        setNotice({ text: "Signed out.", error: false });
      }
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : "Sign out failed. Please try again.",
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !email || !password) return;
    void authenticate("sign-in");
  };

  const submitReset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !email) return;
    void sendPasswordReset();
  };

  const submitNewPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !resetPassword || !confirmPassword) return;
    void saveNewPassword();
  };

  return (
    <section className="card account-card" id={id} aria-labelledby={`${id}-title`}>
      <p className="eyebrow">Account</p>
      {recoveryMode ? (
        <form className="account-form" onSubmit={submitNewPassword}>
          <h2 id={`${id}-title`}>Set a new password</h2>
          <label className="label" htmlFor={`${id}-new-password`}>New password
            <input id={`${id}-new-password`} className="field" type="password" autoComplete="new-password" value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} />
          </label>
          <label className="label" htmlFor={`${id}-confirm-password`}>Confirm new password
            <input id={`${id}-confirm-password`} className="field" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </label>
          <div className="row wrap">
            <button className="button" type="submit" disabled={busy || !resetPassword || !confirmPassword}>
              {busy ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      ) : resetMode ? (
        <form className="account-form" onSubmit={submitReset}>
          <h2 id={`${id}-title`}>Reset your password</h2>
          <p className="small">We’ll email a secure reset link if the address belongs to an account.</p>
          <label className="label" htmlFor={`${id}-reset-email`}>Email
            <input id={`${id}-reset-email`} className="field" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <div className="row wrap">
            <button className="button" type="submit" disabled={busy || !email}>{busy ? "Sending…" : "Send reset link"}</button>
            <button className="button button-secondary" type="button" disabled={busy} onClick={() => { setResetMode(false); setNotice(null); }}>Back to sign in</button>
          </div>
        </form>
      ) : user ? (
        <>
          <h2 id={`${id}-title`}>You’re signed in</h2>
          <p>{user.email ?? "Authenticated account"}</p>
          <div className="row wrap">
            <button className="button button-secondary" type="button" disabled={busy} onClick={() => void signOut()}>
              <LogOut size={16} aria-hidden="true" />{busy ? "Working…" : "Sign out"}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id={`${id}-title`}>Sign in or create an account</h2>
          <p className="small">Sign in to sync your profile and use your private document vault across sessions.</p>
          {configured ? (
            <form className="account-form" onSubmit={submitSignIn}>
              <label className="label" htmlFor={`${id}-email`}>Email
                <input
                  id={`${id}-email`}
                  className="field"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="label" htmlFor={`${id}-password`}>Password
                <input
                  id={`${id}-password`}
                  className="field"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <div className="row wrap">
                <button className="button" type="submit" disabled={busy || !email || !password}>
                  <LogIn size={16} aria-hidden="true" />Sign in
                </button>
                <button className="button button-secondary" type="button" disabled={busy || !email || !password} onClick={() => void authenticate("sign-up")}>
                  <UserPlus size={16} aria-hidden="true" />Create account
                </button>
              </div>
              <button className="link-button" type="button" disabled={busy} onClick={() => { setResetMode(true); setNotice(null); }}>
                Forgot password?
              </button>
            </form>
          ) : (
            <p className="message message-warning">Cloud sign-in is not configured. You can still save a local profile on this device.</p>
          )}
        </>
      )}
      {notice && <p className={`message${notice.error ? " message-error" : ""}`} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    </section>
  );
}