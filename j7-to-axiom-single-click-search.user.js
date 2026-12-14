// ==UserScript==
// @name         J7 to Axiom Single-Click Search
// @namespace    http://tampermonkey.net/
// @version      4.1
// @description  Click a word in J7 to type it into the header search of your already-open Axiom tab.
// @match        https://j7tracker.io/*
// @match        https://*.j7tracker.io/*
// @match        https://axiom.trade/*
// @match        https://*.axiom.trade/*
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const KEY = 'j7_to_axiom_search';
    const DEBUG = false;        // true = show small toasts for troubleshooting
    const FLASH_OPACITY = 0.06; // highlight strength on J7: 0 = off, 0.06 = very faint, 0.15 = visible

    function toast(msg) {
        if (!DEBUG) return;
        console.log('[J7→Axiom]', msg);
        const t = document.createElement('div');
        t.textContent = msg;
        t.style.cssText = 'position:fixed;bottom:16px;right:16px;background:#222;color:#fff;padding:8px 12px;border-radius:6px;font:12px sans-serif;z-index:2147483647;pointer-events:none;';
        document.documentElement.appendChild(t);
        setTimeout(() => t.remove(), 1800);
    }

    // ================= AXIOM SIDE =================
    if (location.hostname.endsWith('axiom.trade')) {
        const setNativeValue = (input, value) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        };

        const isVisible = (el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        };

        // Is this input inside a floating overlay (the search popup)?
        const inOverlay = (el) => {
            let n = el;
            while (n && n !== document.body) {
                if (n.getAttribute && n.getAttribute('role') === 'dialog') return true;
                if (getComputedStyle(n).position === 'fixed') return true;
                n = n.parentElement;
            }
            return false;
        };

        const visibleInputs = () => [...document.querySelectorAll('input')].filter(isVisible);

        GM_addValueChangeListener(KEY, (name, oldVal, newVal, remote) => {
            if (!remote || !newVal || !newVal.word) return;
            const word = newVal.word;
            toast('Received: ' + word);

            // If the overhead search is already open, reuse it
            const alreadyOpen = visibleInputs().find(inOverlay);
            const baseline = new Set(visibleInputs());

            if (!alreadyOpen) {
                const btn = [...document.querySelectorAll('button[aria-label="Search"]')].find(isVisible);
                if (btn) btn.click();
                else toast('Search button not found');
            }

            const started = Date.now();
            const timer = setInterval(() => {
                const input = alreadyOpen
                    || visibleInputs().find(i => !baseline.has(i))   // newly appeared input = the popup
                    || visibleInputs().find(inOverlay);
                if (input) {
                    clearInterval(timer);
                    input.focus();
                    setNativeValue(input, word);
                    toast('Typed: ' + word);
                } else if (Date.now() - started > 2500) {
                    clearInterval(timer);
                    toast('Overhead search input not found');
                }
            }, 50);
        });
        return;
    }

    // ================= J7 SIDE =================
    const flashBox = document.createElement('div');
    flashBox.style.cssText = `
        position: fixed; pointer-events: none;
        background: rgba(255,255,255,${FLASH_OPACITY});
        border-radius: 3px; z-index: 2147483647;
        transition: opacity 0.25s ease; opacity: 0;
    `;
    document.documentElement.appendChild(flashBox);

    const EXCLUDE = [
        'input', 'textarea', 'select', '[contenteditable="true"]',
        '[role="dialog"]', '[role="menu"]', '[role="menuitem"]',
        '[class*="setting" i]', '[class*="modal" i]', '[class*="dropdown" i]',
        'nav', 'header', 'footer'
    ].join(',');

    const INCLUDE = []; // optional: e.g. ['[class*="tweet" i]']

    const wordChar = /[\w$]/;

    function caretRange(x, y) {
        if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
        if (document.caretPositionFromPoint) {
            const p = document.caretPositionFromPoint(x, y);
            if (!p) return null;
            const r = document.createRange();
            r.setStart(p.offsetNode, p.offset);
            r.setEnd(p.offsetNode, p.offset);
            return r;
        }
        return null;
    }

    document.addEventListener('mouseup', (e) => {
        if (e.button !== 0) return;

        const sel = window.getSelection();
        if (sel && sel.toString().trim().length > 0) return;

        const el = e.target;
        if (!(el instanceof Element)) return;
        if (el.closest(EXCLUDE)) { toast('Blocked: excluded area'); return; }
        if (INCLUDE.length && !el.closest(INCLUDE.join(','))) { toast('Blocked: not in tweet area'); return; }

        const range = caretRange(e.clientX, e.clientY);
        if (!range || range.startContainer.nodeType !== Node.TEXT_NODE) { toast('No text under click'); return; }

        const node = range.startContainer;
        const text = node.textContent;
        let start = range.startOffset, end = range.startOffset;
        while (start > 0 && wordChar.test(text[start - 1])) start--;
        while (end < text.length && wordChar.test(text[end])) end++;

        const word = text.slice(start, end);
        if (word.length < 2) { toast('No word found'); return; }

        const wr = document.createRange();
        wr.setStart(node, start);
        wr.setEnd(node, end);
        const rect = wr.getBoundingClientRect();
        if (e.clientX < rect.left - 2 || e.clientX > rect.right + 2 ||
            e.clientY < rect.top - 2 || e.clientY > rect.bottom + 2) { toast('Click missed the word'); return; }

        if (FLASH_OPACITY > 0) {
            flashBox.style.left = rect.left + 'px';
            flashBox.style.top = rect.top + 'px';
            flashBox.style.width = rect.width + 'px';
            flashBox.style.height = rect.height + 'px';
            flashBox.style.opacity = '1';
            setTimeout(() => { flashBox.style.opacity = '0'; }, 250);
        }

        GM_setValue(KEY, { word, t: Date.now() });
        toast('Sent: ' + word);
    }, true);
})();
