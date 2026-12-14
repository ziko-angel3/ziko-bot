const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs-extra');
const configPath = path.join(__dirname, '..', 'config.json');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let botStats = {
    status: 'Offline',
    usersCount: 0,
    threadsCount: 0,
    commandsCount: 0,
    uptime: Date.now()
};

let loadedCommandsList = [];

function startDashboard(commandsMap) {
    const uniqueCommands = new Map();
    for (const cmd of commandsMap.values()) {
        uniqueCommands.set(cmd.name, {
            name: cmd.name,
            category: cmd.category,
            description: cmd.description,
            role: cmd.role
        });
    }
    loadedCommandsList = Array.from(uniqueCommands.values());

    const config = fs.readJsonSync(configPath);
    const PORT = process.env.PORT || config.dashboardPort || 3000;

    io.on('connection', (socket) => {
        const currentConfig = fs.readJsonSync(configPath);
        socket.emit('init', {
            stats: botStats,
            config: currentConfig,
            commands: loadedCommandsList
        });

        socket.on('updateConfig', (newSettings) => {
            const cfg = fs.readJsonSync(configPath);
            cfg.prefix = newSettings.prefix || cfg.prefix;
            cfg.settings = { ...cfg.settings, ...newSettings.settings };
            fs.writeJsonSync(configPath, cfg, { spaces: 2 });
            io.emit('configUpdated', cfg);
            emitLog('تم تحديث إعدادات البوت من لوحة التحكم.', 'info');
        });

        socket.on('toggleCommand', (cmdName) => {
            const cfg = fs.readJsonSync(configPath);
            if (cfg.disabledCommands.includes(cmdName)) {
                cfg.disabledCommands = cfg.disabledCommands.filter(c => c !== cmdName);
            } else {
                cfg.disabledCommands.push(cmdName);
            }
            fs.writeJsonSync(configPath, cfg, { spaces: 2 });
            io.emit('configUpdated', cfg);
            emitLog(`تم تغيير حالة الأمر: ${cmdName}`, 'info');
        });
    });

    server.listen(PORT, () => {
        console.log(`🏛️ لوحة تحكم ANGELA تعمل على المنفذ: ${PORT}`);
    });
}

function updateStats(newStats) {
    botStats = { ...botStats, ...newStats };
    io.emit('statsUpdate', botStats);
}

function emitLog(message, type = 'info') {
    io.emit('log', { time: new Date().toLocaleTimeString('ar-EG'), message, type });
}

module.exports = { startDashboard, updateStats, emitLog };
