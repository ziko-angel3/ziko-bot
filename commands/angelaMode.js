const fs = require('fs-extra');

module.exports = {
    name: 'وضع',
    aliases: ['mode', 'angela-mode'],
    description: 'تفعيل أو إيقاف وضع انجلا التلقائي (/وضع انجلا | /وضع انجلا ايقاف)',
    role: 2,
    async execute({ api, event, args, db, dbPath }) {
        const fullText = args.join(' ').trim();
        if (!fullText.startsWith('انجلا')) return;

        const subArg = fullText.replace(/^انجلا\s*/i, '').trim().toLowerCase();
        const threadId = event.threadID;

        if (!db.threads[threadId]) {
            db.threads[threadId] = {
                id: threadId,
                angelaMode: false,
                nameGuard: { enabled: false, protectedName: null }
            };
        }

        if (subArg === 'ايقاف' || subArg === 'إيقاف' || subArg === 'off') {
            db.threads[threadId].angelaMode = false;
            fs.writeJsonSync(dbPath, db, { spaces: 2 });
            return api.sendMessage('🌑 تم إيقاف وضع انجلا. ستعود إلى الصمت التام.', threadId, event.messageID);
        }

        db.threads[threadId].angelaMode = true;
        fs.writeJsonSync(dbPath, db, { spaces: 2 });
        return api.sendMessage('⚜︎ تم تفعيل وضع انجلا. أصبحت الآن حاضرة في هذه المحادثة.', threadId, event.messageID);
    }
};
