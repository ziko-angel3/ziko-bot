module.exports = {
    name: 'طرد',
    aliases: ['kick'],
    description: 'طرد عضو من المجموعة عبر الإشارة أو الرد',
    role: 1,
    async execute({ api, event }) {
        if (!event.isGroup) return api.sendMessage('هذا الأمر يعمل في المجموعات فقط.', event.threadID);
        const targetID = Object.keys(event.mentions)[0] || (event.messageReply && event.messageReply.senderID);
        if (!targetID) return api.sendMessage('يرجى الإشارة إلى العضو أو الرد على رسالته.', event.threadID);

        api.removeUserFromGroup(targetID, event.threadID, (err) => {
            if (err) return api.sendMessage('❌ تأكد من أنني أمتلك صلاحيات المشرف لطرد الأعضاء.', event.threadID);
            api.sendMessage('⚜︎ تم إبعاد العضو عن المجموعة بأمر إداري.', event.threadID);
        });
    }
};
