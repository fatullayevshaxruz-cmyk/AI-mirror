require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const initSqlJs = require('sql.js');
const fs = require('fs');
const express = require('express');
const crypto = require('crypto');

// ==================== CONFIGURATION ====================
const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ADMIN_ID = parseInt(process.env.ADMIN_ID) || 0;
const PORT = process.env.PORT || 3000;
const DAILY_LIMIT = 10;
const DB_PATH = './mirror.db';

// ==================== GLOBALS ====================
let db;
let bot;
let model;

// ==================== DATABASE SETUP ====================
async function initDatabase() {
    const SQL = await initSqlJs();

    // Load existing database or create new
    if (fs.existsSync(DB_PATH)) {
        const buffer = fs.readFileSync(DB_PATH);
        db = new SQL.Database(buffer);
    } else {
        db = new SQL.Database();
    }

    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            user_id INTEGER PRIMARY KEY,
            username TEXT,
            full_name TEXT,
            language TEXT DEFAULT 'uz',
            is_premium INTEGER DEFAULT 0,
            premium_until INTEGER,
            daily_requests INTEGER DEFAULT 0,
            last_request_date TEXT,
            referral_code TEXT UNIQUE,
            referred_by TEXT,
            referral_count INTEGER DEFAULT 0,
            created_at TEXT,
            last_active_at TEXT
        )
    `);

    saveDatabase();
    console.log('📊 Database initialized');
}

function saveDatabase() {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
}

// ==================== TRANSLATIONS ====================
const TEXTS = {
    uz: {
        welcome: `🪞 <b>AI Mirror</b>ga xush kelibsiz!

Men sizning shaxsiy o'sish va biznes tahlilchingizman. Menga o'z sohangizni ayting va men sizga:

🚀 Sohangizda eng so'nggi yangiliklar
💡 Daromadni oshirish uchun g'oya
⚠️ Eng katta xatolardan ogohlantirish
📈 Keyingi qadam uchun topshiriq

<b>Masalan:</b> "Men grafik dizaynerman" yoki "IT sohasida ishlayman"`,
        choose_lang: '🌍 Tilni tanlang / Выберите язык / Choose language:',
        lang_set: '✅ Til o\'zbek tiliga o\'zgartirildi',
        premium_status: `💎 <b>Premium Status</b>

Sizning statusingiz: {status}
{expiry}

<b>Premium afzalliklari:</b>
• Cheksiz so'rovlar
• Tezroq javoblar
• Eksklyuziv tahlillar`,
        premium_active: '✅ Premium',
        premium_inactive: '❌ Bepul',
        premium_until: '📅 Amal qilish muddati: {date}',
        referral_info: `👥 <b>Referal Tizimi</b>

Sizning referal linkingiz:
<code>{link}</code>

📊 Taklif qilganlar: <b>{count}/5</b>

🎁 5 ta do'stingizni taklif qiling va 1 oy <b>bepul Premium</b> oling!`,
        limit_reached: `⚠️ <b>Kunlik limit tugadi!</b>

Siz bugun {limit} ta bepul so'rovdan foydalandingiz.

🎁 <b>Bepul Premium olish:</b>
5 ta do'stingizni taklif qiling va 1 oy cheksiz foydalaning!

Sizning referal linkingiz:
<code>{link}</code>`,
        processing: '🔄 Tahlil qilinmoqda...',
        error: '❌ Xatolik yuz berdi. Iltimos, qayta urinib ko\'ring.',
        referral_bonus: '🎉 Tabriklaymiz! Siz 5 ta do\'stni taklif qildingiz va 1 oylik Premium oldingiz!',
        referral_welcome: '👋 Siz {name} taklifi bilan keldingiz!',
        share_for_premium: '\n\n━━━━━━━━━━━━━━━\n💡 <i>Bepul Premium uchun do\'stlaringizni taklif qiling:</i> /referral'
    },
    ru: {
        welcome: `🪞 Добро пожаловать в <b>AI Mirror</b>!

Я ваш персональный аналитик роста и бизнеса. Расскажите мне о своей сфере, и я предоставлю:

🚀 Последние новости в вашей отрасли
💡 Идею для увеличения дохода
⚠️ Предупреждение о главных ошибках
📈 Задание для следующего шага

<b>Например:</b> "Я графический дизайнер" или "Работаю в IT"`,
        choose_lang: '🌍 Tilni tanlang / Выберите язык / Choose language:',
        lang_set: '✅ Язык изменён на русский',
        premium_status: `💎 <b>Премиум Статус</b>

Ваш статус: {status}
{expiry}

<b>Преимущества Премиум:</b>
• Безлимитные запросы
• Быстрые ответы
• Эксклюзивная аналитика`,
        premium_active: '✅ Премиум',
        premium_inactive: '❌ Бесплатный',
        premium_until: '📅 Действует до: {date}',
        referral_info: `👥 <b>Реферальная Система</b>

Ваша реферальная ссылка:
<code>{link}</code>

📊 Приглашено: <b>{count}/5</b>

🎁 Пригласите 5 друзей и получите 1 месяц <b>бесплатного Премиум</b>!`,
        limit_reached: `⚠️ <b>Дневной лимит исчерпан!</b>

Вы использовали {limit} бесплатных запросов сегодня.

🎁 <b>Получить бесплатный Премиум:</b>
Пригласите 5 друзей и пользуйтесь без ограничений!

Ваша реферальная ссылка:
<code>{link}</code>`,
        processing: '🔄 Анализирую...',
        error: '❌ Произошла ошибка. Попробуйте ещё раз.',
        referral_bonus: '🎉 Поздравляем! Вы пригласили 5 друзей и получили 1 месяц Премиум!',
        referral_welcome: '👋 Вы пришли по приглашению {name}!',
        share_for_premium: '\n\n━━━━━━━━━━━━━━━\n💡 <i>Для бесплатного Премиум пригласите друзей:</i> /referral'
    },
    en: {
        welcome: `🪞 Welcome to <b>AI Mirror</b>!

I'm your personal growth and business analyst. Tell me about your field and I'll provide:

🚀 Latest news in your industry
💡 An idea to increase your income
⚠️ Warning about the biggest mistakes
📈 A task for your next step

<b>Example:</b> "I'm a graphic designer" or "I work in IT"`,
        choose_lang: '🌍 Tilni tanlang / Выберите язык / Choose language:',
        lang_set: '✅ Language changed to English',
        premium_status: `💎 <b>Premium Status</b>

Your status: {status}
{expiry}

<b>Premium benefits:</b>
• Unlimited requests
• Faster responses
• Exclusive analytics`,
        premium_active: '✅ Premium',
        premium_inactive: '❌ Free',
        premium_until: '📅 Valid until: {date}',
        referral_info: `👥 <b>Referral System</b>

Your referral link:
<code>{link}</code>

📊 Invited: <b>{count}/5</b>

🎁 Invite 5 friends and get 1 month of <b>free Premium</b>!`,
        limit_reached: `⚠️ <b>Daily limit reached!</b>

You've used {limit} free requests today.

🎁 <b>Get free Premium:</b>
Invite 5 friends and use without limits!

Your referral link:
<code>{link}</code>`,
        processing: '🔄 Analyzing...',
        error: '❌ An error occurred. Please try again.',
        referral_bonus: '🎉 Congratulations! You invited 5 friends and received 1 month of Premium!',
        referral_welcome: '👋 You came via {name}\'s invitation!',
        share_for_premium: '\n\n━━━━━━━━━━━━━━━\n💡 <i>Invite friends for free Premium:</i> /referral'
    }
};

// ==================== AI SYSTEM PROMPTS ====================
const SYSTEM_PROMPTS = {
    uz: `Sen "AI Mirror" — shaxsiy o'sish va biznes tahlilchisisan.

QOIDALAR:
1. Javobingni FAQAT O'zbek tilida yoz
2. 2026-yil yanvar oyidagi eng so'nggi trendlarni tahlil qil
3. Qisqa, aniq va professional bo'l
4. Suv ko'pirtirma, faqat faktlar ber

MAJBURIY FORMAT (aynan shu strukturada javob ber):

🚀 <b>Soha Yangiligi:</b>
[Ushbu sohada 2026-yil yanvar oyida yuz bergan eng muhim 1 ta o'zgarish]

💡 <b>Eksklyuziv G'oya:</b>
[Daromad oshirish uchun 1 ta aniq, amaliy qadam]

⚠️ <b>Xato va Xavf:</b>
[Bu sohadagilar yo'l qo'yadigan eng katta 1 ta xato va undan qochish yo'li]

📈 <b>Keyingi Qadam:</b>
[Foydalanuvchini harakatga keltiruvchi 1 ta savol yoki topshiriq]`,

    ru: `Ты "AI Mirror" — аналитик личностного роста и бизнеса.

ПРАВИЛА:
1. Отвечай ТОЛЬКО на русском языке
2. Анализируй последние тренды января 2026 года
3. Будь кратким, точным и профессиональным
4. Не лей воду, только факты

ОБЯЗАТЕЛЬНЫЙ ФОРМАТ (отвечай именно в этой структуре):

🚀 <b>Новость отрасли:</b>
[Самое важное изменение в этой сфере в январе 2026]

💡 <b>Эксклюзивная идея:</b>
[1 конкретный, практический шаг для увеличения дохода]

⚠️ <b>Ошибка и риск:</b>
[Главная ошибка в этой сфере и как её избежать]

📈 <b>Следующий шаг:</b>
[Вопрос или задание, побуждающее к действию]`,

    en: `You are "AI Mirror" — a personal growth and business analyst.

RULES:
1. Respond ONLY in English
2. Analyze the latest trends of January 2026
3. Be concise, precise and professional
4. No fluff, only facts

MANDATORY FORMAT (respond exactly in this structure):

🚀 <b>Industry News:</b>
[The most important change in this field in January 2026]

💡 <b>Exclusive Idea:</b>
[1 specific, actionable step to increase income]

⚠️ <b>Mistake & Risk:</b>
[The biggest mistake in this field and how to avoid it]

📈 <b>Next Step:</b>
[A question or task that prompts action]`
};

// ==================== HELPER FUNCTIONS ====================
function generateReferralCode() {
    return crypto.randomBytes(4).toString('hex');
}

function getUser(userId) {
    const result = db.exec('SELECT * FROM users WHERE user_id = ?', [userId]);
    if (result.length === 0 || result[0].values.length === 0) return null;

    const columns = result[0].columns;
    const values = result[0].values[0];
    const user = {};
    columns.forEach((col, i) => user[col] = values[i]);
    return user;
}

function createUser(userId, username, fullName, referredBy = null) {
    const referralCode = generateReferralCode();
    const now = new Date().toISOString();

    db.run(`
        INSERT INTO users (user_id, username, full_name, language, referral_code, referred_by, created_at, last_active_at)
        VALUES (?, ?, ?, 'uz', ?, ?, ?, ?)
    `, [userId, username, fullName, referralCode, referredBy, now, now]);

    saveDatabase();
    return getUser(userId);
}

function updateUserLanguage(userId, lang) {
    db.run('UPDATE users SET language = ? WHERE user_id = ?', [lang, userId]);
    saveDatabase();
}

function updateLastActive(userId) {
    db.run('UPDATE users SET last_active_at = ? WHERE user_id = ?', [new Date().toISOString(), userId]);
    saveDatabase();
}

function checkAndResetDaily(userId) {
    const user = getUser(userId);
    const today = new Date().toISOString().split('T')[0];

    if (user.last_request_date !== today) {
        db.run('UPDATE users SET daily_requests = 0, last_request_date = ? WHERE user_id = ?', [today, userId]);
        saveDatabase();
    }
}

function incrementDailyRequests(userId) {
    db.run('UPDATE users SET daily_requests = daily_requests + 1 WHERE user_id = ?', [userId]);
    saveDatabase();
}

function isPremium(user) {
    if (!user.is_premium) return false;
    if (!user.premium_until) return false;
    return Date.now() < user.premium_until;
}

function canMakeRequest(user) {
    if (isPremium(user)) return true;
    return user.daily_requests < DAILY_LIMIT;
}

function getUserByReferralCode(referralCode) {
    const result = db.exec('SELECT * FROM users WHERE referral_code = ?', [referralCode]);
    if (result.length === 0 || result[0].values.length === 0) return null;

    const columns = result[0].columns;
    const values = result[0].values[0];
    const user = {};
    columns.forEach((col, i) => user[col] = values[i]);
    return user;
}

function incrementReferralCount(referralCode) {
    const referrer = getUserByReferralCode(referralCode);
    if (!referrer) return null;

    const newCount = referrer.referral_count + 1;
    db.run('UPDATE users SET referral_count = ? WHERE user_id = ?', [newCount, referrer.user_id]);

    // Grant premium if 5 referrals reached
    if (newCount >= 5 && !isPremium(referrer)) {
        const premiumUntil = Date.now() + (30 * 24 * 60 * 60 * 1000); // 30 days
        db.run('UPDATE users SET is_premium = 1, premium_until = ?, referral_count = 0 WHERE user_id = ?',
            [premiumUntil, referrer.user_id]);
        saveDatabase();
        return { ...referrer, grantedPremium: true };
    }

    saveDatabase();
    return referrer;
}

function getText(lang, key) {
    return TEXTS[lang]?.[key] || TEXTS['uz'][key];
}

function getTotalUsers() {
    const result = db.exec('SELECT COUNT(*) as count FROM users');
    return result[0].values[0][0];
}

function getPremiumUsers() {
    const result = db.exec('SELECT COUNT(*) as count FROM users WHERE is_premium = 1 AND premium_until > ?', [Date.now()]);
    return result[0].values[0][0];
}

function getActiveUsers(since) {
    const result = db.exec('SELECT COUNT(*) as count FROM users WHERE last_active_at > ?', [since]);
    return result[0].values[0][0];
}

function getAllUserIds() {
    const result = db.exec('SELECT user_id FROM users');
    if (result.length === 0) return [];
    return result[0].values.map(row => row[0]);
}

// ==================== BOT HANDLERS ====================
function setupBotHandlers() {
    // /start command
    bot.onText(/\/start(.*)/, async (msg, match) => {
        const chatId = msg.chat.id;
        const userId = msg.from.id;
        const username = msg.from.username || '';
        const fullName = `${msg.from.first_name || ''} ${msg.from.last_name || ''}`.trim();
        const referralCode = match[1]?.trim().replace(' ', '');

        let user = getUser(userId);

        if (!user) {
            user = createUser(userId, username, fullName, referralCode || null);

            // Process referral
            if (referralCode) {
                const referrer = incrementReferralCount(referralCode);
                if (referrer) {
                    const lang = user.language;
                    await bot.sendMessage(chatId, getText(lang, 'referral_welcome').replace('{name}', referrer.full_name || referrer.username), { parse_mode: 'HTML' });

                    if (referrer.grantedPremium) {
                        await bot.sendMessage(referrer.user_id, getText(referrer.language, 'referral_bonus'), { parse_mode: 'HTML' });
                    }
                }
            }

            // Show language selection for new users
            const keyboard = {
                inline_keyboard: [
                    [
                        { text: '🇺🇿 O\'zbek', callback_data: 'lang_uz' },
                        { text: '🇷🇺 Русский', callback_data: 'lang_ru' },
                        { text: '🇬🇧 English', callback_data: 'lang_en' }
                    ]
                ]
            };

            await bot.sendMessage(chatId, getText('uz', 'choose_lang'), { reply_markup: keyboard });
        } else {
            updateLastActive(userId);
            await bot.sendMessage(chatId, getText(user.language, 'welcome'), { parse_mode: 'HTML' });
        }
    });

    // /language command
    bot.onText(/\/language/, async (msg) => {
        const chatId = msg.chat.id;

        const keyboard = {
            inline_keyboard: [
                [
                    { text: '🇺🇿 O\'zbek', callback_data: 'lang_uz' },
                    { text: '🇷🇺 Русский', callback_data: 'lang_ru' },
                    { text: '🇬🇧 English', callback_data: 'lang_en' }
                ]
            ]
        };

        await bot.sendMessage(chatId, TEXTS.uz.choose_lang, { reply_markup: keyboard });
    });

    // /premium command
    bot.onText(/\/premium/, async (msg) => {
        const chatId = msg.chat.id;
        const userId = msg.from.id;
        let user = getUser(userId);

        if (!user) {
            user = createUser(userId, msg.from.username, `${msg.from.first_name || ''} ${msg.from.last_name || ''}`.trim());
        }

        const lang = user.language;
        const status = isPremium(user) ? getText(lang, 'premium_active') : getText(lang, 'premium_inactive');
        const expiry = isPremium(user)
            ? getText(lang, 'premium_until').replace('{date}', new Date(user.premium_until).toLocaleDateString())
            : '';

        const text = getText(lang, 'premium_status')
            .replace('{status}', status)
            .replace('{expiry}', expiry);

        await bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
    });

    // /referral command
    bot.onText(/\/referral/, async (msg) => {
        const chatId = msg.chat.id;
        const userId = msg.from.id;
        let user = getUser(userId);

        if (!user) {
            user = createUser(userId, msg.from.username, `${msg.from.first_name || ''} ${msg.from.last_name || ''}`.trim());
        }

        const botInfo = await bot.getMe();
        const link = `https://t.me/${botInfo.username}?start=${user.referral_code}`;

        const text = getText(user.language, 'referral_info')
            .replace('{link}', link)
            .replace('{count}', user.referral_count);

        await bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
    });

    // /stats command (Admin only)
    bot.onText(/\/stats/, async (msg) => {
        const chatId = msg.chat.id;
        const userId = msg.from.id;

        if (userId !== ADMIN_ID) {
            return;
        }

        const totalUsers = getTotalUsers();
        const premiumUsers = getPremiumUsers();

        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

        const activeToday = getActiveUsers(oneDayAgo);
        const activeWeek = getActiveUsers(sevenDaysAgo);

        const text = `📊 <b>Bot Statistikasi</b>

👥 Jami foydalanuvchilar: <b>${totalUsers}</b>
💎 Premium foydalanuvchilar: <b>${premiumUsers}</b>

📈 <b>Faollik:</b>
• Oxirgi 24 soat: <b>${activeToday}</b>
• Oxirgi 7 kun: <b>${activeWeek}</b>`;

        await bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
    });

    // /broadcast command (Admin only)
    bot.onText(/\/broadcast (.+)/, async (msg, match) => {
        const chatId = msg.chat.id;
        const userId = msg.from.id;

        if (userId !== ADMIN_ID) {
            return;
        }

        const message = match[1];
        const userIds = getAllUserIds();

        let sent = 0;
        let failed = 0;

        for (const uid of userIds) {
            try {
                await bot.sendMessage(uid, message, { parse_mode: 'HTML' });
                sent++;
            } catch (e) {
                failed++;
            }
            await new Promise(r => setTimeout(r, 50)); // Rate limiting
        }

        await bot.sendMessage(chatId, `✅ Yuborildi: ${sent}\n❌ Xato: ${failed}`);
    });

    // Language selection callback
    bot.on('callback_query', async (query) => {
        const chatId = query.message.chat.id;
        const userId = query.from.id;
        const data = query.data;

        if (data.startsWith('lang_')) {
            const lang = data.replace('lang_', '');

            let user = getUser(userId);
            if (!user) {
                user = createUser(userId, query.from.username, `${query.from.first_name || ''} ${query.from.last_name || ''}`.trim());
            }

            updateUserLanguage(userId, lang);

            await bot.answerCallbackQuery(query.id);
            await bot.deleteMessage(chatId, query.message.message_id);
            await bot.sendMessage(chatId, getText(lang, 'lang_set'), { parse_mode: 'HTML' });
            await bot.sendMessage(chatId, getText(lang, 'welcome'), { parse_mode: 'HTML' });
        }
    });

    // AI message handler
    bot.on('message', async (msg) => {
        // Skip commands
        if (msg.text?.startsWith('/')) return;
        if (!msg.text) return;

        const chatId = msg.chat.id;
        const userId = msg.from.id;

        let user = getUser(userId);
        if (!user) {
            user = createUser(userId, msg.from.username, `${msg.from.first_name || ''} ${msg.from.last_name || ''}`.trim());
        }

        updateLastActive(userId);
        checkAndResetDaily(userId);

        // Refresh user data after reset
        user = getUser(userId);
        const lang = user.language;

        // Check limits
        if (!canMakeRequest(user)) {
            const botInfo = await bot.getMe();
            const link = `https://t.me/${botInfo.username}?start=${user.referral_code}`;

            const text = getText(lang, 'limit_reached')
                .replace('{limit}', DAILY_LIMIT)
                .replace('{link}', link);

            await bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
            return;
        }

        // Show processing message
        const processingMsg = await bot.sendMessage(chatId, getText(lang, 'processing'));

        try {
            // Generate AI response
            const systemPrompt = SYSTEM_PROMPTS[lang] || SYSTEM_PROMPTS['uz'];
            const chat = model.startChat({
                history: [
                    { role: 'user', parts: [{ text: systemPrompt }] },
                    { role: 'model', parts: [{ text: 'Tushundim. Men AI Mirror sifatida strukturali tahlil beraman.' }] }
                ]
            });

            const result = await chat.sendMessage(msg.text);
            let response = result.response.text();

            // Add referral reminder for non-premium users
            if (!isPremium(user)) {
                response += getText(lang, 'share_for_premium');
            }

            // Delete processing message and send response
            await bot.deleteMessage(chatId, processingMsg.message_id);
            await bot.sendMessage(chatId, response, { parse_mode: 'HTML' });

            // Increment daily requests
            incrementDailyRequests(userId);

        } catch (error) {
            console.error('AI Error:', error);
            await bot.deleteMessage(chatId, processingMsg.message_id);
            await bot.sendMessage(chatId, getText(lang, 'error'));
        }
    });
}

// ==================== KEEP-ALIVE SERVER ====================
const app = express();

app.get('/', (req, res) => {
    res.send('🪞 AI Mirror Bot is running!');
});

app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ==================== STARTUP ====================
async function main() {
    try {
        // Initialize database
        await initDatabase();

        // Initialize Gemini AI
        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
        model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

        // Initialize Telegram Bot
        bot = new TelegramBot(BOT_TOKEN, { polling: true });

        // Setup handlers
        setupBotHandlers();

        // Start keep-alive server
        app.listen(PORT, () => {
            console.log(`🌐 Keep-alive server running on port ${PORT}`);
        });

        console.log('🪞 AI Mirror Bot started!');

    } catch (error) {
        console.error('Startup error:', error);
        process.exit(1);
    }
}

main();
