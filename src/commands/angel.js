/**
 * ANGELA V1 — /angel — رد تلقائي على رسائل الناس بفاصل عشوائي
 * الاستعمال:
 *   /angel <الرسالة> <ثوانٍ> <ثوانٍ> ...     مثال:  /angel ziko 90 100 200
 *   /angel <الرسالة> <ثوانٍ> ... leave        (يغادر المجموعة بعد 16 دقيقة صمت)
 *   /angel off                                 إيقاف الجلسة في هذه المجموعة
 * العمل: عندما تصل رسالة من شخص (غير البوت)، ينتظر البوت فاصلاً عشوائياً من القائمة
 *        ثم يردّ على آخر رسالة بالنص المحفوظ. وإن مرّت 16 دقيقة بلا رسائل يرسل
 *        الرسالة الختامية (ويغادر إن كان خيار leave مفعلاً).
 * Copyright © 2027 ZIKO
 */
"use strict";

const IDLE_TIMEOUT_MS = 16 * 60 * 1000;
const MIN_SEC         = 10;       // أقل فاصل مسموح (حماية للحساب)
const MAX_SEC         = 3600;
const SHOW_INTERVAL   = true;     // true = يضيف سطر "الفاصل الزمني" تحت الرسالة، false = الرسالة فقط
const FINAL_MESSAGE   = "تم تطريشك بفارق 16 دقيقة من ر. بمك زيكو المرة القادمة لا تحددا زعيمك 🤣🤣🤣";

const sessions = global._angelSessions || (global._angelSessions = new Map());

const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function clearTimers(s) {
  if (s.idleTimer)  { clearTimeout(s.idleTimer);  s.idleTimer  = null; }
  if (s.delayTimer) { clearTimeout(s.delayTimer); s.delayTimer = null; }
}

function stop(tid, reason = "stopped") {
  const s = sessions.get(tid);
  if (!s) return false;
  s.active = false;
  clearTimers(s);
  sessions.delete(tid);
  global.log?.info?.("ANGEL", `انتهت الجلسة ${tid} (${reason})`);
  return true;
}

// إرسال: رد على الرسالة، وإن فشل يُرسل عادياً
function send(api, text, tid, replyTo) {
  const once = to => new Promise(resolve => {
    let fin = false;
    const done = err => { if (fin) return; fin = true; if (err) global.log?.error?.("ANGEL", String(err?.error || err?.message || err)); resolve(!err); };
    try {
      const r = to ? api.sendMessage(text, tid, done, to) : api.sendMessage(text, tid, done);
      if (r && typeof r.then === "function") r.then(() => done(), done);
    } catch (e) { done(e); }
  });
  return once(replyTo).then(ok => (ok || !replyTo) ? ok : once(null));
}

function scheduleIdle(s) {
  if (s.idleTimer) clearTimeout(s.idleTimer);
  s.idleTimer = setTimeout(async () => {
    if (!s.active) return;
    const { api, threadID } = s;
    stop(threadID, "idle");
    await send(api, FINAL_MESSAGE, threadID);
    if (s.leave) {
      try { await api.removeUserFromGroup(String(global.GoatBot?.botID || api.getCurrentUserID()), threadID); }
      catch (e) { global.log?.error?.("ANGEL", "leave: " + (e?.message || e)); }
    }
  }, IDLE_TIMEOUT_MS);
}

// رسالة بشرية وصلت
function onHumanMessage({ threadID, senderID, messageID, body }) {
  const s = sessions.get(String(threadID));
  if (!s || !s.active) return;
  if (!senderID || String(senderID) === String(global.GoatBot?.botID)) return;

  // تجاهل الأوامر (تبدأ بالبادئة) ورسالة angel نفسها
  const text   = String(body || "").trim();
  const prefix = String(global.GoatBot?.config?.prefix ?? "/");
  if (prefix && text.toLowerCase().startsWith(prefix.toLowerCase())) return;
  if (/^angel(\s|$)/i.test(text)) return;

  s.latest = { messageID: messageID ? String(messageID) : null };
  scheduleIdle(s);                       // وصلت رسالة: نعيد عدّاد الصمت

  if (s.delayTimer || s.busy) return;    // هناك رد في الانتظار، يكفي الرد على آخر رسالة
  const sec = pick(s.intervals);
  s.delayTimer = setTimeout(async () => {
    s.delayTimer = null;
    if (!s.active || !s.latest) return;
    const target = s.latest.messageID;
    s.latest = null;
    s.busy = true;
    const out = SHOW_INTERVAL ? `${s.messageText}\n⏱ الفاصل الزمني: ${sec} ثانية` : s.messageText;
    try { await send(s.api, out, s.threadID, target); } finally { s.busy = false; }
  }, sec * 1000);
}

// تسجيل المراقب مرة واحدة (يبقى حتى مع إعادة تحميل الأمر)
global._angelOnMessage = onHumanMessage;
if (!global._angelListenerRegistered) {
  global._angelListenerRegistered = true;
  if (!global._msgListeners) global._msgListeners = [];
  global._msgListeners.push(ev => { try { global._angelOnMessage?.(ev); } catch (_) {} });
}

module.exports = {
  config: {
    name: "angel", aliases: ["انجل"], version: "2.0", author: "ZIKO",
    countDown: 3, role: 3, category: "admin",
    description: "رد تلقائي على رسائل الناس بفاصل عشوائي (/angel <الرسالة> <ثوانٍ...> | /angel off)",
    guide: { en: "{pn} <message> <sec> <sec> ...  |  {pn} off" }
  },

  onStart: async function({ api, event, args, message }) {
    const tid = String(event.threadID);
    const reply = m => message.reply(m);

    if (!args.length) {
      return reply("الاستخدام:\n/angel ziko 90 100 200\nمع المغادرة بعد الصمت:\n/angel ziko 90 100 leave\nللإيقاف:\n/angel off");
    }
    if (["off", "stop", "ايقاف", "إيقاف"].includes(args[0].toLowerCase()) && args.length === 1) {
      return reply(stop(tid, "manual") ? "⏹ تم إيقاف angel في هذه المجموعة." : "ℹ️ لا توجد جلسة angel هنا.");
    }

    // التحليل: الكلمات أولاً = الرسالة، الأرقام في الآخر = الفواصل، وكلمة leave اختيارية في النهاية
    const parts = [...args];
    let leave = false;
    if (parts.length && parts[parts.length - 1].toLowerCase() === "leave") { leave = true; parts.pop(); }
    const nums = [];
    while (parts.length > 1 && /^\d+$/.test(parts[parts.length - 1])) nums.unshift(parseInt(parts.pop(), 10));
    const messageText = parts.join(" ").trim();

    if (!messageText || !nums.length)
      return reply("❌ اكتب الرسالة ثم فاصلاً واحداً على الأقل بالثواني.\nمثال: /angel ziko 90 100 200");
    if (nums.some(n => n < MIN_SEC || n > MAX_SEC))
      return reply(`❌ كل فاصل يجب أن يكون بين ${MIN_SEC} و${MAX_SEC} ثانية.`);

    stop(tid, "restart");
    const s = {
      api, threadID: tid, messageText, intervals: nums, leave,
      active: true, busy: false, latest: null, idleTimer: null, delayTimer: null
    };
    sessions.set(tid, s);
    scheduleIdle(s);

    return reply(
      `✅ تم تشغيل angel في هذه المجموعة\n` +
      `✉️ الرسالة: ${messageText}\n` +
      `⏱ الفواصل (ثانية): ${nums.join(" / ")}\n` +
      `🚪 المغادرة بعد 16 دقيقة صمت: ${leave ? "نعم" : "لا"}`
    );
  }
};
