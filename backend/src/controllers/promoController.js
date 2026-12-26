const { settingService } = require('../services/dataService');

const PROMOS_KEY = 'promo_codes_list';

async function loadPromos() {
  try {
    const raw = await settingService.getSetting(PROMOS_KEY);
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {}
  return [];
}

async function savePromos(list) {
  await settingService.setSetting(PROMOS_KEY, list);
}

function evaluatePromo(promo, subtotal) {
  if (!promo || !promo.active) {
    return { valid: false, message: 'Promo code is inactive or invalid.' };
  }
  if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) {
    return { valid: false, message: 'This promo code has expired.' };
  }
  const minSpend = Number(promo.minSpend || 0);
  if (subtotal < minSpend) {
    return { valid: false, message: `Minimum order of $${minSpend.toFixed(2)} required for this code.` };
  }

  let discountAmount = 0;
  if (promo.type === 'percent') {
    discountAmount = (subtotal * Number(promo.value || 0)) / 100;
  } else {
    discountAmount = Number(promo.value || 0);
  }
  discountAmount = Math.min(subtotal, Math.max(0, parseFloat(discountAmount.toFixed(2))));

  return {
    valid: true,
    discountAmount,
    promo,
  };
}

exports.evaluatePromoByCode = async (code, subtotal) => {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return { valid: false, message: 'Please enter a promo code.' };
  const promos = await loadPromos();
  const match = promos.find((p) => String(p.code || '').toUpperCase() === cleanCode);
  return evaluatePromo(match, Number(subtotal || 0));
};

exports.incrementPromoUsage = async (code) => {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return;
  const promos = await loadPromos();
  const idx = promos.findIndex((p) => String(p.code || '').toUpperCase() === cleanCode);
  if (idx !== -1) {
    promos[idx].usageCount = Number(promos[idx].usageCount || 0) + 1;
    await savePromos(promos);
  }
};

exports.validatePromo = async (req, res) => {
  try {
    const { code, subtotal } = req.body || {};
    const result = await exports.evaluatePromoByCode(code, subtotal);
    if (!result.valid) {
      return res.status(400).json({ success: false, message: result.message });
    }
    return res.status(200).json({
      success: true,
      code: result.promo.code,
      type: result.promo.type,
      value: result.promo.value,
      discountAmount: result.discountAmount,
      message: `Code "${result.promo.code}" applied (-$${result.discountAmount.toFixed(2)})!`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to validate promo code.' });
  }
};

exports.getAllPromos = async (req, res) => {
  try {
    const promos = await loadPromos();
    return res.status(200).json({ success: true, promos });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load promo codes.' });
  }
};

exports.createPromo = async (req, res) => {
  try {
    const { code, type, value, minSpend, expiresAt } = req.body || {};
    const cleanCode = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
    const numValue = Number(value);

    if (!cleanCode || !['percent', 'fixed'].includes(type) || !numValue || numValue <= 0) {
      return res.status(400).json({ success: false, message: 'Valid code, type (percent/fixed), and value > 0 are required.' });
    }
    if (type === 'percent' && numValue > 90) {
      return res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 90%.' });
    }

    const promos = await loadPromos();
    if (promos.some((p) => String(p.code).toUpperCase() === cleanCode)) {
      return res.status(400).json({ success: false, message: `Promo code "${cleanCode}" already exists.` });
    }

    const newPromo = {
      id: `promo_${Date.now()}`,
      code: cleanCode,
      type,
      value: numValue,
      minSpend: Number(minSpend || 0),
      expiresAt: expiresAt || null,
      active: true,
      usageCount: 0,
      createdAt: new Date().toISOString(),
    };

    promos.unshift(newPromo);
    await savePromos(promos);

    return res.status(201).json({ success: true, promo: newPromo, message: `Promo code ${cleanCode} created!` });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to create promo code.' });
  }
};

exports.togglePromo = async (req, res) => {
  try {
    const { id } = req.params;
    const promos = await loadPromos();
    const idx = promos.findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Promo code not found.' });
    }
    promos[idx].active = !promos[idx].active;
    await savePromos(promos);
    return res.status(200).json({ success: true, promo: promos[idx] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update promo code.' });
  }
};

exports.deletePromo = async (req, res) => {
  try {
    const { id } = req.params;
    const promos = await loadPromos();
    const filtered = promos.filter((p) => p.id !== id);
    await savePromos(filtered);
    return res.status(200).json({ success: true, message: 'Promo code deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete promo code.' });
  }
};
