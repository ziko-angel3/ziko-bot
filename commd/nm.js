const fs = require('fs-extra');

module.exports = {
    name: 'nm',
    aliases: ['nameguard', 'اسم'],
    description: 'تغيير اسم المجموعة وحمايته أو إيقاف الحماية (nm <الاسم الجديد> | nm off)',
    role: 1, // مشرف المجموعة أو المطور
    async execute({ api, event, args, db, dbPath }) {
        const threadID = event.threadID;
        if (!event.isGroup) {
            return api.sendMessage('هذا الأمر مخصص للمجموعات فقط.', threadID, event.messageID);
        }

        if (!db.threads[threadID]) {
            db.threads[threadID] = {
                id: threadID,
                angelaMode: false,
                nameGuard: { enabled: false, protectedName: null }
            };
        }

        const firstArg = (args[0] || '').toLowerCase();

        // إيقاف حماية الاسم عبر أمر: nm off
        if (firstArg === 'off' || firstArg === 'إيقاف' || firstArg === 'ايقاف') {
            db.threads[threadID].nameGuard = {
                enabled: false,
                protectedName: null
            };
            fs.writeJsonSync(dbPath, db, { spaces: 2 });
            return api.sendMessage('🌑 تم إيقاف نظام حماية اسم المجموعة (ANGELA).', threadID, event.messageID);
        }

        const newName = args.join(' ').trim();
        if (!newName) {
            return api.sendMessage('يرجى كتابة الاسم الجديد بعد الأمر، مثال:\nnm المملكة الملائكية\nأو لإيقاف الحماية:\nnm off', threadID, event.messageID);
        }

        try {
            await api.setTitle(newName, threadID);

            db.threads[threadID].nameGuard = {
                enabled: true,
                protectedName: newName
            };
            fs.writeJsonSync(dbPath, db, { spaces: 2 });

            const activationMessage = `𓆩 𝗔𝗡𝗚𝗘𝗟𝗔 𓆪

⛔ تم رفض تغيير اسم المجموعة.
هذا الاسم محمي بواسطة نظام ANGELA.

لا تملك الصلاحية لتعديل هوية المجموعة.

♱ Developer: 𝗭𝗜𝗞𝗢`;

            return api.sendMessage(activationMessage, threadID, event.messageID);
        } catch (err) {
            console.error('[NM ERROR]:', err);
            return api.sendMessage('❌ تعذر تغيير اسم المجموعة. تأكد من صلاحيات البوت.', threadID, event.messageID);
        }
    }
};
