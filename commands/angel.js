const config = require('../../config.json');
const { emitLog } = require('../../dashboard/server');

// تخزين الجلسات النشطة حسب معرف المجموعة (threadID) لمنع تكرار الجلسات
const activeAngelSessions = new Map();

// مدة الخمول قبل الإنهاء: 16 دقيقة = 960,000 مللي ثانية
const IDLE_TIMEOUT_MS = 16 * 60 * 1000;

// الرسالة الختامية عند مرور 16 دقيقة دون رسائل بشرية جديدة
const FINAL_MESSAGE = 'تم تطريشك بفارق 16 دقيقة من ر. بمك زيكو المرة القادمة لا تحددا زعيمك 🤣🤣🤣';

function pickRandomInterval(intervals) {
    const idx = Math.floor(Math.random() * intervals.length);
    return intervals[idx];
}

function clearSessionTimers(session) {
    if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
    }
    if (session.delayTimer) {
        clearTimeout(session.delayTimer);
        session.delayTimer = null;
    }
}

function stopSession(threadID, reason = 'stopped') {
    const session = activeAngelSessions.get(threadID);
    if (!session) return false;
    session.active = false;
    clearSessionTimers(session);
    activeAngelSessions.delete(threadID);
    emitLog(`تم إنهاء جلسة /angel في المجموعة ${threadID} (${reason})`, 'info');
    return true;
}

function scheduleIdleTimeout(api, threadID, session) {
    if (session.idleTimer) {
        clearTimeout(session.idleTimer);
    }

    session.idleTimer = setTimeout(async () => {
        if (!session.active) return;

        session.active = false;
        clearSessionTimers(session);
        activeAngelSessions.delete(threadID);

        try {
            await api.sendMessage(FINAL_MESSAGE, threadID);
        } catch (err) {
            console.error('[ANGEL FINAL MSG ERROR]:', err);
        }

        // مغادرة المجموعة تلقائياً فقط إذا كان مفعّلاً ومصرحاً به
        const allowAutoLeave = Boolean(
            session.allowAutoLeave || config.settings?.angelAutoLeave === true
        );

        if (allowAutoLeave) {
            try {
                const botID = api.getCurrentUserID();
                await api.removeUserFromGroup(botID, threadID);
            } catch (leaveErr) {
                console.error('[ANGEL AUTO LEAVE ERROR]:', leaveErr);
            }
        }
    }, IDLE_TIMEOUT_MS);
}

async function sendAngelPayload(api, threadID, session, replyToMessageID = null) {
    if (!session.active || session.isSending) return;

    session.isSending = true;
    clearSessionTimers(session);

    const chosenSeconds = pickRandomInterval(session.intervals);
    const text = `${session.messageText}\n⏱ الفاصل الزمني: ${chosenSeconds} ثانية`;

    try {
        if (replyToMessageID) {
            await api.sendMessage(text, threadID, replyToMessageID);
        } else {
            await api.sendMessage(text, threadID);
        }
    } catch (err) {
        console.error('[ANGEL SEND ERROR]:', err);
    } finally {
        session.isSending = false;
    }

    if (!session.active) return;

    // بعد الإرسال، يتوقف عن الإرسال ويراقب أحدث رسالة بشرية ضمن نافذة الـ 16 دقيقة
    scheduleIdleTimeout(api, threadID, session);
}

async function handleAngelIncomingMessage(api, event) {
    if (!event || !event.threadID) return;
    if (event.type !== 'message' && event.type !== 'message_reply') return;

    const threadID = event.threadID;
    const session = activeAngelSessions.get(threadID);
    if (!session || !session.active) return;

    const botID = api.getCurrentUserID();
    const senderID = String(event.senderID || '');

    // تجاهل رسائل البوت نفسه ومراقبة الرسائل البشرية فقط
    if (!senderID || senderID === String(botID)) return;

    // تجاهل أوامر /angel نفسها حتى لا يرد على أمر التشغيل أو الإيقاف
    const bodyTrimmed = (event.body || '').trim();
    if (/^\/?angel(\s|$)/i.test(bodyTrimmed)) return;

    // منع الرد على الرسالة نفسها أكثر من مرة
    const messageID = event.messageID ? String(event.messageID) : null;
    if (messageID && session.repliedMessageIDs.has(messageID)) return;
    if (messageID) {
        session.repliedMessageIDs.add(messageID);
    }

    // في حال وجود عداد سابق، نلغيه ونبدأ الرد فور وصول الرسالة البشرية الجديدة
    if (session.delayTimer) {
        clearTimeout(session.delayTimer);
        session.delayTimer = null;
    }

    // تحديث عداد الخمول (16 دقيقة) عند وصول رسالة بشرية جديدة
    scheduleIdleTimeout(api, threadID, session);

    // الرد مباشرة على الرسالة البشرية الجديدة بالرسالة المحددة + الفاصل الزمني المختار
    await sendAngelPayload(api, threadID, session, event.messageID);
}

module.exports = {
    name: 'angel',
    aliases: ['انجل'],
    description: 'نظام المراقبة والرد الذكي (/angel <الرسالة> <ثواني...> | /angel off)',
    role: 2, // متاح للمطور فقط
    async execute({ api, event, args }) {
        const threadID = event.threadID;

        // التحقق الصريح من صلاحية المطور
        const isOwner = Array.isArray(config.ownerIDs) && config.ownerIDs.includes(String(event.senderID));
        if (!isOwner) {
            return api.sendMessage('⚜︎ هذا الأمر متاح للمطور فقط.', threadID, event.messageID);
        }

        if (!args || args.length === 0) {
            return api.sendMessage(
                'الاستخدام:\n/angel ziko 90 100 200\nأو للإيقاف:\n/angel off',
                threadID,
                event.messageID
            );
        }

        const firstArg = args[0].toLowerCase();

        // أمر الإيقاف: /angel off
        if (firstArg === 'off') {
            const stopped = stopSession(threadID, 'manual /angel off');
            if (!stopped) {
                return api.sendMessage('لا توجد جلسة /angel نشطة حالياً في هذه المجموعة.', threadID, event.messageID);
            }
            return api.sendMessage('🛑 تم إيقاف نظام /angel في هذه المجموعة.', threadID, event.messageID);
        }

        // منع تشغيل أكثر من جلسة في المجموعة الواحدة
        if (activeAngelSessions.has(threadID)) {
            return api.sendMessage(
                '⚠️ يوجد بالفعل جلسة /angel نشطة في هذه المجموعة. استخدم /angel off لإيقافها أولاً.',
                threadID,
                event.messageID
            );
        }

        // فصل النص عن قائمة الفواصل الزمنية (الأرقام في نهاية الأمر)
        // يدعم أيضاً إضافة كلمة "leave" في نهاية الأمر إذا أراد المطور تفعيل المغادرة التلقائية لهذه الجلسة
        let allowAutoLeave = Boolean(config.settings?.angelAutoLeave === true);
        const workingArgs = [...args];

        if (workingArgs.length > 0 && workingArgs[workingArgs.length - 1].toLowerCase() === 'leave') {
            allowAutoLeave = true;
            workingArgs.pop();
        }

        const intervals = [];
        while (workingArgs.length > 0 && /^\d+$/.test(workingArgs[workingArgs.length - 1])) {
            const num = parseInt(workingArgs.pop(), 10);
            if (num > 0) {
                intervals.unshift(num);
            }
        }

        const messageText = workingArgs.join(' ').trim();

        if (!messageText || intervals.length === 0) {
            return api.sendMessage(
                '⚠️ صيغة الأمر غير مكتملة.\nمثال صحيح:\n/angel ziko 90 100 200',
                threadID,
                event.messageID
            );
        }

        const session = {
            threadID,
            messageText,
            intervals,
            allowAutoLeave,
            active: true,
            isSending: false,
            repliedMessageIDs: new Set(),
            idleTimer: null,
            delayTimer: null
        };

        activeAngelSessions.set(threadID, session);
        emitLog(`بدأت جلسة /angel في المجموعة ${threadID} بالرسالة "${messageText}"`, 'success');

        // 1 & 2. إرسال الرسالة الأولى فوراً مع الفاصل الزمني المختار، ثم التوقف والمراقبة
        await sendAngelPayload(api, threadID, session, null);
    },
    handleAngelIncomingMessage,
    stopSession
};
