const BOT_START_TIME = Date.now();

function formatDateTime(timestamp) {
    const date = new Date(timestamp);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} - ${hours}:${minutes}:${seconds}`;
}

function formatUptime(diffMs) {
    const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${days} Days, ${hours} Hours, ${minutes} Minutes, ${seconds} Seconds`;
}

module.exports = {
    name: 'uptime',
    aliases: ['up', 'الوقت', 'تشغيل'],
    description: 'عرض مدة تشغيل البوت وحالته وتاريخ بدء التشغيل',
    role: 0, // متاح لجميع الأعضاء
    async execute({ api, event }) {
        const now = Date.now();
        const startedAtText = formatDateTime(BOT_START_TIME);
        const uptimeText = formatUptime(now - BOT_START_TIME);

        const message = `╭─── 𝐀𝐍𝐆𝐄𝐋 𝐒𝐘𝐒𝐓𝐄𝐌 ───╮
│
│ ✧ Bot Name: ANGEL
│ ✧ Status: يعمل بشكل طبيعي (Online)
│ ✧ Started At: ${startedAtText}
│ ✧ Uptime: ${uptimeText}
│ ✧ Developer: Ziko
│
╰──────────────────╯`;

        return api.sendMessage(message, event.threadID, event.messageID);
    }
};
