"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BellRing } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";

function decodeApplicationKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function authHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : undefined;
  if (!token) throw new Error("Sign in to manage push notifications.");
  return { Authorization: `Bearer ${token}` };
}

function getPushSupport() {
  return typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
}

function subscribePushSupport() {
  return () => undefined;
}

export function PushNotificationsCard() {
  const supported = useSyncExternalStore(subscribePushSupport, getPushSupport, () => false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supported) return;
    let active = true;
    void navigator.serviceWorker.ready.then((registration) =>
      registration.pushManager.getSubscription(),
    ).then((subscription) => {
      if (active) setSubscribed(Boolean(subscription));
    }).catch(() => {
      if (active) setNotice("Could not check this device's push subscription.");
    });
    return () => { active = false; };
  }, [supported]);

  const enable = async () => {
    setBusy(true);
    setNotice("");
    try {
      if (!supported) throw new Error("Push notifications are not supported by this browser.");
      const permission = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Allow notifications in your browser settings to enable push alerts.");
      const headers = await authHeaders();
      const keyResponse = await fetch("/api/notifications/push-subscription");
      const keyData = await keyResponse.json() as { publicKey?: string; error?: string };
      if (!keyResponse.ok || !keyData.publicKey) throw new Error(keyData.error || "Push notifications are not configured.");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription() ||
        await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationKey(keyData.publicKey),
        });
      const response = await fetch("/api/notifications/push-subscription", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save the push subscription.");
      setSubscribed(true);
      setNotice("Push alerts are enabled for application actions.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not enable push notifications.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setNotice("");
    try {
      const headers = await authHeaders();
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const response = await fetch("/api/notifications/push-subscription", {
          method: "DELETE",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        const data = await response.json() as { error?: string };
        if (!response.ok) throw new Error(data.error || "Could not remove the push subscription.");
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setNotice("Push alerts are disabled on this device.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not disable push notifications.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="row"><BellRing size={20} aria-hidden="true" /><h2>Application notifications</h2></div>
      <p>Get a push alert when an application needs your input or is ready for review. Notification text does not include your private profile details.</p>
      {!supported && <p className="small">This browser does not support Web Push. In-app application alerts remain available.</p>}
      {supported && (
        <button className="button button-secondary" type="button" disabled={busy} onClick={() => void (subscribed ? disable() : enable())}>
          {busy ? "Updating…" : subscribed ? "Turn off push alerts" : "Enable push alerts"}
        </button>
      )}
      {notice && <p className="message" role="status">{notice}</p>}
      <p className="small">Push requires HTTPS (localhost is supported), browser permission, Supabase migrations, and server-side VAPID keys.</p>
    </section>
  );
}
