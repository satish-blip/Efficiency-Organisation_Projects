/**
 * Minimalistic Mode head script, kept apart from minimalMode.tsx so server components (Next.js layout) can import it:
 * that file is marked 'use client', and a client module's exports cannot be read on the server.
 */
/** Inline <head> script: applies the saved mode (or ?minimal=1 / ?minimal=0) before first paint. */
export const MINIMAL_HEAD_SCRIPT =
  "try{var m=/[?&]minimal=(1|0|true|false|on|off)\\b/.exec(location.search),v=m?/^(1|true|on)$/.test(m[1]):localStorage.getItem('eo-minimal')==='1';" +
  "if(m){if(v)localStorage.setItem('eo-minimal','1');else localStorage.removeItem('eo-minimal')}" +
  "if(v)document.documentElement.setAttribute('data-minimalistic-mode','true')}catch(e){}";
