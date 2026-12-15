/**
 * ANGELA V1 — Custom HTTP Poller (fallback for MQTT)
 * Copyright © 2027 ZIKO
 */
"use strict";

let _active = false;
let _timer  = null;
let _inFlight = false;
let _consecutiveErrors = 0;
let _lastErrorMsg = "";

function stopPoller() {
  _active = false;
  _inFlight = false;
  _consecutiveErrors = 0;
  _lastErrorMsg = "";
  if (_timer) {
    clearTimeout(_timer);
    _timer = null;
  }
}

function fetchThreadListSafe(api, limit = 3, folders = ["INBOX"], timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (!api || typeof api.getThreadList !== "function") {
      return resolve([]);
    }

    let settled = false;
    const guard = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("getThreadList timeout"));
      }
    }, timeoutMs);

    try {
      api.getThreadList(limit, null, folders, (err, data) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);

        if (err) {
          return reject(err instanceof Error ? err : new Error(String(err?.error || err?.message || err)));
        }
        resolve(Array.isArray(data) ? data : []);
      });
    } catch (e) {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      reject(e instanceof Error ? e : new Error(String(e?.message || e)));
    }
  });
}

function startPoller(api, handlerFn, intervalMs = 6000) {
  stopPoller();
  _active = true;

  const baseInterval = Math.max(Number(intervalMs) || 6000, 3000);
  global.log?.info?.("POLLER", `Custom HTTP Poller — interval ${baseInterval}ms`);

  let lastSeen = "";

  const scheduleNext = (delayMs) => {
    if (!_active) return;
    if (_timer) clearTimeout(_timer);
    _timer = setTimeout(poll, delayMs);
  };

  async function poll() {
    if (!_active) return;
    if (_inFlight) {
      scheduleNext(baseInterval);
      return;
    }

    _inFlight = true;
    try {
      const threads = await fetchThreadListSafe(api, 3, ["INBOX"], 15000);
      const ids = threads
        .map(t => (t && t.threadID !== undefined && t.threadID !== null ? String(t.threadID) : ""))
        .filter(Boolean);

      const key = JSON.stringify(ids);
      if (key !== lastSeen) {
        lastSeen = key;
        global.lastMqttActivity = Date.now();
      }

      if (_consecutiveErrors > 0) {
        global.log?.info?.("POLLER", `تمت استعادة getThreadList بعد ${_consecutiveErrors} محاولة فاشلة`);
      }
      _consecutiveErrors = 0;
      _lastErrorMsg = "";

      scheduleNext(baseInterval);
    } catch (e) {
      _consecutiveErrors += 1;
      const errMsg = String(e?.message || e || "Unknown poller error");

      // طباعة الخطأ مرة واحدة فقط عند تغيره أو كل 10 محاولات فاشلة لتجنب إغراق اللوق
      if (errMsg !== _lastErrorMsg || _consecutiveErrors % 10 === 1) {
        _lastErrorMsg = errMsg;
        global.log?.warn?.("POLLER", `${errMsg} (محاولة ${_consecutiveErrors})`);
      }

      const backoffMs = Math.min(baseInterval * Math.pow(1.5, Math.min(_consecutiveErrors, 6)), 60000);
      scheduleNext(backoffMs);
    } finally {
      _inFlight = false;
    }
  }

  poll().catch(() => {});
}

module.exports = { startPoller, stopPoller, fetchThreadListSafe };
