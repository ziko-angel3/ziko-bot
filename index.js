const fs = require('fs-extra');
const path = require('path');
const login = require('@dongdev/fca-unofficial');
const config = require('./config.json');
const { startDashboard, updateStats, emitLog } = require('./dashboard/server');
const { loadCommands, handleCommand } = require('./handlers/commandHandler');
const { handleEvent } = require('./handlers/eventHandler');

// منع توقف البوت عند حدوث أخطاء غير متوقعة
process.on('uncaughtException', (err) => {
    console.error('[CRITICAL ERROR]:', err);
    emitLog(`خطأ غير متوقع: ${err.message}`, 'error');
});
process.on('unhandledRejection', (reason) => {
    console.error('[UNHANDLED REJECTION]:', reason);
});

// تهيئة قاعدة البيانات المحلية
const dbPath = path.join(__dirname, 'database', 'data.json');
fs.ensureDirSync(path.dirname(dbPath));
if (!fs.existsSync(dbPath)) {
    fs.writeJsonSync(dbPath, { users: {}, threads: {}, commandsExecuted: 0 }, { spaces: 2 });
}

// تحميل الأوامر وتشغيل لوحة التحكم
const commands = loadCommands();
startDashboard(commands);

// قراءة الجلسة (AppState)
const appStatePath = path.join(__dirname, 'appstate.json');
if (!fs.existsSync(appStatePath)) {
    console.error('❌ ملف appstate.json غير موجود! يرجى إضافته لتسجيل الدخول.');
    process.exit(1);
}

const appState = fs.readJsonSync(appStatePath);

login({ appState }, (err, api) => {
    if (err) {
        console.error('❌ فشل تسجيل الدخول:', err);
        updateStats({ status: 'Offline' });
        return;
    }

    api.setOptions({
        listenEvents: true,
        selfListen: config.settings.selfListen,
        logLevel: 'silent'
    });

    updateStats({ status: 'Online' });
    emitLog('⚜︎ استيقظت ANGELA | انجلا وبدأت بمراقبة العوالم...', 'success');
    console.log('⚜︎ ANGELA | انجلا متصلة الآن وجاهزة للعمل.');

    // حفظ الجلسة المحدثة دورياً
    fs.writeJsonSync(appStatePath, api.getAppState(), { spaces: 2 });

    api.listenMqtt(async (err, event) => {
        if (err) return console.error(err);

        const db = fs.readJsonSync(dbPath);

        // تسجيل المستخدمين والمجموعات
        if (event.senderID && !db.users[event.senderID]) {
            db.users[event.senderID] = { id: event.senderID, messages: 0, banned: false };
        }
        if (event.senderID) db.users[event.senderID].messages += 1;

        if (event.isGroup && event.threadID && !db.threads[event.threadID]) {
            db.threads[event.threadID] = { id: event.threadID, antiSpam: config.settings.antiSpam };
        }
        fs.writeJsonSync(dbPath, db);

        updateStats({
            usersCount: Object.keys(db.users).length,
            threadsCount: Object.keys(db.threads).length,
            commandsCount: db.commandsExecuted
        });

        try {
            if (event.type === 'message' || event.type === 'message_reply') {
                await handleCommand(api, event, commands, db, dbPath);
            }
            await handleEvent(api, event, db);
        } catch (e) {
            console.error('Error processing event:', e);
        }
    });
});
