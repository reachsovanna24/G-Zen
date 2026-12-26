const jwt = require('jsonwebtoken');
const bakongService = require('../services/bakongService');
const emailService = require('../services/emailService');
const telegramService = require('../services/telegramService');
const promoController = require('./promoController');
const { orderEventBus, emitOrderUpdate } = require('../services/orderEvents');
const { orderService, productService } = require('../services/dataService');
const { Order } = require('../models');

// Phnom Penh District & Cambodia Province Delivery Fee Tables
const PHNOM_PENH_FEES = {
  'Toul Kork': 1.5,
  'BKK1 (Boeung Keng Kang)': 1.5,
  'Daun Penh': 1.5,
  'Chamkar Mon': 1.5,
  'Prampir Makara': 1.5,
  'Sen Sok': 2.0,
  'Chroy Changvar': 2.5,
  'Meanchey': 2.0,
  'Russey Keo': 2.5,
  'Dangkao': 3.0,
  'Chbar Ampov': 2.5,
  'Por Sen Chey': 2.5,
  'Kamboul': 3.0,
  'Other / Express': 2.5,
};

const CAMBODIA_PROVINCES = [
  'Siem Reap',
  'Battambang',
  'Preah Sihanouk (Sihanoukville)',
  'Kandal (Ta Khmau)',
  'Kampong Cham',
  'Kampot',
  'Kep',
  'Takeo',
  'Banteay Meanchey (Poipet)',
  'Prey Veng',
  'Svay Rieng',
  'Kampong Speu',
  'Kampong Chhnang',
  'Kampong Thom',
  'Pursat',
  'Kratie',
  'Koh Kong',
  'Tboung Khmum',
  'Pailin',
  'Stung Treng',
  'Preah Vihear',
  'Oddar Meanchey',
  'Mondulkiri',
  'Ratanakiri',
];

const NATIONWIDE_PROVINCE_FEE = 2.5;
const DISTRICT_FEES = {
  ...PHNOM_PENH_FEES,
  ...Object.fromEntries(CAMBODIA_PROVINCES.map((p) => [p, NATIONWIDE_PROVINCE_FEE])),
};

function calculateDeliveryFee(district, deliveryMethod) {
  if (deliveryMethod === 'Store Pickup') return 0;
  if (deliveryMethod === 'VET Express' || deliveryMethod === 'J&T Express') return NATIONWIDE_PROVINCE_FEE;
  return DISTRICT_FEES[district] !== undefined ? DISTRICT_FEES[district] : 2.0;
}

exports.createOrder = async (req, res) => {
  try {
    const {
      items,
      shippingAddress,
      paymentMethod,
      deliveryMethod: bodyDeliveryMethod,
      transactionRef,
      notes,
      promoCode,
    } = req.body;

    if (!items || !items.length) {
      return res.status(400).json({ success: false, message: 'Order must contain at least one item.' });
    }

    if (!shippingAddress || !shippingAddress.fullName || !shippingAddress.phone || !shippingAddress.district) {
      return res.status(400).json({ success: false, message: 'Full shipping address and delivery location in Cambodia are required.' });
    }

    const deliveryMethod = shippingAddress.deliveryMethod
      || bodyDeliveryMethod
      || (CAMBODIA_PROVINCES.includes(shippingAddress.district) ? 'VET Express' : 'Phnom Penh Express');

    // Validate items and calculate subtotal
    let subtotal = 0;
    const validatedItems = [];
    const lowStockItems = [];

    for (const item of items) {
      const prodId = item.productId || item.product || item.id;
      const product = await productService.getProductById(prodId);

      const qty = parseInt(item.quantity || 1, 10);
      const unitPrice = item.price !== undefined ? parseFloat(item.price) : (product ? product.price : 0);
      const prodName = item.name || (product ? product.name : 'Phone Accessory');

      subtotal += unitPrice * qty;

      if (product && product.stock !== undefined && product.stock !== null) {
        const remainingStock = Math.max(0, Number(product.stock) - qty);
        if (remainingStock <= 2) {
          lowStockItems.push({ name: prodName, remainingStock });
        }
      }

      validatedItems.push({
        productId: prodId,
        name: prodName,
        price: unitPrice,
        quantity: qty,
        image: item.image || (product ? product.image : ''),
        category: item.category || (product ? product.category : 'Accessories'),
      });
    }

    const receiptEmail = (shippingAddress.receiptEmail || shippingAddress.email || (req.user ? req.user.email : '') || '').trim().toLowerCase();

    // Calculate delivery fee & optional promo discount
    const deliveryFee = calculateDeliveryFee(shippingAddress.district, deliveryMethod);
    let discountAmount = 0;
    let appliedPromoCode = '';
    if (promoCode && String(promoCode).trim()) {
      const promoRes = await promoController.evaluatePromoByCode(promoCode, subtotal);
      if (promoRes.valid) {
        discountAmount = promoRes.discountAmount;
        appliedPromoCode = promoRes.promo.code;
      }
    }
    const totalAmount = Math.max(0.01, parseFloat((subtotal + deliveryFee - discountAmount).toFixed(2)));
    const normalizedShippingAddress = {
      ...shippingAddress,
      deliveryMethod,
      ...(receiptEmail ? { receiptEmail } : {}),
      ...(appliedPromoCode ? { promoCode: appliedPromoCode, discountAmount } : {}),
    };

    // Order number generation
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `GZ-${Date.now().toString().slice(-4)}${randomSuffix}`;

    // Generate authentic Bakong KHQR if payment method is KHQR
    let khqrData = null;
    const isKhqr = (paymentMethod || 'KHQR') === 'KHQR';
    if (isKhqr) {
      try {
        khqrData = await bakongService.generateKhqr({
          amount: totalAmount,
          currency: 'USD',
          billNumber: orderNumber,
          storeLabel: 'G-Zen Store',
          terminalLabel: 'Web-Checkout',
        });
      } catch (khqrErr) {
        console.error('[Order Controller] Bakong KHQR generation warning:', khqrErr.message);
      }
    }

    let order = await orderService.createOrder({
      orderNumber,
      userId: req.user ? req.user.id : null,
      guestInfo: !req.user
        ? {
            fullName: normalizedShippingAddress.fullName,
            phone: normalizedShippingAddress.phone,
            ...(receiptEmail ? { email: receiptEmail } : {}),
          }
        : null,
      items: validatedItems,
      subtotal,
      deliveryFee,
      totalAmount,
      shippingAddress: normalizedShippingAddress,
      paymentMethod: paymentMethod || 'KHQR',
      paymentStatus: (paymentMethod === 'ABA Bank') ? 'Paid' : 'Pending',
      transactionRef: transactionRef || (khqrData ? `BAKONG-${khqrData.md5.slice(0, 8).toUpperCase()}` : null),
      khqrMd5: khqrData ? khqrData.md5 : null,
      khqrString: khqrData ? khqrData.qrString : null,
      khqrImage: khqrData ? khqrData.qrImage : null,
      khqrDeeplink: khqrData ? (khqrData.bakongScheme || khqrData.deeplink) : null,
      status: 'Pending',
      notes: notes || '',
    });

    if (appliedPromoCode) {
      promoController.incrementPromoUsage(appliedPromoCode).catch(() => {});
    }

    // Send digital email receipt once on order creation
    let receiptNotification = null;
    try {
      receiptNotification = await emailService.sendOrderReceiptEmail(order, {
        recipientEmail: receiptEmail,
        isPaymentConfirmation: order.paymentStatus === 'Paid',
      });
      if (receiptNotification && (receiptNotification.sent || receiptNotification.recipientEmail)) {
        const updatedShipping = {
          ...(order.shippingAddress || {}),
          receiptEmail: receiptNotification.recipientEmail || receiptEmail || '',
          receiptSent: Boolean(receiptNotification.sent),
          receiptMode: receiptNotification.mode || 'preview',
          receiptSentAt: receiptNotification.sentAt || new Date().toISOString(),
          receiptPreviewUrl: receiptNotification.previewUrl || null,
        };
        const persisted = await orderService.updateOrder(order.id, { shippingAddress: updatedShipping });
        if (persisted) order = persisted;
      }
    } catch (mailErr) {
      console.warn('[Order Controller] Receipt email warning:', mailErr.message);
    }

    // Send Telegram order confirmation to store bot/chat
    let telegramNotification = null;
    try {
      telegramNotification = await telegramService.sendOrderConfirmation(order, {
        event: order.paymentStatus === 'Paid' ? 'paid' : 'created',
      });
      if (lowStockItems.length > 0) {
        await telegramService.sendLowStockAlerts(lowStockItems);
      }
    } catch {}

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully! Thank you for shopping with G-Zen Phone Store.',
      order,
      khqr: bakongService.sanitizePublicKhqr(khqrData),
      receiptNotification,
      telegramNotification,
    });
  } catch (error) {
    console.error('Create order error:', error);
    return res.status(500).json({ success: false, message: 'Failed to place order.', error: error.message });
  }
};

exports.getMyOrders = async (req, res) => {
  try {
    const orders = await orderService.getMyOrders(req.user.id);

    return res.status(200).json({
      success: true,
      orders,
    });
  } catch (error) {
    console.error('Get my orders error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve orders.' });
  }
};

exports.getAllOrders = async (req, res) => {
  try {
    const orders = await orderService.getAllOrders();

    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    console.error('Get all orders error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve all orders.' });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, paymentStatus, notes } = req.body;

    const validStatuses = ['Pending', 'QC Testing', 'Out for Delivery', 'Delivered', 'Cancelled', 'Refunded'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const order = await orderService.findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    let updated = await orderService.updateOrder(id, {
      status: status || order.status,
      paymentStatus: paymentStatus || order.paymentStatus,
      notes: notes !== undefined ? notes : order.notes,
    });

    let receiptNotification = null;
    const paymentJustConfirmed = paymentStatus === 'Paid' && order.paymentStatus !== 'Paid';
    const orderProgressed = status && status !== order.status && ['QC Testing', 'Out for Delivery', 'Delivered'].includes(status);

    if (paymentJustConfirmed || orderProgressed) {
      try {
        await telegramService.sendOrderConfirmation(updated, {
          event: paymentJustConfirmed ? 'paid' : 'status',
        });
        await telegramService.notifyCustomerTelegram(updated, {
          event: paymentJustConfirmed ? 'paid' : 'status',
        });
      } catch {}
    }

    emitOrderUpdate(updated);

    return res.status(200).json({
      success: true,
      message: `Order status updated to "${updated.status}".`,
      order: updated,
      receiptNotification,
    });
  } catch (error) {
    console.error('Update order status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update order status.' });
  }
};

exports.createManualOrder = async (req, res) => {
  try {
    const {
      customerName,
      phone,
      district,
      addressNote,
      items,
      paymentMethod,
      paymentStatus,
      notes,
    } = req.body;

    if (!customerName || !phone || !items || !items.length) {
      return res.status(400).json({ success: false, message: 'Customer name, phone, and at least one item are required.' });
    }

    let subtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      const prodId = item.productId || item.id;
      const product = await productService.getProductById(prodId);
      const qty = parseInt(item.quantity || 1, 10);
      const unitPrice = item.price !== undefined ? parseFloat(item.price) : (product ? product.price : 0);

      subtotal += unitPrice * qty;
      validatedItems.push({
        productId: prodId,
        name: product ? product.name : (item.name || 'Phone Accessory'),
        price: unitPrice,
        quantity: qty,
        image: product ? product.image : '',
        category: product ? product.category : 'Accessories',
      });
    }

    const deliveryFee = district && DISTRICT_FEES[district] !== undefined ? DISTRICT_FEES[district] : 0;
    const totalAmount = parseFloat((subtotal + deliveryFee).toFixed(2));

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `GZ-POS-${Date.now().toString().slice(-4)}${randomSuffix}`;

    const order = await orderService.createOrder({
      orderNumber,
      userId: req.user ? req.user.id : null,
      guestInfo: { fullName: customerName, phone },
      items: validatedItems,
      subtotal,
      deliveryFee,
      totalAmount,
      shippingAddress: {
        fullName: customerName,
        phone,
        district: district || 'In-Store Walk-in / Phnom Penh',
        addressNote: addressNote || 'Walk-in Showroom Order',
      },
      paymentMethod: paymentMethod || 'Cash at Store',
      paymentStatus: paymentStatus || 'Paid',
      transactionRef: paymentMethod === 'KHQR' ? `BAKONG-POS-${randomSuffix}` : `POS-CASH-${randomSuffix}`,
      status: 'Delivered',
      notes: notes || 'Created via Admin Back-Office POS Desk',
    });

    return res.status(201).json({
      success: true,
      message: `Manual order #${order.orderNumber} recorded successfully.`,
      order,
    });
  } catch (error) {
    console.error('Create manual order error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create manual order: ' + error.message });
  }
};

exports.updateOrderDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const { shippingAddress, notes, totalAmount, paymentMethod, paymentStatus, status } = req.body;

    const order = await orderService.findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const updated = await orderService.updateOrder(id, {
      shippingAddress: shippingAddress || order.shippingAddress,
      notes: notes !== undefined ? notes : order.notes,
      totalAmount: totalAmount !== undefined ? parseFloat(totalAmount) : order.totalAmount,
      paymentMethod: paymentMethod || order.paymentMethod,
      paymentStatus: paymentStatus || order.paymentStatus,
      status: status || order.status,
    });

    return res.status(200).json({
      success: true,
      message: `Order #${updated.orderNumber} details updated.`,
      order: updated,
    });
  } catch (error) {
    console.error('Update order details error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update order details.' });
  }
};

exports.getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await orderService.findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    return res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    console.error('Get order by id error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch order.' });
  }
};

exports.deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { supabase } = require('../config/supabase');
    if (!isNaN(id)) {
      await supabase.from('orders').eq('id', parseInt(id, 10)).delete();
    } else {
      await supabase.from('orders').eq('order_number', id).delete();
    }

    try {
      if (Order && typeof Order.findByPk === 'function') {
        const o = await Order.findByPk(id);
        if (o) await o.destroy();
      }
    } catch (e) {}

    return res.status(200).json({ success: true, message: 'Order deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete order.' });
  }
};

/**
 * Real-time settlement verification against NBC ledger using MD5 hash
 */
exports.verifyOrderPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await orderService.findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    // 1. If already paid, return instantly
    if (order.paymentStatus === 'Paid') {
      return res.status(200).json({
        success: true,
        paid: true,
        status: 'PAID',
        order,
        settlement: order.settlementData || { hash: order.transactionRef, settledAt: order.updatedAt },
        message: 'Payment already verified and confirmed on NBC ledger.',
      });
    }

    // 2. Ensure order has a valid Bakong KHQR MD5 hash
    let activeMd5 = order.khqrMd5;
    if (!activeMd5) {
      const khqr = await bakongService.generateKhqr({
        amount: order.totalAmount,
        currency: 'USD',
        billNumber: order.orderNumber,
        storeLabel: 'G-Zen Store',
      });
      activeMd5 = khqr.md5;
      await orderService.updateOrder(order.id, {
        khqrMd5: khqr.md5,
        khqrString: khqr.qrString,
        khqrImage: khqr.qrImage,
        khqrDeeplink: khqr.deeplink,
      });
    }

    // 3. Query settlement state against gateway API
    const settlement = await bakongService.checkSettlement(activeMd5);

    if (settlement.paid) {
      const updated = await orderService.updateOrder(order.id, {
        paymentStatus: 'Paid',
        status: 'QC Testing',
        settlementData: settlement.data,
      });

      let telegramNotification = null;
      try {
        telegramNotification = await telegramService.sendOrderConfirmation(updated, { event: 'paid' });
        await telegramService.notifyCustomerTelegram(updated, { event: 'paid' });
      } catch {}

      emitOrderUpdate(updated);

      return res.status(200).json({
        success: true,
        paid: true,
        status: 'PAID',
        order: updated,
        settlement: settlement.data,
        receiptNotification: null,
        telegramNotification,
        message: 'Payment verified and auto-confirmed on NBC ledger!',
      });
    }

    return res.status(200).json({
      success: true,
      paid: false,
      status: 'PENDING',
      message: settlement.message || 'Waiting for transfer on NBC ledger...',
      orderNumber: order.orderNumber,
      khqrMd5: activeMd5,
    });
  } catch (error) {
    console.error('Verify order payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to verify payment: ' + error.message });
  }
};

/**
 * Simulate NBC payment confirmation (for instant testing & demos)
 */
exports.simulateOrderPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await orderService.findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const crypto = require('crypto');
    const md5Hash = order.khqrMd5 || crypto.createHash('md5').update(`${order.orderNumber}-${Date.now()}`).digest('hex');
    const mockSettlement = bakongService.recordLocalSettlement(md5Hash, {
      hash: `nbc_confirmed_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`,
      fromAccountId: 'customer_mobile@bkrt',
      amount: order.totalAmount,
      currency: 'USD',
      settledAt: new Date().toISOString(),
      orderNumber: order.orderNumber,
    });

    const updated = await orderService.updateOrder(order.id, {
      paymentStatus: 'Paid',
      status: 'QC Testing',
      settlementData: mockSettlement,
    });

    let telegramNotification = null;
    try {
      telegramNotification = await telegramService.sendOrderConfirmation(updated, { event: 'paid' });
    } catch {}

    emitOrderUpdate(updated);

    return res.status(200).json({
      success: true,
      paid: true,
      status: 'PAID',
      order: updated,
      settlement: mockSettlement,
      receiptNotification: null,
      telegramNotification,
      message: 'Simulated payment verified and auto-confirmed successfully on NBC ledger.',
    });
  } catch (error) {
    console.error('Simulate payment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to simulate payment: ' + error.message });
  }
};

/**
 * Retrieve or generate KHQR payload for an order with 3-minute validity
 */
exports.generateOrderKhqr = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await orderService.findOrder(id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const shouldRefresh = req.query.refresh === 'true' || req.query.regenerate === 'true';

    if (!shouldRefresh && order.khqrMd5 && order.khqrImage) {
      return res.status(200).json({
        success: true,
        order,
        khqr: bakongService.sanitizePublicKhqr({
          md5: order.khqrMd5,
          qrString: order.khqrString,
          qrImage: order.khqrImage,
          deeplink: order.khqrDeeplink,
          amount: order.totalAmount,
          currency: 'USD',
          billNumber: order.orderNumber,
          expiresInSeconds: 180,
        })
      });
    }

    const khqr = await bakongService.generateKhqr({
      amount: order.totalAmount,
      currency: 'USD',
      billNumber: order.orderNumber,
      storeLabel: 'G-Zen Store',
    });

    const updated = await orderService.updateOrder(order.id, {
      khqrMd5: khqr.md5,
      khqrString: khqr.qrString,
      khqrImage: khqr.qrImage,
      khqrDeeplink: khqr.bakongScheme || khqr.deeplink,
    });

    return res.status(200).json({
      success: true,
      order: updated,
      khqr: bakongService.sanitizePublicKhqr({
        ...khqr,
        expiresInSeconds: 180,
      }),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to generate order KHQR: ' + error.message });
  }
};

/**
 * Render printable HTML purchase receipt for an order
 */
exports.getOrderReceiptHtml = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await orderService.findOrder(id);
    if (!order) {
      return res.status(404).send('<h2>Order receipt not found.</h2>');
    }
    const config = await emailService.getStoreAndMailConfig();
    const recipientEmail = await emailService.resolveRecipientEmail(order);
    const html = emailService.renderOrderReceiptHtml(order, config, { recipientEmail });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(html);
  } catch (error) {
    return res.status(500).send(`<h2>Failed to render receipt: ${error.message}</h2>`);
  }
};

/**
 * Resend digital receipt email for an existing order (optionally to an updated email)
 */
exports.resendOrderReceipt = async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.body || {};
    let order = await orderService.findOrder(id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const requestedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : '';
    if (requestedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const receiptNotification = await emailService.sendOrderReceiptEmail(order, {
      recipientEmail: requestedEmail || undefined,
      isPaymentConfirmation: order.paymentStatus === 'Paid',
      throwOnSmtpError: true,
    });

    if (!receiptNotification.recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No customer email found on this order. Please enter a recipient email address first.',
      });
    }

    const updatedShipping = {
      ...(order.shippingAddress || {}),
      receiptEmail: receiptNotification.recipientEmail || requestedEmail || order.shippingAddress?.receiptEmail || '',
      receiptSent: Boolean(receiptNotification.sent),
      receiptMode: receiptNotification.mode || 'preview',
      receiptSentAt: receiptNotification.sentAt || new Date().toISOString(),
      receiptPreviewUrl: receiptNotification.previewUrl || order.shippingAddress?.receiptPreviewUrl || null,
    };

    order = await orderService.updateOrder(order.id, { shippingAddress: updatedShipping }) || order;

    return res.status(200).json({
      success: true,
      order,
      receiptNotification,
      message: receiptNotification.message,
    });
  } catch (error) {
    console.error('Resend receipt error:', error);
    return res.status(500).json({ success: false, message: 'Failed to resend receipt email: ' + error.message });
  }
};

/**
 * Real-time Server-Sent Events (SSE) stream for a specific orderNumber
 */
exports.streamOrderEvents = (req, res) => {
  const targetOrderNum = String(req.params.orderNumber || '').trim().toUpperCase();
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(': connected\n\n');

  const onOrderUpdated = (updatedOrder) => {
    if (!updatedOrder) return;
    if (String(updatedOrder.orderNumber || '').toUpperCase() === targetOrderNum) {
      res.write(`data: ${JSON.stringify(updatedOrder)}\n\n`);
    }
  };

  orderEventBus.on('order:updated', onOrderUpdated);
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEventBus.off('order:updated', onOrderUpdated);
  });
};

/**
 * Real-time Server-Sent Events (SSE) stream for all orders belonging to the authenticated user
 */
exports.streamMyOrderEvents = (req, res) => {
  const token = String(req.query.token || '').trim();
  const secret = process.env.JWT_SECRET || 'gzen_phone_store_jwt_secret_phnom_penh_2026';
  let userId = null;

  try {
    const decoded = jwt.verify(token, secret);
    userId = decoded?.id;
  } catch {
    return res.status(401).json({ success: false, message: 'Unauthorized SSE stream.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(': connected\n\n');

  const onOrderUpdated = (updatedOrder) => {
    if (!updatedOrder) return;
    if (String(updatedOrder.userId || '') === String(userId)) {
      res.write(`data: ${JSON.stringify(updatedOrder)}\n\n`);
    }
  };

  orderEventBus.on('order:updated', onOrderUpdated);
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEventBus.off('order:updated', onOrderUpdated);
  });
};
