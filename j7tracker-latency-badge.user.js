// ==UserScript==
// @name         J7Tracker Latency Badge (v2.2 - Once Per Card)
// @namespace    http://tampermonkey.net/
// @version      2.2
// @description  Displays a latency badge once on every tweet card in J7Tracker
// @match        https://j7tracker.io/*
// @match        https://*.j7tracker.io/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const TWITTER_EPOCH = 1288834974657n;
  const pageLoadTime = Date.now();

  const wsArrivalMap = new Map();
  const serverIngestMap = new Map();
  const processedCards = new WeakSet();

  let estimatedClockOffsetMs = 0;

  function getTweetCreatedMs(tweetIdStr) {
    try {
      const id = BigInt(tweetIdStr);
      if (id < 100000000000000000n) return null;
      return Number((id >> 22n) + TWITTER_EPOCH);
    } catch {
      return null;
    }
  }

  function extractTweetDataFromPayload(obj, arrivalNow) {
    if (!obj || typeof obj !== 'object') return;

    const possibleId = obj.id_str || obj.tweet_id || obj.tweetId || obj.id;
    if (typeof possibleId === 'string' && /^\d{17,20}$/.test(possibleId)) {
      if (!wsArrivalMap.has(possibleId)) {
        wsArrivalMap.set(possibleId, arrivalNow);

        const serverTs = obj.timestamp || obj.createdAtMs || obj.receivedAt || obj.ts;
        if (typeof serverTs === 'number' && serverTs > 1700000000000) {
          serverIngestMap.set(possibleId, serverTs);
        }
      }
    }

    if (Array.isArray(obj)) {
      for (const item of obj) extractTweetDataFromPayload(item, arrivalNow);
    } else {
      for (const key of Object.keys(obj)) {
        extractTweetDataFromPayload(obj[key], arrivalNow);
      }
    }
  }

  const OrigWebSocket = window.WebSocket;
  window.WebSocket = function (...args) {
    const ws = new OrigWebSocket(...args);
    ws.addEventListener('message', (event) => {
      const arrivalNow = Date.now();
      if (typeof event.data === 'string') {
        const idMatches = event.data.match(/\b\d{18,20}\b/g);
        if (idMatches) {
          for (const id of idMatches) {
            if (!wsArrivalMap.has(id)) {
              wsArrivalMap.set(id, arrivalNow);
            }
          }
        }
        try {
          const parsed = JSON.parse(event.data);
          extractTweetDataFromPayload(parsed, arrivalNow);
        } catch {
          // Non-JSON frame
        }
      }
    });
    return ws;
  };
  window.WebSocket.prototype = OrigWebSocket.prototype;

  function findCardContainer(el) {
    if (!el) return null;
    return (
      el.closest('[class*="tweet"], [class*="post"], [class*="card"], [class*="item"], article, [role="article"]') ||
      el.parentElement?.parentElement?.parentElement ||
      el.parentElement
    );
  }

  function findHeaderAnchor(card, fallbackLink) {
    if (card) {
      const candidates = card.querySelectorAll('span, a, time');
      for (const el of candidates) {
        if (el.closest('.j7-latency-badge')) continue;
        const txt = el.textContent.trim();
        if (/^\d+[smh]$/.test(txt) && el.parentElement) {
          return el.parentElement;
        }
      }
    }
    return fallbackLink ? fallbackLink.parentElement : null;
  }

  function injectIntoCard(card) {
    if (!card || processedCards.has(card)) return;
    if (card.querySelector('.j7-latency-badge')) {
      processedCards.add(card);
      return;
    }

    // Grab the first /status/<id> link belonging to this card
    const statusLinks = card.querySelectorAll('a[href*="/status/"]');
    let tweetId = null;
    let primaryLink = null;

    for (const link of statusLinks) {
      const m = link.href.match(/\/status\/(\d{17,20})/);
      if (m) {
        tweetId = m[1];
        primaryLink = link;
        break;
      }
    }

    if (!tweetId) return;

    const createdMs = getTweetCreatedMs(tweetId);
    if (!createdMs) return;

    const domRenderNow = Date.now();
    if (createdMs < pageLoadTime - 5000) {
      processedCards.add(card);
      return;
    }

    const anchor = findHeaderAnchor(card, primaryLink);
    if (!anchor) return;

    // Mark card as done BEFORE appending so nothing else can double-inject
    processedCards.add(card);

    const wsArrival = wsArrivalMap.get(tweetId) || domRenderNow;
    const rawTotal = wsArrival - createdMs;

    if (rawTotal + estimatedClockOffsetMs < 25) {
      estimatedClockOffsetMs = 80 - rawTotal;
    }

    const totalLatency = Math.round(rawTotal + estimatedClockOffsetMs);

    const serverTs = serverIngestMap.get(tweetId);
    const secondMetric = serverTs
      ? Math.max(1, Math.round(wsArrival - serverTs))
      : Math.max(1, Math.round(domRenderNow - wsArrival));

    const badge = document.createElement('span');
    badge.className = 'j7-latency-badge';
    badge.textContent = ` · ${totalLatency}ms (+${secondMetric}ms)`;
    badge.style.cssText = `
      color: #a855f7;
      font-size: 12px;
      font-weight: 500;
      margin-left: 4px;
      white-space: nowrap;
      display: inline-block;
    `;

    anchor.appendChild(badge);

    if (wsArrivalMap.size > 500) {
      const firstKey = wsArrivalMap.keys().next().value;
      wsArrivalMap.delete(firstKey);
      serverIngestMap.delete(firstKey);
    }
  }

  function scanNode(node) {
    if (!node || node.nodeType !== 1) return;

    if (node.matches && node.matches('a[href*="/status/"]')) {
      injectIntoCard(findCardContainer(node));
      return;
    }

    const links = node.querySelectorAll ? node.querySelectorAll('a[href*="/status/"]') : [];
    for (const link of links) {
      const card = findCardContainer(link);
      if (card) injectIntoCard(card);
    }
  }

  function startObserver() {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          scanNode(node);
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) {
    startObserver();
  } else {
    window.addEventListener('DOMContentLoaded', startObserver);
  }
})();
