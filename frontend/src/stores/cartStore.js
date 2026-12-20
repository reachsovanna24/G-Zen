import { defineStore } from 'pinia';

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
};

const CAMBODIA_PROVINCE_LIST = [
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

const NATIONWIDE_COURIER_FEE = 2.5;
const DISTRICT_FEES = {
  ...PHNOM_PENH_FEES,
  ...Object.fromEntries(CAMBODIA_PROVINCE_LIST.map((p) => [p, NATIONWIDE_COURIER_FEE])),
};

const DELIVERY_CARRIERS = [
  { id: 'Phnom Penh Express', feeLabel: '$1.50 - $3.00', scope: 'phnom_penh' },
  { id: 'VET Express', feeLabel: '$2.50', scope: 'cambodia' },
  { id: 'J&T Express', feeLabel: '$2.50', scope: 'cambodia' },
  { id: 'Store Pickup', feeLabel: '$0.00', scope: 'pickup' },
];

function computeFee(district, deliveryMethod) {
  if (deliveryMethod === 'Store Pickup') return 0;
  if (deliveryMethod === 'VET Express' || deliveryMethod === 'J&T Express') return NATIONWIDE_COURIER_FEE;
  return DISTRICT_FEES[district] !== undefined ? DISTRICT_FEES[district] : 2.0;
}

export const useCartStore = defineStore('cart', {
  state: () => {
    let savedItems = [];
    try {
      savedItems = JSON.parse(localStorage.getItem('gzen_cart') || '[]');
    } catch (e) {
      savedItems = [];
    }
    return {
      items: savedItems,
      isCartOpen: false,
      selectedDistrict: 'Toul Kork',
      deliveryMethod: 'Phnom Penh Express',
      paymentMethod: 'KHQR', // default preferred in Cambodia
    };
  },

  getters: {
    cartCount: (state) => state.items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: (state) => {
      const sum = state.items.reduce((acc, item) => acc + item.price * item.quantity, 0);
      return parseFloat(sum.toFixed(2));
    },
    deliveryFee: (state) => {
      if (state.items.length === 0) return 0;
      return computeFee(state.selectedDistrict, state.deliveryMethod);
    },
    total: (state) => {
      if (state.items.length === 0) return 0;
      const fee = computeFee(state.selectedDistrict, state.deliveryMethod);
      const sum = state.items.reduce((acc, item) => acc + item.price * item.quantity, 0);
      return parseFloat((sum + fee).toFixed(2));
    },
    phnomPenhDistricts: () => Object.keys(PHNOM_PENH_FEES),
    cambodiaProvinces: () => CAMBODIA_PROVINCE_LIST,
    districts: () => [...Object.keys(PHNOM_PENH_FEES), ...CAMBODIA_PROVINCE_LIST],
    deliveryCarriers: () => DELIVERY_CARRIERS,
  },

  actions: {
    persist() {
      localStorage.setItem('gzen_cart', JSON.stringify(this.items));
    },

    addToCart(product, quantity = 1) {
      const existing = this.items.find((i) => i.id === product.id);
      if (existing) {
        existing.quantity += quantity;
      } else {
        this.items.push({
          id: product.id,
          name: product.name,
          price: product.price,
          originalPrice: product.originalPrice,
          image: product.image,
          category: product.category,
          brand: product.brand,
          stock: product.stock,
          quantity: quantity,
        });
      }
      this.persist();
      this.isCartOpen = true;
    },

    updateQuantity(productId, delta) {
      const item = this.items.find((i) => i.id === productId);
      if (item) {
        item.quantity += delta;
        if (item.quantity <= 0) {
          this.removeFromCart(productId);
        } else {
          this.persist();
        }
      }
    },

    removeFromCart(productId) {
      this.items = this.items.filter((i) => i.id !== productId);
      this.persist();
    },

    clearCart() {
      this.items = [];
      this.persist();
    },

    openCart() {
      this.isCartOpen = true;
    },

    closeCart() {
      this.isCartOpen = false;
    },

    toggleCart() {
      this.isCartOpen = !this.isCartOpen;
    },

    setDistrict(district) {
      this.selectedDistrict = district;
      if (CAMBODIA_PROVINCE_LIST.includes(district) && (this.deliveryMethod === 'Phnom Penh Express' || this.deliveryMethod === 'Store Pickup')) {
        this.deliveryMethod = 'VET Express';
      } else if (PHNOM_PENH_FEES[district] !== undefined && (this.deliveryMethod === 'VET Express' || this.deliveryMethod === 'J&T Express')) {
        // Keep chosen courier if customer explicitly picked VET/J&T inside Phnom Penh, otherwise Phnom Penh Express works seamlessly
      }
    },

    setDeliveryMethod(method) {
      this.deliveryMethod = method;
      if (method === 'Phnom Penh Express' && CAMBODIA_PROVINCE_LIST.includes(this.selectedDistrict)) {
        this.selectedDistrict = 'Toul Kork';
      }
    },

    setPaymentMethod(method) {
      this.paymentMethod = method;
    }
  }
});
