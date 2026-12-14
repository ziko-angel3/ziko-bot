const config = require('../../config.json');
const { emitLog } = require('../../dashboard/server');

const activeAngelSessions = new Map();
const IDLE_TIMEOUT_MS = 16 * 60 * 1000;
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

    if (!senderID || senderID === String(botID)) return;

    const bodyTrimmed = (event.body || '').trim();
    if (/^\/?angel(\s|$)/i.test(bodyTrimmed)) return;

    const messageID = event.messageID ? String(event.messageID) : null;
    if (messageID && session.repliedMessageIDs.has(messageID)) return;
    if (messageID) {
        session.repliedMessageIDs.add(messageID);
    }

    if (session.delayTimer) {
        clearTimeout(session.delayTimer);
        session.delayTimer = null;
    }

    scheduleIdleTimeout(api, threadID, session);
    await sendAngelPayload(api, threadID, session, event.messageID);
}

module.exports = {
    name: 'angel',
    aliases: ['انجل'],
    description: 'نظام المراقبة والرد الذكي (/angel <الرسالة> <ثواني...> | /angel off)',
    role: 2,
    async execute({ api, event, args }) {
        const threadID = event.threadID;

        const isOwner = Array.isArray(config.ownerIDs) && config.ownerIDs.includes(String(event.senderID));
        if (!isOwner) {
            return api.sendMessage('⚜︎ هذا الأمر متاح للمطور فقط.', threadID, event.messageID);
        }

        if (!args || args.length === 0) {
            return api.sendMessage(
                'الاستخدام:\n/angel ziko 90 100 200\nأو للإيقاف:\n/angel off',
                threadID,
