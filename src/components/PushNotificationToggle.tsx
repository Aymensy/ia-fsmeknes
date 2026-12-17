"use client";

import React, { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Loader2 } from "lucide-react";
import { getDeviceId } from "@/lib/fingerprint";
import { useOnlineStatus } from "@/lib/use-online-status";

const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationToggle() {
  const [isMounted, setIsMounted] = useState(false);
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    setIsMounted(true);

    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      !VAPID_PUBLIC_KEY
    ) {
      setSupported(false);
      return;
    }

    setSupported(true);
    setDenied(Notification.permission === "denied");

    navigator.serviceWorker
      .getRegistration("/")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setSubscribed(true);
      })
      .catch(() => {
        // Ignore silent status read failures
      });
  }, []);

  if (!isMounted || !supported) {
    return null;
  }

  async function handleToggle() {
    if (busy || denied) return;
    setBusy(true);
    try {
      let reg = await navigator.serviceWorker.getRegistration("/");
      if (!reg) {
        reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      }
      const readyReg = await navigator.serviceWorker.ready;
      const activeReg = readyReg || reg;

      const existing = await activeReg.pushManager.getSubscription();
      if (existing) {
        const deviceId = await getDeviceId();
        await fetch("/api/notifications/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: existing.endpoint,
            device_id: deviceId,
          }),
        });
        await existing.unsubscribe();
        setSubscribed(false);
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDenied(permission === "denied");
        return;
      }

      const sub = await activeReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        return;
      }

      const deviceId = await getDeviceId();
      const res = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: {
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth,
          },
          device_id: deviceId,
        }),
      });

      if (res.ok) {
        setSubscribed(true);
      }
    } catch {
      // Ignore transient permission / browser failures
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy || denied || !isOnline}
      onClick={handleToggle}
      title={
        !isOnline
          ? "Connexion requise"
          : denied
          ? "Notifications bloquées dans les paramètres du navigateur"
          : subscribed
          ? "Désactiver les alertes push"
          : "Recevoir une alerte push lors d'une nouvelle annonce"
      }
      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
        denied
          ? "cursor-not-allowed border-grid-line bg-paper text-slate-meta"
          : subscribed
          ? "border-blueprint bg-blueprint text-white hover:bg-blueprint-hover"
          : "border-blueprint/40 bg-blueprint-tint text-blueprint hover:border-blueprint hover:bg-blueprint hover:text-white"
      }`}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : denied ? (
        <BellOff className="h-3.5 w-3.5" />
      ) : subscribed ? (
        <BellRing className="h-3.5 w-3.5" />
      ) : (
        <Bell className="h-3.5 w-3.5" />
      )}
      <span>
        {denied
          ? "Notifications bloquées"
          : subscribed
          ? "Notifications actives"
          : "Activer les notifications"}
      </span>
    </button>
  );
}
