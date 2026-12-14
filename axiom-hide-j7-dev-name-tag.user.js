// ==UserScript==
// @name         Axiom — Hide J7 Dev Name Tag
// @namespace    axiom-hide-tags
// @version      6.0.0
// @description  Hides the J7 extension's dev-name badge (.j7-you-badge) on Axiom cards.
// @match        https://axiom.trade/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const css = `
    .j7-you-badge { display: none !important; }
  `;

  const style = document.createElement('style');
  style.id = 'ax-hide-j7-badge';
  style.textContent = css;

  const root = document.head || document.documentElement;
  root.appendChild(style);

  // Re-attach if the page ever wipes the head
  new MutationObserver(() => {
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
