import { useEffect, useState } from "react";
import { supabase } from "./supabase";

// Phone notifications (BuhurtOS web push: push_public_key, register_push_device) and putting the app on the home screen.
// The service worker is public/sw.js, served next to index.html (under /app/ on the site).

function b64ToBytes(s: string) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Registers this device for the club's notifications. ask: show the browser's permission prompt if it hasn't been answered. */
export async function ensurePush(ask: boolean): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    const permission = ask && Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return false;
    const base = import.meta.env.BASE_URL;
    const [reg, key] = await Promise.all([navigator.serviceWorker.register(`${base}sw.js`, { scope: base }), supabase().rpc("push_public_key")]);
    if (key.error || !key.data) return false;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(String(key.data)) }));
    const json = sub.toJSON(), keys = json.keys || {};
    if (!sub.endpoint || !keys.p256dh || !keys.auth) return false;
    const r = await supabase().rpc("register_push_device", { p_endpoint: sub.endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_label: "Reavers app" });
    return !r.error;
  } catch { return false; }
}

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e as InstallPrompt; listeners.forEach(f => f()); });
  window.addEventListener("appinstalled", () => { deferred = null; listeners.forEach(f => f()); });
}
export const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** What installing looks like on this device: a button (Android, desktop Chrome/Edge), instructions (iPhone), or nothing. */
export function useInstall() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (standalone()) return { kind: "installed" as const };
  if (deferred) return { kind: "prompt" as const, install: async () => { const d = deferred; if (!d) return; await d.prompt(); await d.userChoice; deferred = null; bump(n => n + 1); } };
  if (isIOS()) return { kind: "ios" as const };
  return { kind: "none" as const };
}
