const nodemailer = require('nodemailer');
const { settingService, userService } = require('./dataService');
const { supabase, SUPABASE_URL } = require('../config/supabase');

let cachedEtherealAccount = null;

const escapeHtml = (value) => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const formatCurrency = (amount) => {
  const num = Number(amount || 0);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatDateTime = (dateValue) => {
  try {
    return new Date(dateValue || Date.now()).toLocaleString('en-US', {
      timeZone: 'Asia/Phnom_Penh',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(dateValue || Date.now()).toISOString();
  }
};

async function getStoreAndMailConfig() {
  const settings = {
    storeName: 'G-Zen Phone Store',
    storePhone: '+855 23 999 888 / 012 345 678',
    storeAddress: '#188 Preah Monivong Blvd, Sangkat Boeung Keng Kang 1, Khan Chamkar Mon, Phnom Penh',
    telegramSupport: '@Lee_min_roth',
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    smtpHost: (process.env.SMTP_HOST || '').trim(),
    smtpPort: Number(process.env.SMTP_PORT || 0) || 465,
    smtpSecure: process.env.SMTP_SECURE,
    smtpUser: (process.env.SMTP_USER || '').trim(),
    smtpPass: (process.env.SMTP_PASS || '').trim(),
    smtpFromName: (process.env.SMTP_FROM_NAME || '').trim(),
    smtpFromEmail: (process.env.SMTP_FROM || '').trim(),
    emailProvider: (process.env.EMAIL_PROVIDER || 'auto').trim().toLowerCase(),
    supabaseFunctionName: (process.env.SUPABASE_RECEIPT_FUNCTION || 'send-receipt').trim(),
    supabaseEdgeFunctionUrl: (process.env.SUPABASE_RECEIPT_FUNCTION_URL || '').trim(),
    supabaseFunctionSecret: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    supabaseFromEmail: (process.env.SUPABASE_RECEIPT_FROM || '').trim(),
  };

  try {
    const [
      dbStoreName,
      dbStorePhone,
      dbStoreAddress,
      dbTelegram,
      dbSmtpHost,
      dbSmtpPort,
      dbSmtpUser,
      dbSmtpPass,
      dbSmtpFromName,
      dbEmailProvider,
      dbSupabaseFunctionName,
      dbSupabaseEdgeFunctionUrl,
      dbSupabaseFunctionSecret,
      dbSupabaseFromEmail,
    ] = await Promise.all([
      settingService.getSetting('storeName'),
      settingService.getSetting('storePhone'),
      settingService.getSetting('storeAddress'),
      settingService.getSetting('telegramSupport'),
      settingService.getSetting('smtpHost'),
      settingService.getSetting('smtpPort'),
      settingService.getSetting('smtpUser'),
      settingService.getSetting('smtpPass'),
      settingService.getSetting('smtpFromName'),
      settingService.getSetting('emailProvider'),
      settingService.getSetting('supabaseFunctionName'),
      settingService.getSetting('supabaseEdgeFunctionUrl'),
      settingService.getSetting('supabaseFunctionSecret'),
      settingService.getSetting('supabaseFromEmail'),
    ]);

    if (dbStoreName) settings.storeName = String(dbStoreName);
    if (dbStorePhone) settings.storePhone = String(dbStorePhone);
    if (dbStoreAddress) settings.storeAddress = String(dbStoreAddress);
    if (dbTelegram) settings.telegramSupport = String(dbTelegram);

    // DB SMTP settings fill in whenever env vars aren't set, or override when user sets them via Admin
    if (dbSmtpHost && !settings.smtpHost) settings.smtpHost = String(dbSmtpHost).trim();
    if (dbSmtpPort && !process.env.SMTP_PORT) settings.smtpPort = Number(dbSmtpPort) || 465;
    if (dbSmtpUser && !settings.smtpUser) settings.smtpUser = String(dbSmtpUser).trim();
    if (dbSmtpPass && !settings.smtpPass) settings.smtpPass = String(dbSmtpPass).trim();
    if (dbSmtpFromName && !settings.smtpFromName) settings.smtpFromName = String(dbSmtpFromName).trim();

    if (dbEmailProvider && !process.env.EMAIL_PROVIDER) settings.emailProvider = String(dbEmailProvider).trim().toLowerCase();
    if (dbSupabaseFunctionName && !process.env.SUPABASE_RECEIPT_FUNCTION) settings.supabaseFunctionName = String(dbSupabaseFunctionName).trim();
    if (dbSupabaseEdgeFunctionUrl && !process.env.SUPABASE_RECEIPT_FUNCTION_URL) settings.supabaseEdgeFunctionUrl = String(dbSupabaseEdgeFunctionUrl).trim();
    if (dbSupabaseFunctionSecret && !process.env.SUPABASE_SERVICE_ROLE_KEY) settings.supabaseFunctionSecret = String(dbSupabaseFunctionSecret).trim();
    if (dbSupabaseFromEmail && !process.env.SUPABASE_RECEIPT_FROM) settings.supabaseFromEmail = String(dbSupabaseFromEmail).trim();
  } catch (err) {
    console.warn('[emailService] Could not load DB settings:', err.message);
  }

  if (!settings.supabaseEdgeFunctionUrl) {
    const cleanFn = String(settings.supabaseFunctionName || 'send-receipt').replace(/^\/+/, '');
    settings.supabaseDefaultFunctionUrl = `${SUPABASE_URL}/functions/v1/${cleanFn}`;
  } else {
    settings.supabaseDefaultFunctionUrl = settings.supabaseEdgeFunctionUrl;
  }

  if (!settings.smtpHost && settings.smtpUser.toLowerCase().endsWith('@gmail.com')) {
    settings.smtpHost = 'smtp.gmail.com';
  }
  if (settings.smtpHost.toLowerCase().includes('gmail') && settings.smtpPass) {
    settings.smtpPass = settings.smtpPass.replace(/\s+/g, '');
  }
  if (!settings.smtpFromName) {
    settings.smtpFromName = settings.storeName;
  }
  if (!settings.smtpFromEmail) {
    settings.smtpFromEmail = settings.smtpUser || 'receipts@gzenphone.kh';
  }

  return settings;
}

function resolveDeliveryEta(deliveryMethod) {
  switch (deliveryMethod) {
    case 'Store Pickup':
      return 'Ready in 15 mins at Toul Kork Showroom';
    case 'VET Express':
    case 'J&T Express':
      return '1-2 Business Days (Cambodia Nationwide)';
    default:
      return 'Today in 1-2 Hours (Phnom Penh Express)';
  }
}

function renderOrderReceiptHtml(order, config = {}, options = {}) {
  const storeName = config.storeName || 'G-Zen Phone Store';
  const storePhone = config.storePhone || '+855 23 999 888';
  const storeAddress = config.storeAddress || '#188 Preah Monivong Blvd, BKK1, Phnom Penh';
  const frontendUrl = (config.frontendUrl || 'http://localhost:5173').replace(/\/+$/, '');

  const shipping = order.shippingAddress || {};
  const deliveryMethod = shipping.deliveryMethod || 'Phnom Penh Express';
  const courierBranch = shipping.courierBranch || '';
  const recipientEmail = options.recipientEmail || shipping.receiptEmail || shipping.email || order.guestInfo?.email || '';
  const isPaid = order.paymentStatus === 'Paid';
  const isCod = order.paymentMethod === 'Cash on Delivery';

  const statusBadgeBg = isPaid ? '#dcfce7' : '#fef3c7';
  const statusBadgeText = isPaid ? '#166534' : '#92400e';
  const statusLabel = isPaid
    ? 'PAID — OFFICIAL RECEIPT'
    : (isCod ? 'CONFIRMED — CASH ON DELIVERY' : 'RESERVED — AWAITING PAYMENT');

  const itemsRows = (order.items || []).map((item) => {
    const qty = Number(item.quantity || 1);
    const price = Number(item.price || 0);
    const lineTotal = price * qty;
    return `
      <tr>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">
          ${escapeHtml(item.name || 'Device / Accessory')}
          <div style="font-size:11px;font-weight:400;color:#64748b;margin-top:2px;">
            ${escapeHtml(item.category || 'Official Warranty')} • Qty: ${qty} × ${formatCurrency(price)}
          </div>
        </td>
        <td align="right" style="padding:12px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:700;white-space:nowrap;">
          ${formatCurrency(lineTotal)}
        </td>
      </tr>
    `;
  }).join('');

  const deliveryFeeNum = Number(order.deliveryFee || 0);
  const deliveryFeeLabel = deliveryFeeNum === 0 ? 'FREE ($0.00)' : formatCurrency(deliveryFeeNum);
  const trackUrl = `${frontendUrl}/order-success/${encodeURIComponent(order.orderNumber)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Receipt ${escapeHtml(order.orderNumber)} — ${escapeHtml(storeName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 25px rgba(15,23,42,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#064e3b 100%);padding:28px 28px 24px;color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">
                      ${escapeHtml(storeName)}
                    </div>
                    <div style="font-size:12px;color:#a7f3d0;margin-top:4px;">
                      Official Purchase Receipt &amp; Warranty Record • Cambodia
                    </div>
                  </td>
                  <td align="right" valign="top">
                    <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:${statusBadgeBg};color:${statusBadgeText};font-size:11px;font-weight:800;letter-spacing:0.04em;">
                      ${statusLabel}
                    </span>
                  </td>
                </tr>
              </table>

              <div style="margin-top:18px;padding:12px 14px;background-color:rgba(255,255,255,0.08);border-radius:10px;border:1px solid rgba(255,255,255,0.14);">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="font-size:12px;color:#cbd5e1;">
                      Order Number: <strong style="color:#ffffff;font-family:monospace;font-size:14px;">${escapeHtml(order.orderNumber)}</strong>
                    </td>
                    <td align="right" style="font-size:12px;color:#cbd5e1;">
                      Date: <strong style="color:#ffffff;">${escapeHtml(formatDateTime(order.createdAt))}</strong>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>

          <!-- Customer & Delivery Details -->
          <tr>
            <td style="padding:24px 28px 8px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td width="50%" valign="top" style="padding:16px;border-right:1px solid #e2e8f0;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:6px;">
                      Customer &amp; Delivery
                    </div>
                    <div style="font-size:13px;font-weight:700;color:#0f172a;">${escapeHtml(shipping.fullName || 'Customer')}</div>
                    <div style="font-size:12px;color:#334155;margin-top:2px;">${escapeHtml(shipping.phone || '')}</div>
                    ${recipientEmail ? `<div style="font-size:12px;color:#059669;margin-top:2px;">${escapeHtml(recipientEmail)}</div>` : ''}
                    <div style="font-size:12px;color:#475569;margin-top:8px;">
                      <strong>Location:</strong> ${escapeHtml(shipping.district || 'Phnom Penh')}
                    </div>
                    <div style="font-size:12px;color:#475569;margin-top:2px;">
                      ${escapeHtml(shipping.addressNote || '')}
                    </div>
                  </td>
                  <td width="50%" valign="top" style="padding:16px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:6px;">
                      Courier &amp; Payment
                    </div>
                    <div style="font-size:12px;color:#0f172a;">
                      <strong>Courier:</strong> ${escapeHtml(deliveryMethod)}
                    </div>
                    ${courierBranch ? `<div style="font-size:12px;color:#b45309;margin-top:2px;"><strong>Branch:</strong> ${escapeHtml(courierBranch)}</div>` : ''}
                    <div style="font-size:11px;color:#64748b;margin-top:2px;">
                      ${escapeHtml(resolveDeliveryEta(deliveryMethod))}
                    </div>
                    <div style="font-size:12px;color:#0f172a;margin-top:10px;">
                      <strong>Payment:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})
                    </div>
                    ${order.transactionRef ? `<div style="font-size:11px;color:#475569;font-family:monospace;margin-top:2px;">Ref: ${escapeHtml(order.transactionRef)}</div>` : ''}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Order Items -->
          <tr>
            <td style="padding:16px 28px;">
              <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin-bottom:8px;">
                Purchased Items
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:2px solid #0f172a;">
                ${itemsRows}
              </table>

              <!-- Totals -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:14px;">
                <tr>
                  <td style="padding:4px 10px;font-size:13px;color:#64748b;">Subtotal</td>
                  <td align="right" style="padding:4px 10px;font-size:13px;font-weight:600;color:#0f172a;">${formatCurrency(order.subtotal)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 10px;font-size:13px;color:#64748b;">Delivery (${escapeHtml(deliveryMethod)})</td>
                  <td align="right" style="padding:4px 10px;font-size:13px;font-weight:600;color:#059669;">${deliveryFeeLabel}</td>
                </tr>
                <tr>
                  <td style="padding:12px 10px 4px;border-top:2px solid #e2e8f0;font-size:16px;font-weight:800;color:#0f172a;">Total Amount</td>
                  <td align="right" style="padding:12px 10px 4px;border-top:2px solid #e2e8f0;font-size:18px;font-weight:900;color:#059669;">${formatCurrency(order.totalAmount)}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- CTA -->
          <tr>
            <td align="center" style="padding:8px 28px 24px;">
              <a href="${trackUrl}" style="display:inline-block;padding:12px 24px;border-radius:10px;background-color:#10b981;color:#022c22;font-size:13px;font-weight:800;text-decoration:none;">
                Track Order &amp; View Receipt Online
              </a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;padding:18px 28px;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#64748b;line-height:1.6;">
              <div><strong style="color:#0f172a;">${escapeHtml(storeName)}</strong> • 1-Year Official Cambodia Warranty</div>
              <div>${escapeHtml(storeAddress)}</div>
              <div>Tel: ${escapeHtml(storePhone)} • Telegram: ${escapeHtml(config.telegramSupport || '@Lee_min_roth')}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderOrderReceiptText(order, config = {}, options = {}) {
  const storeName = config.storeName || 'G-Zen Phone Store';
  const shipping = order.shippingAddress || {};
  const lines = [
    `${storeName} - Official Order Receipt`,
    `========================================`,
    `Order Number: ${order.orderNumber}`,
    `Date: ${formatDateTime(order.createdAt)}`,
    `Payment: ${order.paymentMethod} (${order.paymentStatus})`,
    order.transactionRef ? `Transaction Ref: ${order.transactionRef}` : null,
    `Customer: ${shipping.fullName || ''} (${shipping.phone || ''})`,
    options.recipientEmail ? `Email: ${options.recipientEmail}` : null,
    `Delivery: ${shipping.deliveryMethod || 'Phnom Penh Express'} -> ${shipping.district || ''}`,
    shipping.courierBranch ? `Courier Branch: ${shipping.courierBranch}` : null,
    `Address: ${shipping.addressNote || ''}`,
    ``,
    `Items:`,
    ...(order.items || []).map(
      (i) => `- ${i.name} x${i.quantity} = ${formatCurrency(Number(i.price || 0) * Number(i.quantity || 1))}`
    ),
    ``,
    `Subtotal: ${formatCurrency(order.subtotal)}`,
    `Delivery Fee: ${Number(order.deliveryFee || 0) === 0 ? 'FREE ($0.00)' : formatCurrency(order.deliveryFee)}`,
    `TOTAL: ${formatCurrency(order.totalAmount)}`,
    ``,
    `Thank you for shopping with ${storeName}!`,
  ].filter(Boolean);

  return lines.join('\n');
}

async function createMailTransporter(config) {
  if (config.smtpHost && config.smtpUser && config.smtpPass) {
    const port = Number(config.smtpPort) || 465;
    const secure = config.smtpSecure !== undefined
      ? String(config.smtpSecure).toLowerCase() === 'true'
      : port === 465;

    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port,
      secure,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPass,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    return {
      mode: 'smtp',
      transporter,
      from: `"${config.smtpFromName}" <${config.smtpFromEmail}>`,
    };
  }

  // Fallback: Ethereal test mailbox when live SMTP isn't configured yet
  if (!cachedEtherealAccount) {
    cachedEtherealAccount = await Promise.race([
      nodemailer.createTestAccount(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Ethereal timeout')), 3500)),
    ]);
  }

  const transporter = nodemailer.createTransport({
    host: cachedEtherealAccount.smtp.host,
    port: cachedEtherealAccount.smtp.port,
    secure: cachedEtherealAccount.smtp.secure,
    auth: {
      user: cachedEtherealAccount.user,
      pass: cachedEtherealAccount.pass,
    },
    connectionTimeout: 4000,
    greetingTimeout: 4000,
    socketTimeout: 5000,
  });

  return {
    mode: 'ethereal',
    transporter,
    from: `"${config.smtpFromName}" <${cachedEtherealAccount.user}>`,
  };
}

async function resolveRecipientEmail(order, explicitEmail) {
  const shipping = order?.shippingAddress || {};
  const candidates = [
    explicitEmail,
    shipping.receiptEmail,
    shipping.email,
    order?.guestInfo?.email,
  ];

  for (const c of candidates) {
    if (c && typeof c === 'string' && c.includes('@')) {
      return c.trim().toLowerCase();
    }
  }

  if (order?.userId) {
    try {
      const user = await userService.findById(order.userId);
      if (user?.email) {
        return user.email.trim().toLowerCase();
      }
    } catch {}
  }

  return '';
}

async function sendOrderReceiptEmail(order, options = {}) {
  const config = await getStoreAndMailConfig();
  const recipientEmail = await resolveRecipientEmail(order, options.recipientEmail);
  const receiptUrlPath = `/api/orders/receipt/${encodeURIComponent(order.orderNumber)}`;

  if (!recipientEmail) {
    return {
      sent: false,
      mode: 'skipped',
      recipientEmail: '',
      receiptUrl: receiptUrlPath,
      previewUrl: null,
      message: 'No customer email address provided for this order.',
    };
  }

  const subject = options.isPaymentConfirmation
    ? `[${config.storeName}] Payment Confirmed Receipt — ${order.orderNumber}`
    : `[${config.storeName}] Order Receipt — ${order.orderNumber}`;

  const html = renderOrderReceiptHtml(order, config, { recipientEmail });
  const text = renderOrderReceiptText(order, config, { recipientEmail });

  // 1. Try Supabase Edge Function if configured as primary provider
  const useSupabase = config.emailProvider === 'supabase';
  if (useSupabase) {
    const fnRes = await supabase.invokeFunction(
      config.supabaseFunctionName || 'send-receipt',
      {
        to: recipientEmail,
        subject,
        html,
        text,
        orderNumber: order.orderNumber,
        storeName: config.storeName,
        fromEmail: config.supabaseFromEmail || undefined,
      },
      {
        functionUrl: config.supabaseEdgeFunctionUrl || undefined,
        bearerToken: config.supabaseFunctionSecret || undefined,
        timeoutMs: 6500,
      }
    );

    if (!fnRes.error && fnRes.data?.success !== false) {
      await supabase.logEmailReceipt({
        orderNumber: order.orderNumber,
        recipientEmail,
        receiptType: options.isPaymentConfirmation ? 'payment_confirmed' : 'order_receipt',
        provider: fnRes.data?.provider || 'supabase-edge',
        status: 'sent',
        externalId: fnRes.data?.messageId || null,
      });

      console.log(`[emailService] Receipt (supabase) for ${order.orderNumber} -> ${recipientEmail}`);
      return {
        sent: true,
        deliveredToInbox: true,
        mode: 'supabase',
        provider: fnRes.data?.provider || 'supabase-edge',
        recipientEmail,
        messageId: fnRes.data?.messageId || null,
        previewUrl: null,
        receiptUrl: receiptUrlPath,
        sentAt: new Date().toISOString(),
        message: fnRes.data?.message || `Official receipt email sent via Supabase to ${recipientEmail}!`,
      };
    }

    const errMsg = fnRes.error?.message || fnRes.data?.message || `HTTP ${fnRes.status || 503}`;
    console.warn(`[emailService] Supabase Edge Function failed for ${order.orderNumber}:`, errMsg);
    if (options.throwOnSmtpError) {
      throw new Error(`Supabase Edge Function failed (${fnRes.endpoint}): ${errMsg}`);
    }
    return {
      sent: false,
      deliveredToInbox: false,
      mode: 'preview',
      recipientEmail,
      previewUrl: null,
      receiptUrl: receiptUrlPath,
      sentAt: new Date().toISOString(),
      error: errMsg,
      message: `Supabase mail function unavailable (${errMsg}). Printable receipt ready.`,
    };
  }

  try {
    const { mode, transporter, from } = await createMailTransporter(config);
    const info = await transporter.sendMail({
      from,
      to: recipientEmail,
      subject,
      text,
      html,
    });

    if (mode === 'smtp') {
      await supabase.logEmailReceipt({
        orderNumber: order.orderNumber,
        recipientEmail,
        receiptType: options.isPaymentConfirmation ? 'payment_confirmed' : 'order_receipt',
        provider: 'smtp',
        status: 'sent',
        externalId: info.messageId || null,
      });
    }

    const previewUrl = mode === 'ethereal' ? nodemailer.getTestMessageUrl(info) || null : null;
    console.log(`[emailService] Receipt (${mode}) for ${order.orderNumber} -> ${recipientEmail}${previewUrl ? ` | Preview: ${previewUrl}` : ''}`);

    return {
      sent: true,
      deliveredToInbox: mode === 'smtp',
      mode,
      recipientEmail,
      messageId: info.messageId,
      previewUrl,
      receiptUrl: receiptUrlPath,
      sentAt: new Date().toISOString(),
      message: mode === 'smtp'
        ? `Receipt email delivered to ${recipientEmail}'s inbox!`
        : `Test preview created for ${recipientEmail} (live Gmail/SMTP or Supabase mailer not configured yet).`,
    };
  } catch (err) {
    console.warn(`[emailService] Delivery fallback for ${order.orderNumber}:`, err.message);
    if (options.throwOnSmtpError && config.smtpHost && config.smtpUser && config.smtpPass) {
      throw new Error(`SMTP delivery failed: ${err.message}`);
    }
    return {
      sent: false,
      deliveredToInbox: false,
      mode: 'preview',
      recipientEmail,
      previewUrl: null,
      receiptUrl: receiptUrlPath,
      sentAt: new Date().toISOString(),
      error: err.message,
      message: (config.smtpHost && config.smtpUser && config.smtpPass)
        ? `SMTP send failed (${err.message}). Printable receipt is ready.`
        : `Digital receipt ready to view/print for ${recipientEmail}.`,
    };
  }
}

async function sendTestReceiptEmail(toEmail) {
  const cleanTo = String(toEmail || '').trim().toLowerCase();
  if (!cleanTo || !cleanTo.includes('@')) {
    throw new Error('Please enter a valid recipient email address for testing.');
  }

  const sampleOrder = {
    orderNumber: `GZ-TEST-${Date.now().toString().slice(-4)}`,
    createdAt: new Date().toISOString(),
    subtotal: 1299,
    deliveryFee: 2.5,
    totalAmount: 1301.5,
    paymentMethod: 'KHQR',
    paymentStatus: 'Paid',
    transactionRef: 'BAKONG-TEST-RECEIPT',
    shippingAddress: {
      fullName: 'G-Zen Test Customer',
      phone: '+855 12 888 999',
      district: 'Siem Reap',
      deliveryMethod: 'VET Express',
      courierBranch: 'VET Old Market',
      addressNote: 'Receipt SMTP Test Verification',
      receiptEmail: cleanTo,
    },
    items: [
      {
        name: 'Apple iPhone 16 Pro Max (256GB)',
        category: 'Smartphones',
        price: 1299,
        quantity: 1,
      },
    ],
  };

  return await sendOrderReceiptEmail(sampleOrder, {
    recipientEmail: cleanTo,
    isPaymentConfirmation: true,
    throwOnSmtpError: true,
  });
}

module.exports = {
  getStoreAndMailConfig,
  renderOrderReceiptHtml,
  renderOrderReceiptText,
  sendOrderReceiptEmail,
  sendTestReceiptEmail,
  resolveRecipientEmail,
};
