import { useEffect, useState } from 'react';
import { api } from './api.js';

// Taymer holati butun ilova bo'ylab: bir joyda o'zgarsa, hamma ekran yangilanadi
let current = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(current));

export async function refreshTimer() {
  try {
    current = (await api('time/timer')).timer;
  } catch {
    current = null;
  }
  emit();
  return current;
}

export async function startTimer(taskId) {
  const r = await api('time/timer', { method: 'POST', body: { task_id: taskId } });
  current = r.timer;
  emit();
  window.dispatchEvent(new Event('lifeos:changed'));
  return r;
}

export async function stopTimer() {
  const r = await api('time/timer', { method: 'DELETE' });
  current = null;
  emit();
  window.dispatchEvent(new Event('lifeos:changed'));
  return r;
}

export function useTimer() {
  const [timer, setTimer] = useState(current);
  useEffect(() => {
    listeners.add(setTimer);
    return () => listeners.delete(setTimer);
  }, []);
  return timer;
}

/** Har soniyada yangilanadigan o'tgan vaqt, "mm:ss" yoki "h:mm:ss" */
export function useElapsed(startedAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return '';
  const s = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
