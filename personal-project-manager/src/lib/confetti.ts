import { getSettings } from '@/store/settings';

/**
 * A short confetti burst when a task is finished. Drawn on a throwaway canvas (no library), about
 * one second long, and skipped in Minimalistic Mode, with "reduce motion" on, or when turned off
 * in Settings.
 */

let lastPointer: { x: number; y: number } | null = null;
let listening = false;
let lastBurst = 0;

function trackPointer() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pointerdown', (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
  window.addEventListener('drop', (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
  window.addEventListener('keydown', () => (lastPointer = null), { capture: true, passive: true });
}
trackPointer();

export function celebrationsOn(): boolean {
  if (typeof window === 'undefined' || !getSettings().celebrate) return false;
  if (document.documentElement.getAttribute('data-minimalistic-mode') === 'true') return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

const COLORS = ['#6e56cf', '#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#ec4899', '#facc15'];

/** Burst from the last click or drop point (or the middle of the screen for keyboard actions). */
export function celebrate(): void {
  if (!celebrationsOn()) return;
  const now = performance.now();
  if (now - lastBurst < 400) return; // finishing several at once makes one burst, not a storm
  lastBurst = now;

  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.confetti = 'true';
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '9999' });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return void canvas.remove();
  ctx.scale(dpr, dpr);

  const origin = lastPointer ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const pieces = Array.from({ length: 90 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
    const speed = 5 + Math.random() * 7;
    return {
      x: origin.x,
      y: origin.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      round: Math.random() < 0.3,
    };
  });

  const start = performance.now();
  const DURATION = 1400;
  const frame = (t: number) => {
    const elapsed = t - start;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const fade = Math.max(0, 1 - elapsed / DURATION);
    for (const p of pieces) {
      p.vy += 0.25;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.spin;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (elapsed < DURATION) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
