const fs = require('fs-extra');
const path = require('path');
const { emitLog } = require('../dashboard/server');

const spamTracker = new Map();

function loadCommands() {
    const commands = new Map();
    const commandsDir = path.join(__dirname, '..', 'commands');
    const categories = fs.readdirSync(commandsDir);

    for (const category of categories) {
        const catPath = path.join(commandsDir, category);
        if (!fs.statSync(catPath).isDirectory()) continue;

        const files = fs.readdirSync(catPath).filter(f => f.endsWith('.js'));
        for (const file of files) {
            const cmd = require(path.join(catPath, file));
            cmd.category = category;
            commands.set(cmd.name.toLowerCase(), cmd);
            if (cmd.aliases) {
                cmd.aliases.forEach(alias => commands.set(alias.toLowerCase(), cmd));
            }
        }
    }
    return commands;
}

async function handleCommand(api, event, commands, db, dbPath) {
    const config = fs.readJsonSync(path.join(__dirname, '..', 'config.json'));
    const body = event.body || '';

    // نظام مكافحة الإزعاج (Anti-Spam)
    if (config.settings.antiSpam && !config.ownerIDs.includes(event.senderID)) {
        const now = Date.now();
        const userSpam = spamTracker.get(event.senderID) || { count: 0, startTime: now };
        if (now - userSpam.startTime < config.settings.spamWindowMs) {
            userSpam.count++;
            if (userSpam.count > config.settings.spamLimit) {
                return api.sendMessage('⚠️ لقد تجاوزت الحد المسموح من الرسائل. الهدوء سمة الملائكة.', event.threadID, event.messageID);
            }
        } else {
            userSpam.count = 1;
            userSpam.startTime = now;
        }
        spamTracker.set(event.senderID, userSpam);
    }

    if (!body.startsWith(config.prefix)) return;

    const args = body.slice(config.prefix.length).trim().split(/ +/);
    const commandName = args.shift().toLowerCase();
    const command = commands.get(commandName);

    if (!command) return;

    // التحقق من تفعيل الأمر
    if (config.disabledCommands.includes(command.name)) {
        return api.sendMessage('🚫 هذا الأمر معطل حالياً بأمر من المطور.', event.threadID, event.messageID);
    }

    // التحقق من الصلاحيات (0: للجميع | 1: مشرف المجموعة | 2: المطور)
    const isOwner = config.ownerIDs.includes(event.senderID);
    if (command.role === 2 && !isOwner) {
        return api.sendMessage('⚜︎ عذراً، هذا الأمر مخصص لمطوري الأعلى فقط.', event.threadID, event.messageID);
    }

    if (command.role === 1 && !isOwner && event.isGroup) {
        const threadInfo = await api.getThreadInfo(event.threadID);
        const isAdmin = threadInfo.adminIDs.some(a => a.id === event.senderID);
        if (!isAdmin) {
            return api.sendMessage('🛡️ هذا الأمر يتطلب صلاحيات مشرف المجموعة.', event.threadID, event.messageID);
        }
    }

    try {
        await command.execute({ api, event, args, config, db });
        db.commandsExecuted += 1;
        fs.writeJsonSync(dbPath, db);
        emitLog(`تم تنفيذ الأمر [${command.name}] بواسطة ${event.senderID}`);
    } catch (error) {
        console.error(error);
        api.sendMessage('❌ حدث اضطراب أثناء تنفيذ الأمر.', event.threadID, event.messageID);
    }
}

module.exports = { loadCommands, handleCommand };
