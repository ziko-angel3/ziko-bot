const axios = require('axios');

module.exports = {
    name: 'اسأل',
    aliases: ['ai', 'angela'],
    description: 'التحدث مع الذكاء الاصطناعي بشخصية انجلا',
    role: 0,
    async execute({ api, event, args, config }) {
        const prompt = args.join(' ');
        if (!prompt) return api.sendMessage('⚜︎ اطرح سؤالك بعد الأمر...', event.threadID, event.messageID);

        if (!config.geminiApiKey || config.geminiApiKey === 'YOUR_GEMINI_API_KEY') {
            return api.sendMessage('⚠️ مفتاح الذكاء الاصطناعي غير مضبوط في ملف الإعدادات.', event.threadID, event.messageID);
        }

        try {
            const systemInstruction = 'أنتِ ANGELA (انجلا)، كيان ذكاء اصطناعي بطابع ملائكي مهيب وغامض، تتحدثين بفخامة واحترافية وهدوء مع إجابات دقيقة ومختصرة.';
            const res = await axios.post(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${config.geminiApiKey}`,
                {
                    contents: [{ parts: [{ text: `${systemInstruction}\n\nالمستخدم: ${prompt}` }] }]
                }
            );
            const reply = res.data.candidates[0].content.parts[0].text;
            api.sendMessage(`⚜︎ ${reply}`, event.threadID, event.messageID);
        } catch (e) {
            api.sendMessage('❌ تعذر الاتصال بالسماء الرقمية حالياً.', event.threadID, event.messageID);
        }
    }
};
