const { settingService, userService, orderService, repairService } = require('./dataService');
const emailService = require('./emailService');
const { emitOrderUpdate } = require('./orderEvents');

let cachedBotUsername = '';

const escapeHtml = (value) => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

async function getTelegramConfig(overrides = {}) {
  const config = {
    storeName: 'G-Zen Phone Store',
    botToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    chatId: (process.env.TELEGRAM_CHAT_ID || '').trim(),
    topicId: (process.env.TELEGRAM_TOPIC_ID || '').trim(),
    enabled: process.env.TELEGRAM_ENABLED !== 'false',
  };

  try {
    const [dbStoreName, dbBotToken, dbChatId, dbTopicId, dbEnabled] = await Promise.all([
      settingService.getSetting('storeName'),
      settingService.getSetting('telegramBotToken'),
      settingService.getSetting('telegramChatId'),
      settingService.getSetting('telegramTopicId'),
      settingService.getSetting('telegramOrderNotifyEnabled'),
    ]);

    if (dbStoreName) config.storeName = String(dbStoreName);
    if (dbBotToken && !config.botToken) config.botToken = String(dbBotToken).trim();
    if (dbChatId && !config.chatId) config.chatId = String(dbChatId).trim();
    if (dbTopicId && !config.topicId) config.topicId = String(dbTopicId).trim();
    if (dbEnabled !== null && dbEnabled !== undefined && process.env.TELEGRAM_ENABLED === undefined) {
      config.enabled = Boolean(dbEnabled);
    }
  } catch (err) {
    console.warn('[telegramService] Could not load DB settings:', err.message);
  }

  if (overrides.botToken) config.botToken = String(overrides.botToken).trim();
  if (overrides.chatId) config.chatId = String(overrides.chatId).trim();
  if (overrides.topicId !== undefined) config.topicId = String(overrides.topicId).trim();

  return config;
}

async function callTelegramApi(botToken, method, payload = {}, timeoutMs = 8000) {
  const endpoint = `https://api.telegram.org/bot${botToken}/${method}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    throw new Error(data.description || `Telegram API error (HTTP ${resp.status})`);
  }
  return data.result;
}

function buildOrderInlineKeyboard(order, backContext = null) {
  if (!order || !order.id) return undefined;
  const id = order.id;
  const status = order.status || 'Pending';
  const isPaid = order.paymentStatus === 'Paid';

  const rows = [];
  if (status !== 'Delivered' && status !== 'Cancelled' && status !== 'Refunded') {
    if (!isPaid || status === 'Pending') {
      rows.push([
        { text: '✅ Confirm & Paid', callback_data: `ord:confirm:${id}` },
        { text: '❌ Cancel', callback_data: `ord:cancel:${id}` },
      ]);
    }
    if (status === 'Pending' || status === 'QC Testing') {
      rows.push([
        { text: '🚚 Out for Delivery', callback_data: `ord:deliver:${id}` },
        { text: '📦 Delivered', callback_data: `ord:done:${id}` },
      ]);
    } else if (status === 'Out for Delivery') {
      rows.push([
        { text: '📦 Mark Delivered', callback_data: `ord:done:${id}` },
      ]);
    }
  }

  if (backContext && backContext.filter) {
    rows.push([
      { text: '⬅️ Back to List', callback_data: `ord:list:${backContext.filter}:${backContext.page || 1}` },
    ]);
  }

  return rows.length ? { inline_keyboard: rows } : undefined;
}

function buildCustomerInlineKeyboard(order) {
  if (!order || !order.id) return undefined;
  return {
    inline_keyboard: [
      [{ text: '🔄 Refresh Order Status', callback_data: `cust:refresh:${order.id}` }],
    ],
  };
}

async function sendTelegramMessage(text, configOverrides = {}, extraPayload = {}) {
  const config = await getTelegramConfig(configOverrides);

  if (!config.enabled) {
    return { sent: false, mode: 'disabled', message: 'Telegram order notifications are disabled.' };
  }
  if (!config.botToken || !config.chatId) {
    return {
      sent: false,
      mode: 'unconfigured',
      message: 'Telegram Bot Token or Chat ID is not configured yet.',
    };
  }

  const threadPayload = config.topicId && /^\d+$/.test(config.topicId)
    ? { message_thread_id: Number(config.topicId) }
    : {};

  const result = await callTelegramApi(config.botToken, 'sendMessage', {
    chat_id: config.chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...threadPayload,
    ...extraPayload,
  });

  return {
    sent: true,
    mode: 'telegram',
    messageId: result?.message_id || null,
    chatId: config.chatId,
    sentAt: new Date().toISOString(),
    message: 'Telegram confirmation sent!',
  };
}

async function formatOrderTelegramMessage(order, options = {}, storeName = 'G-Zen Phone Store') {
  const shipping = order.shippingAddress || {};
  const isPaid = order.paymentStatus === 'Paid';
  const event = options.event || (isPaid ? 'paid' : 'created');

  let header = `🛒 <b>NEW ORDER RECEIVED</b>`;
  if (order.status === 'Cancelled') {
    header = `❌ <b>ORDER CANCELLED</b>`;
  } else if (order.status === 'Delivered') {
    header = `📦 <b>ORDER DELIVERED</b>`;
  } else if (order.status === 'Out for Delivery') {
    header = `🚚 <b>OUT FOR DELIVERY</b>`;
  } else if (event === 'paid' || isPaid) {
    header = `✅ <b>ORDER PAYMENT CONFIRMED</b>`;
  } else if (event === 'status' && order.status) {
    header = `📦 <b>ORDER STATUS: ${escapeHtml(order.status.toUpperCase())}</b>`;
  }

  let customerTelegram = '';
  if (order.userId) {
    try {
      const meta = await userService.getProfileMeta(order.userId);
      if (meta?.telegramHandle) {
        customerTelegram = meta.telegramHandle.startsWith('@')
          ? meta.telegramHandle
          : `@${meta.telegramHandle}`;
      }
    } catch {}
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const itemLines = items.map((item) => {
    const qty = Number(item.quantity || 1);
    const lineTotal = Number(item.price || 0) * qty;
    return `• <b>${escapeHtml(item.name)}</b> × ${qty} — ${formatCurrency(lineTotal)}`;
  });

  const deliveryMethod = shipping.deliveryMethod || 'Phnom Penh Express';
  const district = shipping.district || 'Phnom Penh';
  const branch = shipping.courierBranch ? ` (${escapeHtml(shipping.courierBranch)})` : '';
  const email = shipping.receiptEmail || shipping.email || order.guestInfo?.email || '';

  const lines = [
    header,
    `<i>${escapeHtml(storeName)}</i>`,
    ``,
    `<b>Order:</b> <code>${escapeHtml(order.orderNumber)}</code>`,
    `<b>Status:</b> ${escapeHtml(order.status || 'Pending')}`,
    `<b>Payment:</b> ${escapeHtml(order.paymentMethod || 'KHQR')} (<b>${escapeHtml(order.paymentStatus || 'Pending')}</b>)`,
    order.transactionRef ? `<b>Ref:</b> <code>${escapeHtml(order.transactionRef)}</code>` : null,
    ``,
    `👤 <b>Customer:</b> ${escapeHtml(shipping.fullName || 'Customer')}`,
    shipping.phone ? `📞 <b>Phone:</b> ${escapeHtml(shipping.phone)}` : null,
    email ? `📧 <b>Email:</b> ${escapeHtml(email)}` : null,
    customerTelegram ? `💬 <b>Telegram:</b> ${escapeHtml(customerTelegram)}` : null,
    `🚚 <b>Delivery:</b> ${escapeHtml(deliveryMethod)} → ${escapeHtml(district)}${branch}`,
    shipping.addressNote ? `📍 <b>Address:</b> ${escapeHtml(shipping.addressNote)}` : null,
    ``,
    `<b>Items:</b>`,
    ...itemLines,
    ``,
    `Subtotal: ${formatCurrency(order.subtotal)}`,
    `Delivery Fee: ${Number(order.deliveryFee || 0) === 0 ? 'FREE ($0.00)' : formatCurrency(order.deliveryFee)}`,
    `💰 <b>TOTAL: ${formatCurrency(order.totalAmount)}</b>`,
    ``,
    `🕒 ${escapeHtml(formatDateTime(order.createdAt))}`,
  ].filter((line) => line !== null);

  return lines.join('\n');
}

async function sendOrderConfirmation(order, options = {}) {
  try {
    const config = await getTelegramConfig();
    if (!config.enabled || !config.botToken || !config.chatId) {
      return {
        sent: false,
        mode: config.enabled ? 'unconfigured' : 'disabled',
        message: 'Telegram bot not configured.',
      };
    }

    const text = await formatOrderTelegramMessage(order, options, config.storeName);
    const replyMarkup = buildOrderInlineKeyboard(order);
    const result = await sendTelegramMessage(
      text,
      config,
      replyMarkup ? { reply_markup: replyMarkup } : {}
    );
    console.log(`[telegramService] Order confirmation sent for ${order.orderNumber} -> chat ${config.chatId}`);
    return result;
  } catch (err) {
    console.warn(`[telegramService] Failed for ${order?.orderNumber || 'order'}:`, err.message);
    return {
      sent: false,
      mode: 'error',
      error: err.message,
      message: `Telegram notification failed: ${err.message}`,
    };
  }
}

async function sendTestTelegramMessage({ botToken, chatId } = {}) {
  const config = await getTelegramConfig({ botToken, chatId });
  if (!config.botToken || !config.chatId) {
    throw new Error('Please provide both Telegram Bot Token and Chat ID.');
  }

  const sampleOrder = {
    orderNumber: `GZ-TG-${Date.now().toString().slice(-4)}`,
    status: 'QC Testing',
    paymentMethod: 'KHQR',
    paymentStatus: 'Paid',
    transactionRef: 'BAKONG-TEST-TG',
    subtotal: 1299,
    deliveryFee: 0,
    totalAmount: 1299,
    createdAt: new Date().toISOString(),
    shippingAddress: {
      fullName: 'G-Zen Test Customer',
      phone: '+855 12 888 999',
      receiptEmail: 'customer@gmail.com',
      deliveryMethod: 'Phnom Penh Express',
      district: 'BKK1',
      addressNote: '#188 Preah Monivong Blvd',
    },
    items: [
      { name: 'Apple iPhone 16 Pro Max (256GB)', price: 1299, quantity: 1 },
    ],
  };

  const text = await formatOrderTelegramMessage(sampleOrder, { event: 'paid' }, config.storeName);
  return await sendTelegramMessage(text, { botToken: config.botToken, chatId: config.chatId });
}

async function registerTelegramMenuCommands(botTokenOverride) {
  try {
    const config = await getTelegramConfig({ botToken: botTokenOverride });
    if (!config.botToken) return false;

    const customerCommands = [
      { command: 'myorders', description: 'View my linked orders' },
      { command: 'track', description: 'Track order (e.g. /track GZ-12345678)' },
      { command: 'help', description: 'How to track your order' },
    ];

    const adminCommands = [
      { command: 'pending', description: 'Pending orders to confirm' },
      { command: 'orders', description: 'Latest orders with action buttons' },
      { command: 'repairs', description: 'Repair bookings & ticket status' },
      { command: 'stats', description: 'Store order & revenue summary' },
      { command: 'help', description: 'Show admin bot commands' },
    ];

    // Default menu for customers
    await callTelegramApi(config.botToken, 'setMyCommands', { commands: customerCommands });

    // Admin-specific menu for the store admin chat
    if (config.chatId) {
      await callTelegramApi(config.botToken, 'setMyCommands', {
        commands: adminCommands,
        scope: { type: 'chat', chat_id: config.chatId },
      });
      if (!String(config.chatId).startsWith('-')) {
        await callTelegramApi(config.botToken, 'setChatMenuButton', {
          chat_id: config.chatId,
          menu_button: { type: 'commands' },
        }).catch(() => {});
      }
    }
    console.log('[telegramService] Telegram Menu commands registered (Admin + Customer).');
    return true;
  } catch (err) {
    console.warn('[telegramService] Failed to register menu commands:', err.message);
    return false;
  }
}

async function getBotUsername(botTokenOverride) {
  if (cachedBotUsername) return cachedBotUsername;
  try {
    const config = await getTelegramConfig({ botToken: botTokenOverride });
    if (!config.botToken) return '';
    const me = await callTelegramApi(config.botToken, 'getMe', {});
    if (me?.username) {
      cachedBotUsername = me.username;
      return cachedBotUsername;
    }
  } catch {}
  return '';
}

async function notifyCustomerTelegram(order, options = {}) {
  try {
    const customerChatId = order?.shippingAddress?.customerTelegramChatId;
    if (!customerChatId) return { sent: false, mode: 'no_customer_chat' };

    const config = await getTelegramConfig();
    if (!config.enabled || !config.botToken) return { sent: false, mode: 'unconfigured' };
    if (String(customerChatId) === String(config.chatId)) return { sent: false, mode: 'same_as_admin' };

    const text = await formatOrderTelegramMessage(order, options, config.storeName);
    const replyMarkup = buildCustomerInlineKeyboard(order);
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: customerChatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    return { sent: true, chatId: customerChatId };
  } catch (err) {
    console.warn('[telegramService] Customer notify failed:', err.message);
    return { sent: false, error: err.message };
  }
}

async function handleCustomerCommand(message, config) {
  const chatId = message?.chat?.id;
  const text = String(message?.text || '').trim();
  if (!chatId || !text) return;

  const parts = text.split(/\s+/);
  const firstToken = parts[0].split('@')[0].toLowerCase();
  const arg = parts[1] ? parts[1].trim() : '';

  // Direct order number lookup (e.g. "/start GZ-12345678", "/track GZ-12345678", or "GZ-12345678")
  const orderNumberCandidate = (firstToken === '/start' || firstToken === '/track' || firstToken === '/order')
    ? arg
    : (text.toUpperCase().startsWith('GZ-') ? text.trim() : '');

  if (orderNumberCandidate) {
    const cleanNum = orderNumberCandidate.toUpperCase();
    const order = await orderService.findOrder(cleanNum);
    if (!order) {
      await callTelegramApi(config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `❌ Order "${cleanNum}" not found. Please check your order number (e.g. GZ-12345678).`,
      });
      return;
    }

    // Link customer's Telegram chatId to this order for live status notifications
    let linkedOrder = order;
    if (String(order.shippingAddress?.customerTelegramChatId || '') !== String(chatId)) {
      linkedOrder = await orderService.updateOrder(order.id, {
        shippingAddress: {
          ...(order.shippingAddress || {}),
          customerTelegramChatId: String(chatId),
        },
      }) || order;
    }

    const msgText = await formatOrderTelegramMessage(linkedOrder, { event: 'status' }, config.storeName);
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      text: `${msgText}\n\n🔔 <i>You will receive automatic updates here when your order status changes.</i>`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: buildCustomerInlineKeyboard(linkedOrder),
    });
    return;
  }

  if (firstToken === '/myorders') {
    const allOrders = await orderService.getAllOrders();
    const myOrders = allOrders
      .filter((o) => String(o.shippingAddress?.customerTelegramChatId || '') === String(chatId))
      .slice(0, 5);

    if (!myOrders.length) {
      await callTelegramApi(config.botToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `📭 You haven't linked any orders yet.\n\nSend <code>/track GZ-XXXXXXXX</code> (your order number) to view your order and receive live updates!`,
      });
      return;
    }

    for (const order of myOrders) {
      const msgText = await formatOrderTelegramMessage(order, { event: 'status' }, config.storeName);
      await callTelegramApi(config.botToken, 'sendMessage', {
        chat_id: chatId,
        text: msgText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: buildCustomerInlineKeyboard(order),
      });
    }
    return;
  }

  await callTelegramApi(config.botToken, 'sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text: [
      `👋 <b>Welcome to ${escapeHtml(config.storeName)}!</b>`,
      ``,
      `Track your order & receive live delivery updates:`,
      `• Send <code>/track GZ-XXXXXXXX</code> (or paste your order number)`,
      `• /myorders — View your linked orders`,
    ].join('\n'),
  });
}

function getStatusBadge(order) {
  const s = order.status || 'Pending';
  const pay = order.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid';
  if (s === 'Delivered') return `📦 Delivered • ${pay}`;
  if (s === 'Out for Delivery') return `🚚 Delivery • ${pay}`;
  if (s === 'QC Testing') return `🔬 QC Testing • ${pay}`;
  if (s === 'Cancelled') return `❌ Cancelled`;
  return `⏳ Pending • ${pay}`;
}

async function buildAdminOrderListView(filter = 'pending', page = 1, storeName = 'G-Zen Phone Store') {
  const allOrders = await orderService.getAllOrders();
  const pendingOrders = allOrders.filter((o) => o.status === 'Pending' || (o.paymentStatus !== 'Paid' && o.status !== 'Cancelled'));
  const activeOrders = allOrders.filter((o) => ['Pending', 'QC Testing', 'Out for Delivery'].includes(o.status));

  let filtered = allOrders;
  let title = '📦 ALL ORDERS';
  if (filter === 'pending') {
    filtered = pendingOrders;
    title = '⏳ PENDING ORDERS';
  } else if (filter === 'active') {
    filtered = activeOrders;
    title = '🚚 ACTIVE ORDERS';
  }

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageItems = filtered.slice(startIdx, startIdx + pageSize);

  const lines = [
    `<b>${title}</b> — <i>${escapeHtml(storeName)}</i>`,
    `Page <b>${safePage}/${totalPages}</b> • Showing <b>${pageItems.length}</b> of <b>${filtered.length}</b>`,
    ``,
  ];

  const inlineRows = [];
  if (!pageItems.length) {
    lines.push(filter === 'pending' ? '✅ No pending orders right now!' : '📭 No orders in this list.');
  } else {
    pageItems.forEach((order, idx) => {
      const num = startIdx + idx + 1;
      const name = order.shippingAddress?.fullName || 'Customer';
      const phone = order.shippingAddress?.phone ? ` (${order.shippingAddress.phone})` : '';
      const total = formatCurrency(order.totalAmount);
      lines.push(`${num}. <code>${escapeHtml(order.orderNumber)}</code> — <b>${total}</b>`);
      lines.push(`    👤 ${escapeHtml(name)}${escapeHtml(phone)} • ${getStatusBadge(order)}`);

      inlineRows.push([
        {
          text: `${num}. ${order.orderNumber} • ${total} (${order.status})`,
          callback_data: `ord:view:${order.id}:${filter}:${safePage}`,
        },
      ]);
    });
    lines.push(``);
    lines.push(`<i>Tap an order button below to view details & confirm.</i>`);
  }

  // Pagination row
  const navRow = [];
  if (safePage > 1) {
    navRow.push({ text: '⬅️ Prev', callback_data: `ord:list:${filter}:${safePage - 1}` });
  }
  navRow.push({ text: '🔄 Refresh', callback_data: `ord:list:${filter}:${safePage}` });
  if (safePage < totalPages) {
    navRow.push({ text: 'Next ➡️', callback_data: `ord:list:${filter}:${safePage + 1}` });
  }
  inlineRows.push(navRow);

  // Filter tabs row
  inlineRows.push([
    { text: `${filter === 'pending' ? '● ' : ''}⏳ Pending (${pendingOrders.length})`, callback_data: 'ord:list:pending:1' },
    { text: `${filter === 'active' ? '● ' : ''}🚚 Active (${activeOrders.length})`, callback_data: 'ord:list:active:1' },
    { text: `${filter === 'all' ? '● ' : ''}📦 All (${allOrders.length})`, callback_data: 'ord:list:all:1' },
  ]);

  return {
    text: lines.join('\n'),
    reply_markup: { inline_keyboard: inlineRows },
  };
}

function buildRepairInlineKeyboard(booking, backPage = null) {
  if (!booking || !booking.id) return undefined;
  const id = booking.id;
  const status = booking.status || 'Received';
  const rows = [];

  if (status !== 'Completed' && status !== 'Cancelled') {
    rows.push([
      { text: '🔬 Diagnostic', callback_data: `rep:diag:${id}` },
      { text: '🔧 In Progress', callback_data: `rep:prog:${id}` },
    ]);
    rows.push([
      { text: '✅ Completed', callback_data: `rep:done:${id}` },
      { text: '❌ Cancel', callback_data: `rep:cancel:${id}` },
    ]);
  }

  if (backPage) {
    rows.push([{ text: '⬅️ Back to Repairs', callback_data: `rep:list:${backPage}` }]);
  }

  return rows.length ? { inline_keyboard: rows } : undefined;
}

function formatRepairTelegramMessage(booking, storeName = 'G-Zen Phone Store') {
  const status = booking.status || 'Received';
  let header = `🔧 <b>NEW REPAIR BOOKING</b>`;
  if (status === 'Completed') header = `✅ <b>REPAIR COMPLETED</b>`;
  else if (status === 'In Progress') header = `🔧 <b>REPAIR IN PROGRESS</b>`;
  else if (status === 'Diagnostic') header = `🔬 <b>REPAIR DIAGNOSTIC</b>`;
  else if (status === 'Cancelled') header = `❌ <b>REPAIR CANCELLED</b>`;

  const lines = [
    header,
    `<i>${escapeHtml(storeName)}</i>`,
    ``,
    `<b>Ticket:</b> <code>${escapeHtml(booking.ticketNumber)}</code>`,
    `<b>Status:</b> ${escapeHtml(status)}`,
    ``,
    `👤 <b>Customer:</b> ${escapeHtml(booking.customerName || 'Customer')}`,
    booking.phone ? `📞 <b>Phone:</b> ${escapeHtml(booking.phone)}` : null,
    `📱 <b>Device:</b> ${escapeHtml(booking.deviceModel || '')}`,
    `🛠 <b>Service:</b> ${escapeHtml(booking.serviceType || '')}`,
    booking.issueDescription ? `📝 <b>Issue:</b> ${escapeHtml(booking.issueDescription)}` : null,
    booking.preferredDate ? `📅 <b>Date:</b> ${escapeHtml(booking.preferredDate)}` : null,
    booking.estimatedPrice ? `💰 <b>Est. Price:</b> ${formatCurrency(booking.estimatedPrice)}` : null,
  ].filter((l) => l !== null);

  return lines.join('\n');
}

async function buildAdminRepairListView(page = 1, storeName = 'G-Zen Phone Store') {
  const allRepairs = await repairService.getAllRepairs();
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(allRepairs.length / pageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageItems = allRepairs.slice(startIdx, startIdx + pageSize);

  const lines = [
    `<b>🔧 REPAIR BOOKINGS</b> — <i>${escapeHtml(storeName)}</i>`,
    `Page <b>${safePage}/${totalPages}</b> • Showing <b>${pageItems.length}</b> of <b>${allRepairs.length}</b>`,
    ``,
  ];

  const inlineRows = [];
  if (!pageItems.length) {
    lines.push('📭 No repair bookings yet.');
  } else {
    pageItems.forEach((b, idx) => {
      const num = startIdx + idx + 1;
      lines.push(`${num}. <code>${escapeHtml(b.ticketNumber)}</code> — <b>${escapeHtml(b.deviceModel)}</b>`);
      lines.push(`    👤 ${escapeHtml(b.customerName)} (${escapeHtml(b.phone)}) • ${escapeHtml(b.status || 'Received')}`);
      inlineRows.push([
        {
          text: `${num}. ${b.ticketNumber} • ${b.deviceModel} (${b.status || 'Received'})`,
          callback_data: `rep:view:${b.id}:${safePage}`,
        },
      ]);
    });
    lines.push(``);
    lines.push(`<i>Tap a repair ticket below to update its status.</i>`);
  }

  const navRow = [];
  if (safePage > 1) navRow.push({ text: '⬅️ Prev', callback_data: `rep:list:${safePage - 1}` });
  navRow.push({ text: '🔄 Refresh', callback_data: `rep:list:${safePage}` });
  if (safePage < totalPages) navRow.push({ text: 'Next ➡️', callback_data: `rep:list:${safePage + 1}` });
  inlineRows.push(navRow);

  return {
    text: lines.join('\n'),
    reply_markup: { inline_keyboard: inlineRows },
  };
}

async function sendRepairBookingAlert(booking) {
  try {
    const config = await getTelegramConfig();
    if (!config.enabled || !config.botToken || !config.chatId) return { sent: false };
    const text = formatRepairTelegramMessage(booking, config.storeName);
    const replyMarkup = buildRepairInlineKeyboard(booking);
    return await sendTelegramMessage(text, config, replyMarkup ? { reply_markup: replyMarkup } : {});
  } catch (err) {
    console.warn('[telegramService] Repair alert failed:', err.message);
    return { sent: false, error: err.message };
  }
}

async function sendLowStockAlerts(lowStockItems = []) {
  if (!Array.isArray(lowStockItems) || !lowStockItems.length) return { sent: false };
  try {
    const config = await getTelegramConfig();
    if (!config.enabled || !config.botToken || !config.chatId) return { sent: false };

    const lines = [
      `⚠️ <b>LOW STOCK ALERT</b>`,
      `<i>${escapeHtml(config.storeName)}</i>`,
      ``,
      ...lowStockItems.map((it) => {
        const left = Number(it.remainingStock ?? it.stock ?? 0);
        const badge = left <= 0 ? '🔴 OUT OF STOCK' : `🟡 Only ${left} left`;
        return `• <b>${escapeHtml(it.name)}</b> — ${badge}`;
      }),
      ``,
      `<i>Please restock in /gzenadmin → Products.</i>`,
    ];

    return await sendTelegramMessage(lines.join('\n'), config);
  } catch (err) {
    console.warn('[telegramService] Low stock alert failed:', err.message);
    return { sent: false, error: err.message };
  }
}

async function handleTelegramCommand(message, config) {
  const chatId = message?.chat?.id;
  const threadId = message?.message_thread_id;
  const text = String(message?.text || '').trim();
  if (!chatId || !text) return;

  const cmdToken = text.split(/\s+/)[0].split('@')[0].toLowerCase();
  if (cmdToken === '/chatid' || cmdToken === '/id') {
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      ...(threadId ? { message_thread_id: threadId } : {}),
      parse_mode: 'HTML',
      text: [
        `🆔 <b>Telegram Chat Info</b>`,
        `• <b>Chat ID:</b> <code>${escapeHtml(String(chatId))}</code>`,
        `• <b>Topic ID:</b> <code>${threadId ? escapeHtml(String(threadId)) : 'None'}</code>`,
      ].join('\n'),
    });
    return;
  }

  if (String(chatId) !== String(config.chatId)) {
    await handleCustomerCommand(message, config);
    return;
  }

  if (!text.startsWith('/')) return;

  const cmd = cmdToken;
  const replyThread = threadId ? { message_thread_id: threadId } : {};

  if (cmd === '/start' || cmd === '/help') {
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      ...replyThread,
      parse_mode: 'HTML',
      text: [
        `🤖 <b>${escapeHtml(config.storeName)} — Admin Bot</b>`,
        ``,
        `Use the <b>Menu</b> button or tap a command below to manage orders without opening the website:`,
        `• /pending — Pending orders needing confirmation`,
        `• /orders — Latest 5 orders with Confirm/Delivery buttons`,
        `• /stats — Store revenue & order summary`,
      ].join('\n'),
    });
    return;
  }

  if (cmd === '/stats') {
    const allOrders = await orderService.getAllOrders();
    const pendingCount = allOrders.filter((o) => o.status === 'Pending' || o.paymentStatus !== 'Paid').length;
    const paidOrders = allOrders.filter((o) => o.paymentStatus === 'Paid' && o.status !== 'Cancelled');
    const paidRevenue = paidOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      ...replyThread,
      parse_mode: 'HTML',
      text: [
        `📊 <b>${escapeHtml(config.storeName)} — Order Summary</b>`,
        ``,
        `• Total Orders: <b>${allOrders.length}</b>`,
        `• Pending / Unpaid: <b>${pendingCount}</b>`,
        `• Paid Orders: <b>${paidOrders.length}</b>`,
        `• Paid Revenue: <b>${formatCurrency(paidRevenue)}</b>`,
      ].join('\n'),
    });
    return;
  }

  if (cmd === '/repairs') {
    const view = await buildAdminRepairListView(1, config.storeName);
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      ...replyThread,
      text: view.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: view.reply_markup,
    });
    return;
  }

  if (cmd === '/pending' || cmd === '/orders') {
    const filter = cmd === '/pending' ? 'pending' : 'all';
    const view = await buildAdminOrderListView(filter, 1, config.storeName);
    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      ...replyThread,
      text: view.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: view.reply_markup,
    });
  }
}

async function handleTelegramCallback(callbackQuery, config) {
  const queryId = callbackQuery.id;
  const chatId = callbackQuery.message?.chat?.id;
  const messageId = callbackQuery.message?.message_id;
  const data = String(callbackQuery.data || '');

  const parts = data.split(':');
  if (parts[0] === 'cust' && parts[1] === 'refresh' && parts[2]) {
    const order = await orderService.findOrder(parts[2]);
    if (!order) {
      await callTelegramApi(config.botToken, 'answerCallbackQuery', {
        callback_query_id: queryId,
        text: 'Order not found.',
        show_alert: true,
      });
      return;
    }
    await callTelegramApi(config.botToken, 'answerCallbackQuery', {
      callback_query_id: queryId,
      text: `Status: ${order.status} (${order.paymentStatus})`,
    });
    if (chatId && messageId) {
      const msgText = await formatOrderTelegramMessage(order, { event: 'status' }, config.storeName);
      await callTelegramApi(config.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: `${msgText}\n\n🔔 <i>You will receive automatic updates here when your order status changes.</i>`,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: buildCustomerInlineKeyboard(order),
      }).catch(() => {});
    }
    return;
  }

  if (String(chatId) !== String(config.chatId)) {
    await callTelegramApi(config.botToken, 'answerCallbackQuery', {
      callback_query_id: queryId,
      text: 'Unauthorized',
      show_alert: true,
    });
    return;
  }

  if (parts[0] === 'rep' && parts.length >= 3) {
    const repAction = parts[1];
    if (repAction === 'list') {
      const view = await buildAdminRepairListView(Number(parts[2] || 1), config.storeName);
      await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
      if (chatId && messageId) {
        await callTelegramApi(config.botToken, 'editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: view.text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: view.reply_markup,
        }).catch(() => {});
      }
      return;
    }

    const repId = parts[2];
    const booking = await repairService.getByTicket(repId);
    if (!booking) {
      await callTelegramApi(config.botToken, 'answerCallbackQuery', {
        callback_query_id: queryId,
        text: 'Repair ticket not found.',
        show_alert: true,
      });
      return;
    }

    if (repAction === 'view') {
      const backPage = Number(parts[3] || 1);
      await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
      if (chatId && messageId) {
        const markup = buildRepairInlineKeyboard(booking, backPage);
        await callTelegramApi(config.botToken, 'editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: formatRepairTelegramMessage(booking, config.storeName),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          ...(markup ? { reply_markup: markup } : {}),
        }).catch(() => {});
      }
      return;
    }

    const statusMap = {
      diag: 'Diagnostic',
      prog: 'In Progress',
      done: 'Completed',
      cancel: 'Cancelled',
    };
    const nextStatus = statusMap[repAction];
    if (!nextStatus) {
      await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
      return;
    }

    await repairService.updateRepair(booking.id, { status: nextStatus });
    const updatedBooking = (await repairService.getByTicket(booking.id)) || { ...booking, status: nextStatus };

    await callTelegramApi(config.botToken, 'answerCallbackQuery', {
      callback_query_id: queryId,
      text: `🔧 ${updatedBooking.ticketNumber} -> ${nextStatus}`,
    });

    if (chatId && messageId) {
      const markup = buildRepairInlineKeyboard(updatedBooking, 1);
      await callTelegramApi(config.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: formatRepairTelegramMessage(updatedBooking, config.storeName),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(markup ? { reply_markup: markup } : {}),
      }).catch(() => {});
    }
    return;
  }

  if (parts[0] !== 'ord' || parts.length < 3) {
    await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
    return;
  }

  const action = parts[1];

  // Paginated list / filter navigation
  if (action === 'list') {
    const filter = parts[2] || 'pending';
    const page = Number(parts[3] || 1);
    const view = await buildAdminOrderListView(filter, page, config.storeName);
    await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
    if (chatId && messageId) {
      await callTelegramApi(config.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: view.text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: view.reply_markup,
      }).catch(() => {});
    }
    return;
  }

  const orderId = parts[2];
  const order = await orderService.findOrder(orderId);

  if (!order) {
    await callTelegramApi(config.botToken, 'answerCallbackQuery', {
      callback_query_id: queryId,
      text: 'Order not found.',
      show_alert: true,
    });
    return;
  }

  // Open single order detail view from list
  if (action === 'view') {
    const backFilter = parts[3] || 'pending';
    const backPage = Number(parts[4] || 1);
    await callTelegramApi(config.botToken, 'answerCallbackQuery', { callback_query_id: queryId });
    if (chatId && messageId) {
      const msgText = await formatOrderTelegramMessage(order, { event: 'status' }, config.storeName);
      const markup = buildOrderInlineKeyboard(order, { filter: backFilter, page: backPage });
      await callTelegramApi(config.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: msgText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(markup ? { reply_markup: markup } : {}),
      }).catch(() => {});
    }
    return;
  }

  const updates = {};
  let toastText = 'Order updated!';
  if (action === 'confirm') {
    updates.paymentStatus = 'Paid';
    updates.status = order.status === 'Pending' ? 'QC Testing' : order.status;
    toastText = `✅ Confirmed & Paid: ${order.orderNumber}`;
  } else if (action === 'deliver') {
    updates.status = 'Out for Delivery';
    toastText = `🚚 Out for Delivery: ${order.orderNumber}`;
  } else if (action === 'done') {
    updates.paymentStatus = 'Paid';
    updates.status = 'Delivered';
    toastText = `📦 Delivered: ${order.orderNumber}`;
  } else if (action === 'cancel') {
    updates.status = 'Cancelled';
    toastText = `❌ Cancelled: ${order.orderNumber}`;
  }

  const updated = await orderService.updateOrder(order.id, updates);

  await callTelegramApi(config.botToken, 'answerCallbackQuery', {
    callback_query_id: queryId,
    text: toastText,
  });

  if (chatId && messageId) {
    const newText = await formatOrderTelegramMessage(updated, { event: action === 'confirm' ? 'paid' : 'status' }, config.storeName);
    const newMarkup = buildOrderInlineKeyboard(updated, { filter: 'pending', page: 1 });
    await callTelegramApi(config.botToken, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: newText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(newMarkup ? { reply_markup: newMarkup } : {}),
    });
  }

  // Also notify customer on Telegram if they linked this order
  await notifyCustomerTelegram(updated, { event: action === 'confirm' ? 'paid' : 'status' });

  // Push instant real-time SSE update to any open website OrderSuccess / MyOrders tabs
  emitOrderUpdate(updated);
}

async function handleTelegramUpdate(update) {
  if (!update || typeof update !== 'object') return;
  const config = await getTelegramConfig();
  if (!config.botToken || !config.chatId) return;

  if (update.callback_query) {
    await handleTelegramCallback(update.callback_query, config);
  } else if (update.message) {
    await handleTelegramCommand(update.message, config);
  }
}

let isPollingActive = false;

async function startTelegramPolling() {
  if (isPollingActive) return;
  const isVercel = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  if (isVercel) return;

  const config = await getTelegramConfig();
  if (!config.enabled || !config.botToken || !config.chatId) return;

  isPollingActive = true;
  await registerTelegramMenuCommands(config.botToken);

  let offset = 0;
  console.log('🤖 Telegram Admin Order Bot polling started.');

  const poll = async () => {
    while (isPollingActive) {
      try {
        const latestConfig = await getTelegramConfig();
        if (!latestConfig.enabled || !latestConfig.botToken) {
          await new Promise((r) => setTimeout(r, 10000));
          continue;
        }

        const updates = await callTelegramApi(
          latestConfig.botToken,
          'getUpdates',
          { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] },
          30000
        );

        if (Array.isArray(updates)) {
          for (const upd of updates) {
            offset = Math.max(offset, Number(upd.update_id) + 1);
            await handleTelegramUpdate(upd).catch((err) => {
              console.warn('[telegramService] Update handler error:', err.message);
            });
          }
        }
      } catch (err) {
        if (!String(err.message || '').includes('aborted')) {
          console.warn('[telegramService] Polling retry in 5s:', err.message);
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  };

  poll();
}

module.exports = {
  getTelegramConfig,
  getBotUsername,
  sendOrderConfirmation,
  sendRepairBookingAlert,
  sendLowStockAlerts,
  notifyCustomerTelegram,
  sendTestTelegramMessage,
  registerTelegramMenuCommands,
  handleTelegramUpdate,
  startTelegramPolling,
};
