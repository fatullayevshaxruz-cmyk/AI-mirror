# 🪞 AI Mirror Bot

Shaxsiy o'sish va biznes tahlilchisi Telegram bot — foydalanuvchilarga ularning sohalari bo'yicha Gemini AI yordamida hyper-personalized tahlil beradi.

## 🚀 Xususiyatlar

- 🤖 **Gemini AI** — Google Gemini 2.0 Flash modeli
- 🌍 **Ko'p tilli** — O'zbek, Rus, Ingliz
- 💎 **Premium tizim** — Cheksiz so'rovlar
- 👥 **Referal** — 5 do'st = 1 oy bepul premium
- 📊 **Admin panel** — Statistika va broadcast

## 📋 O'rnatish

### 1. `.env` faylini yarating

```bash
cp .env.example .env
```

### 2. `.env` faylini to'ldiring

```env
BOT_TOKEN=your_telegram_bot_token
GEMINI_API_KEY=your_gemini_api_key
ADMIN_ID=your_telegram_user_id
PORT=3000
```

**API kalitlarini olish:**
- **BOT_TOKEN**: [@BotFather](https://t.me/BotFather) orqali
- **GEMINI_API_KEY**: [Google AI Studio](https://aistudio.google.com/apikey)
- **ADMIN_ID**: [@userinfobot](https://t.me/userinfobot) orqali

### 3. Botni ishga tushiring

```bash
npm start
```

## 🎮 Komandalar

| Komanda | Tavsif |
|---------|--------|
| `/start` | Botni boshlash |
| `/language` | Tilni o'zgartirish |
| `/premium` | Premium status |
| `/referral` | Referal link |
| `/stats` | Admin statistika |
| `/broadcast [xabar]` | Broadcast (admin) |

## 🌐 Render.com da Deploy

1. GitHub'ga push qiling
2. Render.com'da yangi Web Service yarating
3. Environment variables sozlang
4. Build: `npm install`
5. Start: `npm start`

## 📄 Litsenziya

MIT
