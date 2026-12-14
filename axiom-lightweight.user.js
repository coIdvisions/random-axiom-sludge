// ==UserScript==
// @name         Axiom Lightweight (safe mode)
// @namespace    axiom-local
// @version      2.0.0
// @description  Lightweight visuals, long-task and memory diagnostics; never delays trading messages.
// @match        https://axiom.trade/*
// @match        https://*.axiom.trade/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(() => {
  'use strict';
  if (window.__axiomLiteInstalled) return;
  window.__axiomLiteInstalled = true;
  // Disable the previous Axiom Lag Fix userscript before enabling this one.
  // No networking hooks, dropped messages, global timer changes, or automatic reloads.
  const KEY = 'axiomLiteV2';
  const defaults = { effects: 1, panel: false };
  let prefs;
  try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { prefs = { ...defaults }; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
  const stats = { tasks: 0, totalMs: 0, worstMs: 0, worstDriftMs: 0, driftMs: 0, heapMB: null, growthMB: null, nodes: null };
  const stalls = [];
  const samples = [];
  window.__axiomLite = { version: '2.0.0', prefs, stats, stalls };
  const css = `
    html.axl-1 *:not(canvas):not(svg):not(svg *), html.axl-2 *:not(canvas):not(svg):not(svg *) {
      backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
      text-shadow: none !important; scroll-behavior: auto !important; }
    html.axl-2 *:not(canvas):not(svg):not(svg *) {
      box-shadow: none !important; transition-duration: 0s !important; transition-delay: 0s !important; }
    #axl-panel, #axl-open { z-index: 2147483647; position: fixed; left: 12px; color: #eef3fa;
      background: #171c26; border: 1px solid #64748b; font: 12px/1.5 system-ui, sans-serif; }
    #axl-panel { bottom: 12px; width: 270px; max-height: 65vh; overflow: auto; padding: 12px; border-radius: 10px; box-shadow: 0 8px 28px #0008; }
    #axl-open { bottom: 12px; border-radius: 8px; padding: 7px 10px; cursor: pointer; }
    #axl-panel button { background: #2f3d50; color: white; border: 1px solid #6b7b90; border-radius: 6px; padding: 5px 7px; margin: 5px 4px 0 0; cursor: pointer; }
    #axl-panel button:focus-visible, #axl-open:focus-visible { outline: 2px solid #8dbaff; }
    #axl-panel[hidden], #axl-open[hidden] { display: none !important; }
    #axl-panel .axl-note { color: #b5c0d0; margin-top: 5px; }
  `;
  function applyEffects() {
    const root = document.documentElement;
    if (!root) return;
    root.classList.toggle('axl-1', prefs.effects === 1);
    root.classList.toggle('axl-2', prefs.effects === 2);
  }
  function installStyle() {
    if (!document.documentElement) return;
    const style = document.createElement('style');
    style.textContent = css;
    document.documentElement.appendChild(style);
    applyEffects();
  }
  if (document.documentElement) installStyle();
  else document.addEventListener('DOMContentLoaded', installStyle, { once: true });
  try {
    if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          stats.tasks++;
          stats.totalMs += entry.duration;
          stats.worstMs = Math.max(stats.worstMs, entry.duration);
        }
      });
      observer.observe({ type: 'longtask', buffered: false });
    }
  } catch {}
  function init() {
    if (!document.body) return;
    const open = document.createElement('button');
    open.id = 'axl-open'; open.type = 'button'; open.textContent = '⚡ Lite';
    const panel = document.createElement('section');
    panel.id = 'axl-panel'; panel.setAttribute('aria-label', 'Axiom Lightweight controls');
    const heading = document.createElement('strong'); heading.textContent = 'Axiom Lightweight v2';
    const readout = document.createElement('div');
    const note = document.createElement('div'); note.className = 'axl-note';
    const effect = document.createElement('button'); effect.type = 'button';
    const labels = ['Normal', 'Reduced', 'Minimal'];
    const label = () => { effect.textContent = `Visuals: ${labels[prefs.effects] || labels[1]}`; };
    label();
    effect.onclick = () => { prefs.effects = ((Number(prefs.effects) || 0) + 1) % 3; applyEffects(); save(); label(); };
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy report';
    copy.onclick = async () => {
      stats.nodes = document.getElementsByTagName('*').length;
      const text = [
        'Axiom Lightweight v2 report',
        `Visuals: ${labels[prefs.effects] || 'Reduced'}`,
        `Long tasks: ${stats.tasks}; total ${Math.round(stats.totalMs)} ms; worst ${Math.round(stats.worstMs)} ms`,
        `Worst active-tab timer delay: ${Math.round(stats.worstDriftMs)} ms; stalls > 1s: ${stalls.length}`,
        `JS heap: ${stats.heapMB ?? 'unavailable'} MB; 10-minute change: ${stats.growthMB ?? 'unavailable'} MB`,
        `DOM elements: ${stats.nodes ?? 'unavailable'}`,
        `Recent stalls: ${stalls.slice(-8).map(x => `${x.time} (${x.delayMs} ms)`).join(', ') || 'none'}`
      ].join('\n');
      try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; }
      catch { console.info(text); copy.textContent = 'See console'; }
      setTimeout(() => { copy.textContent = 'Copy report'; }, 1600);
    };
    const hide = document.createElement('button'); hide.type = 'button'; hide.textContent = 'Hide';
    const toggle = show => { panel.hidden = !show; open.hidden = show; prefs.panel = show; save(); };
    open.onclick = () => toggle(true); hide.onclick = () => toggle(false);
    panel.append(heading, readout, note, effect, copy, hide);
    document.body.append(open, panel); toggle(!!prefs.panel);
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      const drift = Math.max(0, now - last - 2000); last = now;
      if (document.hidden) return;
      stats.driftMs = Math.round(drift);
      stats.worstDriftMs = Math.max(stats.worstDriftMs, drift);
      if (drift > 1000) {
        stalls.push({ time: new Date().toLocaleTimeString(), delayMs: Math.round(drift) });
        if (stalls.length > 25) stalls.shift();
      }
      if (performance.memory?.usedJSHeapSize) {
        const heap = Math.round(performance.memory.usedJSHeapSize / 1048576);
        stats.heapMB = heap;
        samples.push([now, heap]);
        while (samples.length > 1 && samples[1][0] < now - 600000) samples.shift();
        stats.growthMB = samples.length > 1 ? heap - samples[0][1] : 0;
      }
      if (panel.hidden) return;
      readout.textContent = `Long tasks: ${stats.tasks} · worst: ${Math.round(stats.worstMs)} ms · latest delay: ${stats.driftMs} ms · stalls: ${stalls.length} · heap: ${stats.heapMB ?? 'n/a'} MB · elements: ${stats.nodes ?? 'run report'}`;
      const warnings = [];
      if (stats.heapMB > 1500) warnings.push('High JS heap');
      if (stats.growthMB > 300) warnings.push('Growing JS heap');
      if (stats.nodes > 60000) warnings.push('Large DOM');
      note.textContent = warnings.length ? warnings.join(' · ') : 'No threshold warning. Use the report after a slowdown.';
    }, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
