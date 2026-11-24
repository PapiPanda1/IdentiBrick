// Mecabricks account connection.
// Mecabricks has no public API we could verify, so "connecting" means signing in on mecabricks.com itself:
//  - Windows (Electron): an in-app window with its own persistent session, so you stay signed in.
//  - Android: a Chrome Custom Tab (uses the browser's own saved sign-in); the app can't see that session,
//    so the "connected" state is just a flag you set after signing in.
// Passwords are never typed into or stored by BrickPull.
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

const HOME = 'https://www.mecabricks.com/';
const FLAG = 'mecaConnected';
const desktop = () => (typeof window !== 'undefined' ? window.brickpull?.mecabricks : null);

const flag = {
  get: () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } },
  set: (v) => { try { v ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch { /* storage unavailable */ } },
};

export const platform = () => (desktop() ? 'desktop' : Capacitor.isNativePlatform() ? 'android' : 'web');

/** { connected: bool, detail: string } */
export async function getStatus() {
  const d = desktop();
  if (d) {
    const s = await d.status();
    return { connected: s.hasSession, detail: s.hasSession ? 'Signed-in session stored on this PC.' : 'Not connected.' };
  }
  const on = flag.get();
  return { connected: on, detail: on ? 'Marked as connected (signed in via your browser).' : 'Not connected.' };
}

export async function connect() {
  const d = desktop();
  if (d) return d.connect();
  if (Capacitor.isNativePlatform()) return Browser.open({ url: HOME });
  window.open(HOME, '_blank', 'noopener');
}

/** Android/web only: user confirms they've signed in. */
export function markConnected(v = true) { flag.set(v); }

export async function disconnect() {
  const d = desktop();
  if (d) await d.disconnect();
  flag.set(false);
}

/** Open a Mecabricks page (in the signed-in window on desktop). */
export async function openPage(url = HOME) {
  const d = desktop();
  if (d) return d.open(url);
  if (Capacitor.isNativePlatform()) return Browser.open({ url });
  window.open(url, '_blank', 'noopener');
}
