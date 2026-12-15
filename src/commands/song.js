/**
 * ANGELA V1 — /song — البحث عن أغنية في يوتيوب وإرسالها كملف صوتي كامل
 * الاستعمال:  /song <اسم الأغنية>        مثال:  /song cheb khaled aicha
 * يحتاج وجود yt-dlp و ffmpeg على السيرفر (يُضافان في nixpacks.toml).
 * Copyright © 2027 ZIKO
 */
"use strict";

const { spawn } = require("child_process");
const fs   = require("fs");
const os   = require("os");
const path = require("path");

const MAX_MINUTES  = 15;            // أطول أغنية مسموحة (دقائق)
const MAX_MB       = 24;            // أقصى حجم للملف (حد مسنجر ~25MB)
const TIMEOUT_MS   = 4 * 60 * 1000; // أقصى مدة للتحميل
const TMP_DIR      = path.join(os.tmpdir(), "angela-song");
const COOKIES_FILE = process.env.YTDLP_COOKIES || path.join(process.cwd(), "yt-cookies.txt"); // اختياري

let busy = false;                   // أغنية واحدة في كل مرة (حماية ذاكرة السيرفر)

function runYtDlp(query) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(TMP_DIR, { recursive: true });
    const args = [
      `ytsearch1:${query}`,
      "--no-playlist",
      "-x", "--audio-format", "mp3", "--audio-quality", "5",
      "--match-filter", `duration<=${MAX_MINUTES * 60}`,
      "--max-filesize", `${MAX_MB}M`,
      "--no-simulate", "--no-warnings", "--no-progress",
      "-o", path.join(TMP_DIR, "%(id)s.%(ext)s"),
      "--print", "title",
      "--print", "after_move:filepath",
    ];
    if (fs.existsSync(COOKIES_FILE)) args.push("--cookies", COOKIES_FILE);

    const child = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("انتهت مهلة التحميل")); }, TIMEOUT_MS);
    child.stdout.on("data", d => out += d);
    child.stderr.on("data", d => err += d);
    child.on("error", e => { clearTimeout(timer); reject(e.code === "ENOENT" ? new Error("yt-dlp غير مثبّت على السيرفر") : e); });
    child.on("close", code => {
      clearTimeout(timer);
      const lines = out.split("\n").map(s => s.trim()).filter(Boolean);
      const file  = lines.length ? lines[lines.length - 1] : "";
      const title = lines.length > 1 ? lines[0] : "";
      if (code === 0 && file && fs.existsSync(file)) return resolve({ title: title || path.basename(file, ".mp3"), file });
      const msg = err.split("\n").filter(Boolean).pop() || "";
      if (code === 0 && !file) return reject(new Error("لم أجد أغنية مناسبة (قد تكون أطول من " + MAX_MINUTES + " دقيقة)"));
      reject(new Error(msg || `yt-dlp انتهى بالكود ${code}`));
    });
  });
}

const sendAudio = (api, body, file, tid, replyTo) => new Promise((resolve, reject) => {
  const stream  = fs.createReadStream(file);
  stream.on("error", () => {});          // لا نُسقط البوت إذا حُذف الملف مبكراً
  const payload = { body, attachment: stream };
  const cb = (e, info) => e ? reject(e) : resolve(info);
  try {
    const r = replyTo ? api.sendMessage(payload, tid, cb, replyTo) : api.sendMessage(payload, tid, cb);
    if (r && typeof r.then === "function") r.then(resolve, reject);
  } catch (e) { reject(e); }
});

module.exports = {
  config: {
    name: "song", aliases: ["اغنية", "أغنية", "اغنيه"], version: "1.0", author: "ZIKO",
    countDown: 10, role: 2, category: "media",
    description: "البحث عن أغنية في يوتيوب وإرسالها كملف صوتي",
    guide: { en: "{pn} <اسم الأغنية>" }
  },

  onStart: async function({ api, event, args, message, prefix }) {
    const query = args.join(" ").trim();
    if (!query) return message.reply(`🎵 الاستعمال:\n${prefix || "/"}song اسم الأغنية\nمثال: ${prefix || "/"}song cheb khaled aicha`);
    if (busy)   return message.reply("⏳ أحمّل أغنية الآن، انتظر حتى تنتهي.");

    busy = true;
    let statusID = null;
    try {
      const st = await message.reply(`🔎 أبحث عن: ${query}`).catch(() => null);
      statusID = st?.messageID || null;

      const { title, file } = await runYtDlp(query);
      try {
        await sendAudio(api, `🎵 ${title}`, file, event.threadID, event.messageID);
      } finally {
        fs.unlink(file, () => {});
      }
    } catch (e) {
      global.log?.error?.("SONG", e.message);
      await message.reply(`❌ تعذّر إرسال الأغنية: ${e.message}`).catch(() => {});
    } finally {
      busy = false;
      if (statusID) { try { api.unsendMessage(statusID); } catch (_) {} }
    }
  }
};
module.exports._test = { runYtDlp };
