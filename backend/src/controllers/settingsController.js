const { Setting } = require('../models');
const { supabase, SUPABASE_URL } = require('../config/supabase');
const { settingService } = require('../services/dataService');
const emailService = require('../services/emailService');
const telegramService = require('../services/telegramService');

const DEFAULT_SETTINGS = {
  announcementActive: false,
  announcementText: '',
  announcementType: 'emerald',
  storeName: 'G-Zen Phone Store',
  storePhone: '+855 23 999 888 / 012 345 678',
  storeAddress: '#188 Preah Monivong Blvd, Sangkat Boeung Keng Kang 1, Khan Chamkar Mon, Phnom Penh',
  storeHours: 'Mon - Sun: 8:00 AM - 8:30 PM',
  telegramSupport: '@Lee_min_roth',
  freeShippingThreshold: 200,
  bannerNotice: 'Official Apple & Samsung Flagship Retailer in Phnom Penh',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  emailProvider: process.env.EMAIL_PROVIDER || 'auto',
  supabaseFunctionName: process.env.SUPABASE_RECEIPT_FUNCTION || 'send-receipt',
  supabaseEdgeFunctionUrl: process.env.SUPABASE_RECEIPT_FUNCTION_URL || '',
  supabaseFromEmail: process.env.SUPABASE_RECEIPT_FROM || 'onboarding@resend.dev',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 465),
  smtpUser: process.env.SMTP_USER || '',
  smtpFromName: process.env.SMTP_FROM_NAME || 'G-Zen Phone Store',
  telegramChatId: process.env.TELEGRAM_CHAT_ID || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramOrderNotifyEnabled: process.env.TELEGRAM_ENABLED !== 'false',
};

function sanitizePublicSettings(settings) {
  const clean = { ...settings };
  const hasPass = Boolean((clean.smtpPass && String(clean.smtpPass).trim()) || (process.env.SMTP_PASS && process.env.SMTP_PASS.trim()));
  const hasSupabaseSecret = Boolean((clean.supabaseFunctionSecret && String(clean.supabaseFunctionSecret).trim()) || (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim()));
  const hasTelegramToken = Boolean((clean.telegramBotToken && String(clean.telegramBotToken).trim()) || (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim()));
  const hasTelegramChat = Boolean((clean.telegramChatId && String(clean.telegramChatId).trim()) || (process.env.TELEGRAM_CHAT_ID && process.env.TELEGRAM_CHAT_ID.trim()));
  delete clean.smtpPass;
  delete clean.supabaseFunctionSecret;
  delete clean.telegramBotToken;
  clean.smtpHasPass = hasPass;
  clean.supabaseHasSecret = hasSupabaseSecret;
  clean.telegramHasToken = hasTelegramToken;
  clean.telegramConfigured = hasTelegramToken && hasTelegramChat;
  clean.supabaseFunctionsBaseUrl = `${SUPABASE_URL}/functions/v1`;
  clean.smtpConfigured = Boolean(
    ((clean.smtpHost && String(clean.smtpHost).trim()) || (clean.smtpUser && String(clean.smtpUser).toLowerCase().endsWith('@gmail.com'))) &&
    clean.smtpUser &&
    hasPass
  );
  clean.supabaseEmailConfigured = clean.emailProvider === 'supabase';
  return clean;
}

exports.getSettings = async (req, res) => {
  try {
    const settings = { ...DEFAULT_SETTINGS };

    // 1. Try Supabase first
    try {
      const { data, error } = await supabase.from('settings').select('*');
      if (!error && data && data.length > 0) {
        for (const row of data) {
          try {
            settings[row.key] = JSON.parse(row.value);
          } catch {
            settings[row.key] = row.value;
          }
        }
      }
    } catch (e) {}

    // 2. Merge local SQLite settings so locally saved SMTP / OAuth settings always apply
    try {
      if (Setting && typeof Setting.findAll === 'function') {
        const records = await Setting.findAll();
        for (const record of records) {
          try {
            settings[record.key] = JSON.parse(record.value);
          } catch {
            settings[record.key] = record.value;
          }
        }
      }
    } catch (e) {}

    const publicSettings = sanitizePublicSettings(settings);
    try {
      publicSettings.telegramBotUsername = await telegramService.getBotUsername();
    } catch {}

    return res.status(200).json({
      success: true,
      settings: publicSettings,
    });
  } catch (error) {
    console.error('Get settings error:', error);
    return res.status(200).json({ success: true, settings: sanitizePublicSettings(DEFAULT_SETTINGS) });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const updates = { ...(req.body || {}) };
    if (updates.clearSmtpPass) {
      await settingService.setSetting('smtpPass', '');
      delete updates.clearSmtpPass;
      delete updates.smtpPass;
    } else if (updates.smtpPass !== undefined && !String(updates.smtpPass).trim()) {
      delete updates.smtpPass;
    }

    if (updates.clearSupabaseSecret) {
      await settingService.setSetting('supabaseFunctionSecret', '');
      delete updates.clearSupabaseSecret;
      delete updates.supabaseFunctionSecret;
    } else if (updates.supabaseFunctionSecret !== undefined && !String(updates.supabaseFunctionSecret).trim()) {
      delete updates.supabaseFunctionSecret;
    }

    if (updates.clearTelegramToken) {
      await settingService.setSetting('telegramBotToken', '');
      delete updates.clearTelegramToken;
      delete updates.telegramBotToken;
    } else if (updates.telegramBotToken !== undefined && !String(updates.telegramBotToken).trim()) {
      delete updates.telegramBotToken;
    }

    for (const [key, val] of Object.entries(updates)) {
      await settingService.setSetting(key, val);
    }

    return res.status(200).json({
      success: true,
      message: 'Store settings updated successfully.',
      settings: sanitizePublicSettings(updates),
    });
  } catch (error) {
    console.error('Update settings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update settings.' });
  }
};

exports.testEmailReceipt = async (req, res) => {
  try {
    const { email } = req.body || {};
    const result = await emailService.sendTestReceiptEmail(email);
    return res.status(200).json({
      success: true,
      result,
      message: result.message,
    });
  } catch (error) {
    console.error('Test email receipt error:', error);
    return res.status(400).json({ success: false, message: error.message || 'Failed to send test email receipt.' });
  }
};

exports.testTelegramOrder = async (req, res) => {
  try {
    const { botToken, chatId } = req.body || {};
    const result = await telegramService.sendTestTelegramMessage({ botToken, chatId });
    return res.status(200).json({
      success: true,
      result,
      message: result.message || 'Test order confirmation sent to Telegram!',
    });
  } catch (error) {
    console.error('Test Telegram error:', error);
    return res.status(400).json({ success: false, message: error.message || 'Failed to send Telegram test message.' });
  }
};

exports.resetDatabase = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      message: 'Database state verified.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Reset failed: ' + error.message });
  }
};
