const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');

const MAX_LIMIT = 20;
const DEFAULT_LIMIT = 5;

function extractRequestedCount(args) {
    if (!args || args.length === 0) return DEFAULT_LIMIT;
    const parsed = parseInt(args[0], 10);
    if (Number.isNaN(parsed) || parsed <= 0) return DEFAULT_LIMIT;
    return Math.min(parsed, MAX_LIMIT);
}

function getReferenceImageUrl(event) {
    // 1. صورة مرفقة مباشرة مع الرسالة
    if (Array.isArray(event.attachments) && event.attachments.length > 0) {
        const imgAtt = event.attachments.find(
            (att) => att.type === 'photo' || att.type === 'animated_image'
        );
        if (imgAtt && (imgAtt.url || imgAtt.largePreviewUrl || imgAtt.previewUrl)) {
            return imgAtt.url || imgAtt.largePreviewUrl || imgAtt.previewUrl;
        }
    }

    // 2. صورة داخل رسالة تم الرد عليها
    if (event.messageReply && Array.isArray(event.messageReply.attachments)) {
        const replyImg = event.messageReply.attachments.find(
            (att) => att.type === 'photo' || att.type === 'animated_image'
        );
        if (replyImg && (replyImg.url || replyImg.largePreviewUrl || replyImg.previewUrl)) {
            return replyImg.url || replyImg.largePreviewUrl || replyImg.previewUrl;
        }
    }

    return null;
}

function isValidHttpUrl(str) {
    if (!str || typeof str !== 'string') return false;
    try {
        const u = new URL(str);
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

async function fetchPinterestSimilarPins({ referenceImageUrl, limit, config }) {
    const endpoint = config.settings?.pinterestSearchApiUrl;
    const apiKey = config.settings?.pinterestApiKey;

    if (!isValidHttpUrl(endpoint)) {
        return {
            configured: false,
            pins: []
        };
    }

    const headers = {
        Accept: 'application/json'
    };
    if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
        headers['x-api-key'] = apiKey;
    }

    const response = await axios.post(
        endpoint,
        {
            source: 'pinterest',
            referenceImageUrl,
            matchAttributes: ['shape', 'color', 'subject'],
            excludeAiGenerated: true,
            limit
        },
        {
            headers,
            timeout: 20000
        }
    );

    const rawItems = Array.isArray(response.data?.results)
        ? response.data.results
        : Array.isArray(response.data?.pins)
            ? response.data.pins
            : [];

    const validPins = [];
    for (const item of rawItems) {
        const imageUrl = item.imageUrl || item.image_url || item.url;
        const sourceUrl = item.pinUrl || item.pin_url || item.sourceUrl || item.link || '';
        const author = item.author || item.pinner || item.creator || 'صاحب المنشور الأصلي على Pinterest';

        if (!isValidHttpUrl(imageUrl)) continue;
        if (sourceUrl && !sourceUrl.includes('pinterest.')) continue;

        validPins.push({
            imageUrl,
            sourceUrl,
            author
        });

        if (validPins.length >= limit) break;
    }

    return {
        configured: true,
        pins: validPins
    };
}

async function downloadValidImage(url, tempFilePath) {
    if (!isValidHttpUrl(url)) return false;

    try {
        const res = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 15000,
            maxContentLength: 10 * 1024 * 1024,
            headers: {
                'User-Agent': 'ANGELA-Bot/1.0'
            }
        });

        const contentType = String(res.headers['content-type'] || '').toLowerCase();
        if (!contentType.startsWith('image/')) {
            return false;
        }

        const buffer = Buffer.from(res.data);
        if (!buffer || buffer.length < 512) {
            return false;
        }

        await fs.writeFile(tempFilePath, buffer);
        return true;
    } catch {
        return false;
    }
}

module.exports = {
    name: 'pin',
    aliases: ['pinterest', 'بنترست'],
    description: 'جلب صور مشابهة من Pinterest بناءً على صورة مرجعية (/pin <العدد>)',
    role: 0,
    async execute({ api, event, args, config }) {
        const threadID = event.threadID;
        const requestedCount = extractRequestedCount(args);
        const referenceImageUrl = getReferenceImageUrl(event);

        if (!referenceImageUrl) {
            return api.sendMessage(
                '⚠️ يرجى إرفاق صورة مرجعية مع الأمر، مثال:\n/pin 8\nأو الرد على صورة بالأمر /pin 8.',
                threadID,
                event.messageID
            );
        }

        if (!isValidHttpUrl(referenceImageUrl)) {
            return api.sendMessage(
                '❌ رابط الصورة المرجعية غير صالح أو تعذر الوصول إليه.',
                threadID,
                event.messageID
            );
        }

        await api.sendMessage(
            `⚜︎ جارٍ البحث في Pinterest عن ${requestedCount} صور مطابقة للصورة المرجعية من حيث الشكل والألوان والموضوع...`,
            threadID,
            event.messageID
        );

        let searchResult;
        try {
            searchResult = await fetchPinterestSimilarPins({
                referenceImageUrl,
                limit: requestedCount,
                config
            });
        } catch (err) {
            console.error('[PIN SEARCH ERROR]:', err.message);
            return api.sendMessage(
                '❌ تعذر إتمام البحث في Pinterest حالياً بسبب خطأ في الاتصال أو الخدمة.',
                threadID,
                event.messageID
            );
        }

        if (!searchResult.configured) {
            return api.sendMessage(
                '⚠️ لم يتم ضبط مصدر بحث Pinterest (`pinterestSearchApiUrl`) في ملف الإعدادات `config.json` بعد. يرجى ربط نقطة خدمة بحث Pinterest المرخّصة أولاً.',
                threadID,
                event.messageID
            );
        }

        if (!searchResult.pins.length) {
            return api.sendMessage(
                '⚠️ لم يتم العثور على صور صالحة ومطابقة من Pinterest لهذه الصورة المرجعية حالياً.',
                threadID,
                event.messageID
            );
        }

        const tempDir = path.join(__dirname, 'temp_pin');
        await fs.ensureDir(tempDir);

        const downloadedPins = [];
        try {
            for (let i = 0; i < searchResult.pins.length; i++) {
                const pin = searchResult.pins[i];
                const filePath = path.join(tempDir, `pin_${Date.now()}_${i}.jpg`);
                const ok = await downloadValidImage(pin.imageUrl, filePath);
                if (ok) {
                    downloadedPins.push({
                        ...pin,
                        filePath
                    });
                } else if (await fs.pathExists(filePath)) {
                    await fs.remove(filePath);
                }
            }

            if (!downloadedPins.length) {
                return api.sendMessage(
                    '⚠️ تم العثور على نتائج ولكن تعذر تحميل أي صورة صالحة بجودة مناسبة.',
                    threadID,
                    event.messageID
                );
            }

            const foundCount = downloadedPins.length;
            const countNotice =
                foundCount < requestedCount
                    ? `📌 تم العثور على ${foundCount} من أصل ${requestedCount} صور مطلوبة من Pinterest، وسيتم إرسال المتوفر:`
                    : `📌 تم جلب ${foundCount} صور مشابهة من Pinterest:`;

            await api.sendMessage(countNotice, threadID, event.messageID);

            for (let idx = 0; idx < downloadedPins.length; idx++) {
                const item = downloadedPins[idx];
                const captionLines = [
                    `🖼️ صورة (${idx + 1} / ${foundCount}) — مصدر: Pinterest`,
                    `👤 الحقوق/المصدر: ${item.author}`
                ];
                if (item.sourceUrl) {
                    captionLines.push(`🔗 الرابط الأصلي: ${item.sourceUrl}`);
                }

                await new Promise((resolve) => {
                    api.sendMessage(
                        {
                            body: captionLines.join('\n'),
                            attachment: fs.createReadStream(item.filePath)
                        },
                        threadID,
                        () => resolve(),
                        event.messageID
                    );
                });
            }
        } finally {
            // تنظيف الملفات المؤقتة دائماً دون التأثير على بقية النظام
            try {
                await fs.emptyDir(tempDir);
            } catch {
                // تجاهل أخطاء التنظيف المؤقت
            }
        }
    }
};
