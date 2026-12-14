const fs = require('fs-extra');
const path = require('path');

async function handleEvent(api, event, db, dbPath) {
    const configPath = path.join(__dirname, '..', 'config.json');
    const config = fs.readJsonSync(configPath);

    // التحقق مما إذا كان وضع انجلا مفعلاً في هذه المحادثة/المجموعة
    const threadData = event.threadID ? db.threads[event.threadID] : null;
    const isAngelaActive = Boolean(threadData && threadData.angelaMode);

    // إذا لم يُفعّل وضع انجلا بعد، تلتزم بالصمت الكامل في الأحداث والرد التلقائي
    if (!isAngelaActive) {
        return;
    }

    // الترحيب بالأعضاء الجدد (يعمل فقط بعد تفعيل وضع انجلا)
    if (event.logMessageType === 'log:subscribe' && config.settings.welcomeMessage) {
        const added = event.logMessageData.addedParticipants;
        for (const user of added) {
            if (user.userFbId === api.getCurrentUserID()) {
                api.sendMessage(`⚜︎ هبطت ANGELA | انجلا إلى هذه المجموعة.\nاكتب ${config.prefix}مساعدة لاستكشاف قدراتي.`, event.threadID);
            } else {
                api.sendMessage(`✨ أهلاً بك يا ${user.fullName} في رحاب مجموعتنا، نتمنى لك وقتاً طيباً تحت رعاية انجلا.`, event.threadID);
            }
        }
    }

    // المغادرة (يعمل فقط بعد تفعيل وضع انجلا)
    if (event.logMessageType === 'log:unsubscribe' && config.settings.leaveMessage) {
        const leftId = event.logMessageData.leftParticipantFbId;
        if (leftId !== api.getCurrentUserID()) {
            api.sendMessage(`🕊️ غادر أحد الأعضاء المجموعة، نتمنى له السلامة أينما حل.`, event.threadID);
        }
    }

    // الرد التلقائي عند ذكر اسم انجلا فقط (بدون "السلام عليكم")
    if (event.type === 'message' && config.settings.autoReply && event.body) {
        const msg = event.body.trim().toLowerCase();
        if (msg === 'انجلا' || msg === 'angela') {
            api.sendMessage('⚜︎ أنا هنا أراقب في صمت... كيف يمكنني خدمتك؟', event.threadID, event.messageID);
        }
    }
}

module.exports = { handleEvent };
