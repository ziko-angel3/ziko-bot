const fs = require('fs-extra');
const path = require('path');

const CATEGORY_LABELS = {
    admin: '🛡️ أوامر الإدارة والحماية',
    info: '🪪 أوامر المعلومات والنظام',
    fun: '✨ أوامر الترفيه والتسلية',
    ai: '🧠 أوامر الذكاء الاصطناعي',
    media: '🖼️ أوامر الصور والوسائط'
};

const ROLE_LABELS = {
    0: 'الجميع',
    1: 'المشرفون والمطور',
    2: 'المطور فقط'
};

function scanCommandsRecursively(dirPath, rootCommandsDir, groupedMap) {
    if (!fs.existsSync(dirPath)) return;

    const entries = fs.readdirSync(dirPath).sort();

    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
            scanCommandsRecursively(fullPath, rootCommandsDir, groupedMap);
            continue;
        }

        if (!entry.endsWith('.js')) continue;

        try {
            const cmd = require(fullPath);
            if (!cmd || !cmd.name) continue;

            const relativeDir = path.relative(rootCommandsDir, path.dirname(fullPath));
            const categoryKey = relativeDir && relativeDir !== '.'
                ? relativeDir.split(path.sep)[0]
                : (cmd.category || 'general');

            if (!groupedMap.has(categoryKey)) {
                groupedMap.set(categoryKey, []);
            }

            const alreadyAdded = groupedMap.get(categoryKey).some((item) => item.name === cmd.name);
            if (!alreadyAdded) {
                groupedMap.get(categoryKey).push({
                    name: cmd.name,
                    aliases: Array.isArray(cmd.aliases) ? cmd.aliases : [],
                    description: cmd.description || 'بدون وصف',
                    role: typeof cmd.role === 'number' ? cmd.role : 0
                });
            }
        } catch (err) {
            console.error(`[HELP SCAN ERROR - ${entry}]:`, err.message);
        }
    }
}

module.exports = {
    name: 'help',
    aliases: ['مساعدة', 'الاوامر', 'الأوامر', 'قائمة'],
    description: 'عرض القائمة الكاملة لجميع أوامر بوت ANGELA',
    role: 0,
    async execute({ api, event, config }) {
        const prefix = config?.prefix || '!';
        const disabledList = Array.isArray(config?.disabledCommands) ? config.disabledCommands : [];
        const rootCommandsDir = path.resolve(__dirname, '..', '..', 'commands');
        const grouped = new Map();

        scanCommandsRecursively(rootCommandsDir, rootCommandsDir, grouped);

        if (grouped.size === 0) {
            return api.sendMessage('⚠️ لا توجد أوامر متاحة حالياً.', event.threadID, event.messageID);
        }

        let totalCommands = 0;
        const sections = [];

        for (const [category, cmds] of grouped.entries()) {
            if (!cmds.length) continue;
            totalCommands += cmds.length;

            const title = CATEGORY_LABELS[category] || `📁 ${category}`;
            const lines = cmds.map((cmd) => {
                const statusText = disabledList.includes(cmd.name) ? ' [معطل]' : '';
                const roleText = ROLE_LABELS[cmd.role] || 'الجميع';
                const aliasesText = cmd.aliases.length ? ` (${cmd.aliases.join(' / ')})` : '';
                return `  • ${prefix}${cmd.name}${aliasesText}${statusText}\n    ↳ ${cmd.description} [${roleText}]`;
            });

            sections.push(`${title}\n${lines.join('\n')}`);
        }

        const header = `╭─── ⚜︎ 𝐀𝐍𝐆𝐄𝐋𝐀 𝐂𝐎𝐌𝐌𝐀𝐍𝐃𝐒 ⚜︎ ───╮
│
│ ✧ الكيان: ANGELA | انجلا
│ ✧ البادئة: ${prefix}
│ ✧ إجمالي الأوامر: ${totalCommands}
│
╰────────────────────────╯`;

        const footer = '✦ يعمل الأمر بالبادئة المحددة أو مباشرة بـ (/help / /الاوامر / /مساعدة).';
        const message = `${header}\n\n${sections.join('\n\n')}\n\n${footer}`;

        return api.sendMessage(message, event.threadID, event.messageID);
    }
};
