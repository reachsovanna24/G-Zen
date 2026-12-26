<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore } from '../stores/cartStore';
import { useAuthStore } from '../stores/authStore';
import { useLanguageStore } from '../stores/languageStore';
import { FALLBACK_PRODUCT_IMAGE, handleImageError } from '../utils/imageFallback';
import api from '../services/api';
import KHQRModal from '../components/KHQRModal.vue';
import GoogleAuthModal from '../components/GoogleAuthModal.vue';
import { useGoogleAuth } from '../composables/useGoogleAuth';
import { 
  ShoppingBag, 
  MapPin, 
  CreditCard, 
  Truck, 
  Package,
  Store,
  CheckCircle2, 
  ShieldCheck, 
  AlertCircle,
  AlertTriangle,
  QrCode,
  User,
  Lock,
  Mail,
  Phone,
  ArrowRight,
  Sparkles,
  DollarSign,
  Eye,
  EyeOff
} from 'lucide-vue-next';

const router = useRouter();
const cartStore = useCartStore();
const authStore = useAuthStore();
const langStore = useLanguageStore();

// Guest checkout auth tabs: 'register' | 'login'
const authMode = ref('register');

// Registration / Guest Auth form
const authForm = ref({
  name: '',
  email: '',
  password: '',
  phone: '',
  district: cartStore.selectedDistrict || 'Toul Kork',
  addressNote: '',
});

// Existing user login inside checkout
const loginForm = ref({
  email: '',
  password: '',
});

// Shipping Address for logged-in user
const shippingData = ref({
  fullName: authStore.user?.name || '',
  phone: authStore.user?.phone || '',
  receiptEmail: authStore.user?.email || '',
  district: cartStore.selectedDistrict || 'Toul Kork',
  addressNote: authStore.user?.address || '',
  courierBranch: '',
  notes: '',
  abaTransactionRef: '',
});

// Synchronize if user changes (including saved Profile defaults)
watch(() => authStore.user, (u) => {
  if (u) {
    shippingData.value.fullName = u.role === 'admin' ? '' : (u.name || '');
    shippingData.value.phone = u.role === 'admin' ? '' : (u.phone || '');
    shippingData.value.receiptEmail = u.role === 'admin' ? '' : (u.email || shippingData.value.receiptEmail || '');
    shippingData.value.addressNote = u.role === 'admin' ? '' : (u.address || '');
    if (u.defaultDistrict && cartStore.districts.includes(u.defaultDistrict)) {
      shippingData.value.district = u.defaultDistrict;
      cartStore.setDistrict(u.defaultDistrict);
    }
    if (u.preferredPayment && ['KHQR', 'ABA Bank', 'Cash on Delivery'].includes(u.preferredPayment)) {
      cartStore.setPaymentMethod(u.preferredPayment);
    }
  }
}, { immediate: true });

const isSubmitting = ref(false);
const isAuthProcessing = ref(false);
const errorMessage = ref('');
const isKHQROpen = ref(false);
const isGoogleModalOpen = ref(false);
const showGuestPassword = ref(false);
const showLoginPassword = ref(false);

const promoInput = ref('');
const appliedPromo = ref(null);
const promoLoading = ref(false);
const promoError = ref('');

const finalTotal = computed(() => {
  const discount = appliedPromo.value ? Number(appliedPromo.value.discountAmount || 0) : 0;
  return Math.max(0.01, parseFloat((cartStore.total - discount).toFixed(2)));
});

const applyPromoCode = async () => {
  promoError.value = '';
  const code = promoInput.value.trim().toUpperCase();
  if (!code) {
    promoError.value = langStore.isKhmer ? 'សូមបញ្ចូលកូដបញ្ចុះតម្លៃ' : 'Please enter a promo code.';
    return;
  }
  promoLoading.value = true;
  try {
    const res = await api.post('/promos/validate', {
      code,
      subtotal: cartStore.subtotal,
    });
    if (res.success) {
      appliedPromo.value = {
        code: res.code,
        discountAmount: res.discountAmount,
        message: res.message,
      };
    }
  } catch (err) {
    appliedPromo.value = null;
    promoError.value = err.message || 'Invalid promo code.';
  } finally {
    promoLoading.value = false;
  }
};

const removePromoCode = () => {
  appliedPromo.value = null;
  promoInput.value = '';
  promoError.value = '';
};

const paymentNotice = ref(null);

const handleGoogleCheckoutSuccess = (res) => {
  errorMessage.value = '';
  // authStore already has the updated user & token
  // shippingData will automatically be populated by watch(() => authStore.user)
};

const { googleLoading, triggerGoogleSignIn } = useGoogleAuth({
  mode: 'auth',
  onSuccess: handleGoogleCheckoutSuccess,
  openFallbackModal: () => { isGoogleModalOpen.value = true; },
});

const setPayment = (method) => {
  cartStore.setPaymentMethod(method);
  paymentNotice.value = null;
};

const setDelivery = (method) => {
  cartStore.setDeliveryMethod(method);
  shippingData.value.district = cartStore.selectedDistrict;
  paymentNotice.value = null;
};

const handleDistrictChange = () => {
  cartStore.setDistrict(shippingData.value.district);
};

const handleGuestDistrictChange = () => {
  cartStore.setDistrict(authForm.value.district);
};

// Handle inline Registration during checkout
const handleCheckoutRegister = async () => {
  errorMessage.value = '';
  if (!authForm.value.name.trim() || !authForm.value.email.trim() || !authForm.value.password.trim() || !authForm.value.phone.trim() || !authForm.value.addressNote.trim()) {
    errorMessage.value = 'Please fill out all registration and delivery fields.';
    return;
  }

  isAuthProcessing.value = true;
  try {
    await authStore.register({
      name: authForm.value.name,
      email: authForm.value.email,
      password: authForm.value.password,
      phone: authForm.value.phone,
      address: `${authForm.value.district}, ${authForm.value.addressNote}`,
    });

    shippingData.value.fullName = authForm.value.name;
    shippingData.value.phone = authForm.value.phone;
    shippingData.value.receiptEmail = authForm.value.email;
    shippingData.value.district = authForm.value.district;
    shippingData.value.addressNote = authForm.value.addressNote;
  } catch (err) {
    errorMessage.value = err.message || 'Registration failed. Please check your information.';
  } finally {
    isAuthProcessing.value = false;
  }
};

// Handle inline Login during checkout
const handleCheckoutLogin = async () => {
  errorMessage.value = '';
  if (!loginForm.value.email.trim() || !loginForm.value.password.trim()) {
    errorMessage.value = 'Please provide your email and password.';
    return;
  }

  isAuthProcessing.value = true;
  try {
    const res = await authStore.login(loginForm.value.email, loginForm.value.password);
    shippingData.value.fullName = res.user.name;
    shippingData.value.phone = res.user.phone || '';
    shippingData.value.receiptEmail = res.user.email || loginForm.value.email || '';
    shippingData.value.addressNote = res.user.address || '';
  } catch (err) {
    errorMessage.value = err.message || 'Login failed. Please check credentials.';
  } finally {
    isAuthProcessing.value = false;
  }
};

const activeOrder = ref(null);
const activeKhqr = ref(null);

const handleCheckoutSubmit = async () => {
  errorMessage.value = '';

  if (!authStore.isAuthenticated) {
    errorMessage.value = 'Please create an account or sign in to complete your checkout.';
    return;
  }

  if (!shippingData.value.fullName.trim()) {
    errorMessage.value = 'Recipient full name is required.';
    return;
  }
  if (!shippingData.value.phone.trim()) {
    errorMessage.value = 'Recipient phone number is required.';
    return;
  }
  if (!shippingData.value.addressNote.trim() && cartStore.deliveryMethod !== 'Store Pickup') {
    errorMessage.value = 'Please enter your street, house number, or VET / J&T branch details in Cambodia.';
    return;
  }

  if (cartStore.items.length === 0) {
    errorMessage.value = 'Your cart is empty.';
    return;
  }

  await processOrder();
};

const onKHQRPaymentSuccess = async (paymentResult) => {
  isKHQROpen.value = false;
  paymentNotice.value = null;
  cartStore.clearCart();
  const orderNum = activeOrder.value?.orderNumber || paymentResult?.order?.orderNumber;
  if (orderNum) {
    router.push(`/order-success/${orderNum}`);
  }
};

const handleModalClose = () => {
  isKHQROpen.value = false;
  // If payment was not completed, stay on Checkout, DO NOT clear cart, and DO NOT route to confirmation
  if (activeOrder.value) {
    paymentNotice.value = {
      orderNumber: activeOrder.value.orderNumber,
      amount: activeOrder.value.totalAmount,
    };
  }
};

const resumeKHQRPayment = () => {
  if (activeOrder.value) {
    isKHQROpen.value = true;
  } else {
    handleCheckoutSubmit();
  }
};

const dismissPaymentNotice = () => {
  paymentNotice.value = null;
  activeOrder.value = null;
  activeKhqr.value = null;
};

const processOrder = async () => {
  isSubmitting.value = true;
  errorMessage.value = '';

  // If customer is resuming KHQR on the active order
  if (cartStore.paymentMethod === 'KHQR' && activeOrder.value && activeOrder.value.totalAmount === cartStore.total) {
    isKHQROpen.value = true;
    isSubmitting.value = false;
    return;
  }

  try {
    const fallbackPickupAddress = 'Self-Pickup at G-Zen Flagship Showroom (St. 315, Toul Kork)';
    const payload = {
      items: cartStore.items.map((i) => ({
        productId: i.id,
        name: i.name,
        price: i.price,
        quantity: i.quantity,
      })),
      shippingAddress: {
        fullName: shippingData.value.fullName,
        phone: shippingData.value.phone,
        receiptEmail: (shippingData.value.receiptEmail || authStore.user?.email || '').trim().toLowerCase(),
        district: shippingData.value.district,
        addressNote: shippingData.value.addressNote.trim() || fallbackPickupAddress,
        deliveryMethod: cartStore.deliveryMethod,
        courierBranch: shippingData.value.courierBranch?.trim() || '',
      },
      deliveryMethod: cartStore.deliveryMethod,
      paymentMethod: cartStore.paymentMethod,
      transactionRef: shippingData.value.abaTransactionRef || null,
      notes: shippingData.value.notes,
      promoCode: appliedPromo.value?.code || undefined,
    };

    const res = await api.post('/orders', payload);

    if (res.success) {
      if (cartStore.paymentMethod === 'KHQR') {
        activeOrder.value = res.order;
        activeKhqr.value = res.khqr || res.order;
        paymentNotice.value = null;
        isKHQROpen.value = true;
      } else {
        paymentNotice.value = null;
        cartStore.clearCart();
        router.push(`/order-success/${res.order.orderNumber}`);
      }
    }
  } catch (err) {
    console.error('Order checkout error:', err);
    errorMessage.value = err.message || 'Failed to place order. Please try again.';
  } finally {
    isSubmitting.value = false;
  }
};
</script>

<template>
  <div class="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10">
    <div class="mb-6 sm:mb-8">
      <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">{{ langStore.t('checkout.title') }}</h1>
      <p class="text-xs sm:text-sm text-slate-400 mt-1">{{ langStore.t('checkout.subtitle') }}</p>
    </div>

    <!-- Empty Cart Warning -->
    <div v-if="cartStore.items.length === 0" class="glass-panel p-8 sm:p-12 text-center rounded-2xl sm:rounded-3xl border border-slate-800 max-w-md mx-auto">
      <ShoppingBag class="w-16 h-16 text-slate-500 mx-auto mb-4" />
      <h2 class="text-lg font-bold text-white">{{ langStore.t('cart.emptyTitle') }}</h2>
      <p class="text-xs text-slate-400 mt-1 mb-6">{{ langStore.t('cart.emptySubtitle') }}</p>
      <router-link to="/shop" class="px-6 py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-glow">
        {{ langStore.t('cart.startShopping') }}
      </router-link>
    </div>

    <div v-else class="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10">
      <!-- Left Column -->
      <div class="lg:col-span-7 space-y-6 sm:space-y-8">
        <!-- Error Alert -->
        <div v-if="errorMessage" class="p-3.5 sm:p-4 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle class="w-4 h-4 shrink-0" />
          <span>{{ errorMessage }}</span>
        </div>

        <!-- Payment Incomplete Alert: Shown when KHQR window is closed before payment -->
        <div v-if="paymentNotice" class="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-950/70 via-slate-900 to-amber-950/50 border border-amber-500/50 text-amber-200 text-xs space-y-3.5 shadow-xl animate-in fade-in slide-in-from-top-2">
          <div class="flex items-start gap-3">
            <div class="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0 mt-0.5">
              <AlertTriangle class="w-5 h-5 animate-pulse" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="font-bold text-white text-sm sm:text-base flex flex-wrap items-center gap-2">
                <span>{{ langStore.t('checkout.paymentCancelledTitle') }}</span>
                <span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold">
                  {{ paymentNotice.orderNumber }}
                </span>
              </div>
              <p class="text-slate-300 text-xs mt-1.5 leading-relaxed">
                {{ langStore.t('checkout.paymentCancelledDesc') }}
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2.5 pt-1.5 border-t border-amber-900/40">
            <button 
              type="button"
              @click="resumeKHQRPayment"
              class="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-2 shadow-md transition-all cursor-pointer hover:scale-[1.02]"
            >
              <QrCode class="w-4 h-4" />
              <span>{{ langStore.t('checkout.resumeKhqr') }}</span>
            </button>
            <button 
              type="button"
              @click="dismissPaymentNotice"
              class="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 font-medium text-xs border border-slate-700 transition-all cursor-pointer"
            >
              {{ langStore.t('checkout.changeMethod') }}
            </button>
          </div>
        </div>

        <!-- 1. AUTHENTICATION GATE: IF GUEST / NEW USER, REGISTER ACCOUNT BEFORE ORDERING -->
        <div v-if="!authStore.isAuthenticated" class="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-800 space-y-5 sm:space-y-6">
          <div class="flex items-center gap-2.5 pb-4 border-b border-slate-800">
            <div class="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
              1
            </div>
            <div>
              <h2 class="text-base font-bold text-white">{{ langStore.t('checkout.accountRequired') }}</h2>
              <p class="text-xs text-slate-400">{{ langStore.t('checkout.accountRequiredDesc') }}</p>
            </div>
          </div>

          <!-- Quick Google Checkout Banner -->
          <div class="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-emerald-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <div class="w-6 h-6 bg-white rounded-full p-0.5 flex items-center justify-center shrink-0 shadow-sm">
                  <svg viewBox="0 0 24 24" class="w-4 h-4">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                </div>
                <h3 class="text-sm font-bold text-white tracking-tight">
                  {{ langStore.t('auth.quickGoogleCheckout') }}
                </h3>
                <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">1-Click Auto</span>
              </div>
              <p class="text-xs text-slate-400 leading-relaxed max-w-md">
                {{ langStore.t('auth.quickGoogleCheckoutDesc') }}
              </p>
            </div>
            <button 
              type="button"
              :disabled="googleLoading"
              @click="triggerGoogleSignIn"
              class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer shrink-0 hover:scale-[1.02] disabled:opacity-50"
            >
              <span>{{ langStore.t('auth.continueWithGoogle') }}</span>
              <ArrowRight class="w-4 h-4" />
            </button>
          </div>

          <!-- Divider -->
          <div class="flex items-center gap-3">
            <div class="flex-1 h-px bg-slate-800"></div>
            <span class="text-[11px] text-slate-500 uppercase tracking-wider font-semibold">
              {{ langStore.t('auth.orContinueWithEmail') }}
            </span>
            <div class="flex-1 h-px bg-slate-800"></div>
          </div>

          <!-- Auth Mode Toggle -->
          <div class="flex items-center gap-2 p-1 bg-slate-950 rounded-2xl border border-slate-800">
            <button 
              type="button"
              @click="authMode = 'register'"
              class="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer"
              :class="authMode === 'register' ? 'bg-emerald-500 text-slate-950 shadow-glow' : 'text-slate-400 hover:text-white'"
            >
              {{ langStore.t('checkout.newCustomerTab') }}
            </button>
            <button 
              type="button"
              @click="authMode = 'login'"
              class="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer"
              :class="authMode === 'login' ? 'bg-emerald-500 text-slate-950 shadow-glow' : 'text-slate-400 hover:text-white'"
            >
              {{ langStore.t('checkout.returningCustomerTab') }}
            </button>
          </div>

          <!-- TAB: CREATE NEW ACCOUNT & FILL SHIPPING DETAILS -->
          <form v-if="authMode === 'register'" @submit.prevent="handleCheckoutRegister" class="space-y-4 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('auth.fullName') }} *</label>
                <input 
                  v-model="authForm.name"
                  type="text" 
                  placeholder="e.g. Sokha Rith" 
                  required
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.phoneCambodia') }} *</label>
                <input 
                  v-model="authForm.phone"
                  type="text" 
                  placeholder="e.g. 098 765 432" 
                  required
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('auth.emailLabel') }} *</label>
                <input 
                  v-model="authForm.email"
                  type="email" 
                  placeholder="e.g. sokha@example.com" 
                  required
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="block font-semibold text-slate-300">{{ langStore.t('auth.passwordLabel') }} *</label>
                  <span class="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                    <ShieldCheck class="w-3 h-3" />
                    <span>Bcrypt</span>
                  </span>
                </div>
                <div class="relative">
                  <input 
                    v-model="authForm.password"
                    :type="showGuestPassword ? 'text' : 'password'" 
                    placeholder="Minimum 6 characters" 
                    required
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button 
                    type="button"
                    @click="showGuestPassword = !showGuestPassword"
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors cursor-pointer"
                    tabindex="-1"
                    :aria-label="showGuestPassword ? 'Hide password' : 'Show password'"
                  >
                    <EyeOff v-if="showGuestPassword" class="w-4 h-4" />
                    <Eye v-else class="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.districtPhnomPenh') }} *</label>
                <select 
                  v-model="authForm.district"
                  @change="handleGuestDistrictChange"
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                >
                  <optgroup :label="langStore.t('checkout.phnomPenhGroup')">
                    <option v-for="district in cartStore.phnomPenhDistricts" :key="district" :value="district">
                      {{ district }}
                    </option>
                  </optgroup>
                  <optgroup :label="langStore.t('checkout.provincesGroup')">
                    <option v-for="prov in cartStore.cambodiaProvinces" :key="prov" :value="prov">
                      {{ prov }} (VET / J&T Express — $2.50)
                    </option>
                  </optgroup>
                </select>
              </div>

              <div>
                <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.streetHouse') }} *</label>
                <input 
                  v-model="authForm.addressNote"
                  type="text" 
                  placeholder="e.g. House #42, St. 315" 
                  required
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button 
              type="submit"
              :disabled="isAuthProcessing"
              class="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <User class="w-4 h-4" />
              <span>{{ isAuthProcessing ? langStore.t('checkout.creatingAccount') : langStore.t('checkout.registerAndContinue') }}</span>
            </button>
          </form>

          <!-- TAB: EXISTING USER LOGIN -->
          <form v-else @submit.prevent="handleCheckoutLogin" class="space-y-4 text-xs">
            <div>
              <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('auth.emailLabel') }}</label>
              <input 
                v-model="loginForm.email"
                type="email" 
                placeholder="customer@example.com" 
                required
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="block font-semibold text-slate-300">{{ langStore.t('auth.passwordLabel') }}</label>
                <span class="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
                  <ShieldCheck class="w-3 h-3" />
                  <span>Bcrypt</span>
                </span>
              </div>
              <div class="relative">
                <input 
                  v-model="loginForm.password"
                  :type="showLoginPassword ? 'text' : 'password'" 
                  placeholder="••••••••" 
                  required
                  class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-10 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button 
                  type="button"
                  @click="showLoginPassword = !showLoginPassword"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors cursor-pointer"
                  tabindex="-1"
                  :aria-label="showLoginPassword ? 'Hide password' : 'Show password'"
                >
                  <EyeOff v-if="showLoginPassword" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <button 
              type="submit"
              :disabled="isAuthProcessing"
              class="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Lock class="w-4 h-4" />
              <span>{{ isAuthProcessing ? langStore.t('checkout.authenticating') : langStore.t('checkout.signInAndContinue') }}</span>
            </button>
          </form>
        </div>

        <!-- 2. LOGGED-IN CUSTOMER DELIVERY DETAILS -->
        <div v-else class="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-800 space-y-5">
          <div class="flex items-center justify-between pb-3 border-b border-slate-800">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                1
              </div>
              <div>
                <h2 class="text-base font-bold text-white">{{ langStore.t('checkout.deliveryAddress') }}</h2>
                <div class="text-xs text-emerald-400">{{ langStore.t('checkout.signedInAs') }} {{ authStore.userName }} ({{ authStore.user?.email }})</div>
              </div>
            </div>
            <div class="flex items-center gap-3 shrink-0">
              <router-link
                to="/profile"
                class="text-xs text-emerald-400 hover:underline font-semibold"
              >
                {{ langStore.t('profile.editProfileBtn') }}
              </router-link>
              <button 
                @click="authStore.logout()"
                class="text-xs text-slate-400 hover:text-red-400 underline font-semibold cursor-pointer"
              >
                {{ langStore.t('checkout.switchAccount') }}
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.recipientName') }} *</label>
              <input 
                v-model="shippingData.fullName"
                type="text" 
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.phoneCambodia') }} *</label>
              <input 
                v-model="shippingData.phone"
                type="text" 
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.districtPhnomPenh') }} *</label>
            <select 
              v-model="shippingData.district"
              @change="handleDistrictChange"
              class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <optgroup :label="langStore.t('checkout.phnomPenhGroup')">
                <option v-for="district in cartStore.phnomPenhDistricts" :key="district" :value="district">
                  {{ district }}
                </option>
              </optgroup>
              <optgroup :label="langStore.t('checkout.provincesGroup')">
                <option v-for="prov in cartStore.cambodiaProvinces" :key="prov" :value="prov">
                  {{ prov }} (VET / J&T Express — $2.50)
                </option>
              </optgroup>
            </select>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">
              {{ langStore.t('checkout.streetHouse') }} {{ cartStore.deliveryMethod === 'Store Pickup' ? '' : '*' }}
            </label>
            <input 
              v-model="shippingData.addressNote"
              type="text" 
              :placeholder="cartStore.deliveryMethod === 'Store Pickup' ? 'Self-Pickup at G-Zen Flagship Showroom (St. 315, Toul Kork)' : 'e.g. House #42, St. 315 / VET Branch Area'"
              class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">{{ langStore.t('checkout.deliveryInstructions') }}</label>
              <input 
                v-model="shippingData.notes"
                type="text" 
                :placeholder="langStore.t('checkout.deliveryInstructionsPlaceholder')" 
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                <Mail class="w-3.5 h-3.5 text-emerald-400" />
                <span>{{ langStore.t('checkout.receiptEmailLabel') }} *</span>
              </label>
              <input 
                v-model="shippingData.receiptEmail"
                type="email" 
                :placeholder="langStore.t('checkout.receiptEmailPlaceholder')" 
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        <!-- 3. DELIVERY PARTNER (CAMBODIA) & PAYMENT METHOD -->
        <div class="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-800 space-y-6" :class="{ 'opacity-60 pointer-events-none': !authStore.isAuthenticated }">
          <!-- Cambodia Delivery Partner Sub-Section -->
          <div class="space-y-4">
            <div class="flex items-center gap-2.5 pb-3 border-b border-slate-800">
              <div class="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                2
              </div>
              <div>
                <h2 class="text-base font-bold text-white">{{ langStore.t('checkout.deliveryCarrierTitle') }}</h2>
                <p class="text-xs text-slate-400">{{ langStore.t('checkout.deliveryCarrierSubtitle') }}</p>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <!-- Courier 1: Phnom Penh 1-Hour Express -->
              <div 
                @click="setDelivery('Phnom Penh Express')"
                class="p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3"
                :class="cartStore.deliveryMethod === 'Phnom Penh Express' 
                  ? 'bg-emerald-950/30 border-emerald-500 shadow-glow' 
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                    <Truck class="w-4 h-4" />
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate">{{ langStore.t('checkout.ppExpressTitle') }}</div>
                    <div class="text-[11px] text-slate-400 truncate">{{ langStore.t('checkout.ppExpressDesc') }}</div>
                  </div>
                </div>
                <span class="text-xs font-extrabold text-emerald-400 shrink-0">$1.50+</span>
              </div>

              <!-- Courier 2: VET Express (Vireak Buntham - Cambodia Nationwide) -->
              <div 
                @click="setDelivery('VET Express')"
                class="p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3"
                :class="cartStore.deliveryMethod === 'VET Express' 
                  ? 'bg-amber-950/30 border-amber-500 shadow-glow' 
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <span class="badge-vet font-black shrink-0">VET</span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate">{{ langStore.t('checkout.vetExpressTitle') }}</div>
                    <div class="text-[11px] text-slate-400 truncate">{{ langStore.t('checkout.vetExpressDesc') }}</div>
                  </div>
                </div>
                <span class="text-xs font-extrabold text-amber-400 shrink-0">$2.50</span>
              </div>

              <!-- Courier 3: J&T Express Cambodia -->
              <div 
                @click="setDelivery('J&T Express')"
                class="p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3"
                :class="cartStore.deliveryMethod === 'J&T Express' 
                  ? 'bg-rose-950/30 border-rose-500 shadow-glow' 
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <span class="badge-jt font-black shrink-0">J&T</span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate">{{ langStore.t('checkout.jtExpressTitle') }}</div>
                    <div class="text-[11px] text-slate-400 truncate">{{ langStore.t('checkout.jtExpressDesc') }}</div>
                  </div>
                </div>
                <span class="text-xs font-extrabold text-rose-400 shrink-0">$2.50</span>
              </div>

              <!-- Courier 4: Store Pickup -->
              <div 
                @click="setDelivery('Store Pickup')"
                class="p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3"
                :class="cartStore.deliveryMethod === 'Store Pickup' 
                  ? 'bg-sky-950/30 border-sky-500 shadow-glow' 
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                    <Store class="w-4 h-4" />
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate">{{ langStore.t('checkout.storePickupTitle') }}</div>
                    <div class="text-[11px] text-slate-400 truncate">{{ langStore.t('checkout.storePickupDesc') }}</div>
                  </div>
                </div>
                <span class="badge-pickup text-[10px] font-black shrink-0">FREE</span>
              </div>
            </div>

            <!-- VET Express / J&T Express / Store Pickup Details Box -->
            <div 
              v-if="cartStore.deliveryMethod === 'VET Express' || cartStore.deliveryMethod === 'J&T Express'"
              class="p-4 rounded-2xl bg-slate-950/80 border text-xs space-y-2.5"
              :class="cartStore.deliveryMethod === 'VET Express' ? 'border-amber-800/50' : 'border-rose-800/50'"
            >
              <div class="font-bold flex items-center gap-2" :class="cartStore.deliveryMethod === 'VET Express' ? 'text-amber-400' : 'text-rose-400'">
                <Package class="w-4 h-4" />
                <span>{{ cartStore.deliveryMethod === 'VET Express' ? 'VET Express (Vireak Buntham)' : 'J&T Express Cambodia' }}</span>
              </div>
              <p class="text-slate-300 leading-relaxed">
                {{ cartStore.deliveryMethod === 'VET Express' ? langStore.t('checkout.vetExpressInfo') : langStore.t('checkout.jtExpressInfo') }}
              </p>
              <div>
                <label class="block text-slate-400 mb-1">{{ langStore.t('checkout.courierBranchLabel') }}</label>
                <input 
                  v-model="shippingData.courierBranch"
                  type="text" 
                  :placeholder="langStore.t('checkout.courierBranchPlaceholder')" 
                  class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>

            <div 
              v-else-if="cartStore.deliveryMethod === 'Store Pickup'"
              class="p-4 rounded-2xl bg-slate-950/80 border border-sky-800/50 text-xs space-y-1.5"
            >
              <div class="font-bold text-sky-400 flex items-center gap-2">
                <Store class="w-4 h-4" />
                <span>{{ langStore.t('checkout.storePickupTitle') }}</span>
              </div>
              <p class="text-slate-300 leading-relaxed">{{ langStore.t('checkout.storePickupInfo') }}</p>
            </div>
          </div>

          <!-- Payment Method Sub-Section -->
          <div class="space-y-4">
            <div class="flex items-center gap-2.5 pb-3 border-b border-slate-800">
              <div class="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                3
              </div>
              <div>
                <h2 class="text-base font-bold text-white">{{ langStore.t('checkout.paymentMethod') }}</h2>
                <p class="text-xs text-slate-400">{{ langStore.t('checkout.paymentMethodSelect') }}</p>
              </div>
            </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <!-- Option 1: KHQR Instant Payment -->
            <div 
              @click="setPayment('KHQR')"
              class="p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between"
              :class="cartStore.paymentMethod === 'KHQR' 
                ? 'bg-red-950/30 border-red-500 shadow-glow' 
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
            >
              <div class="flex items-center justify-between mb-3">
                <span class="badge-khqr font-black">KHQR</span>
                <div class="w-4 h-4 rounded-full border flex items-center justify-center"
                  :class="cartStore.paymentMethod === 'KHQR' ? 'border-red-500 bg-red-500' : 'border-slate-700'">
                  <div v-if="cartStore.paymentMethod === 'KHQR'" class="w-1.5 h-1.5 rounded-full bg-white"></div>
                </div>
              </div>
              <div>
                <div class="text-xs font-bold text-white">{{ langStore.t('checkout.khqrInstant') }}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">{{ langStore.t('checkout.khqrApps') }}</div>
              </div>
            </div>

            <!-- Option 2: ABA Bank Transfer -->
            <div 
              @click="setPayment('ABA Bank')"
              class="p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between"
              :class="cartStore.paymentMethod === 'ABA Bank' 
                ? 'bg-blue-950/30 border-blue-500 shadow-glow' 
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
            >
              <div class="flex items-center justify-between mb-3">
                <span class="badge-aba font-black">ABA</span>
                <div class="w-4 h-4 rounded-full border flex items-center justify-center"
                  :class="cartStore.paymentMethod === 'ABA Bank' ? 'border-blue-500 bg-blue-500' : 'border-slate-700'">
                  <div v-if="cartStore.paymentMethod === 'ABA Bank'" class="w-1.5 h-1.5 rounded-full bg-white"></div>
                </div>
              </div>
              <div>
                <div class="text-xs font-bold text-white">{{ langStore.t('checkout.abaTransfer') }}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">{{ langStore.t('checkout.accountTransfer') }}</div>
              </div>
            </div>

            <!-- Option 3: Cash on Delivery / Courier COD -->
            <div 
              @click="setPayment('Cash on Delivery')"
              class="p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between"
              :class="cartStore.paymentMethod === 'Cash on Delivery' 
                ? 'bg-emerald-950/30 border-emerald-500 shadow-glow' 
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'"
            >
              <div class="flex items-center justify-between mb-3">
                <DollarSign class="w-5 h-5 text-emerald-400" />
                <div class="w-4 h-4 rounded-full border flex items-center justify-center"
                  :class="cartStore.paymentMethod === 'Cash on Delivery' ? 'border-emerald-500 bg-emerald-500' : 'border-slate-700'">
                  <div v-if="cartStore.paymentMethod === 'Cash on Delivery'" class="w-1.5 h-1.5 rounded-full bg-slate-950"></div>
                </div>
              </div>
              <div>
                <div class="text-xs font-bold text-white">{{ langStore.t('checkout.cashOnDelivery') }}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">
                  {{ (cartStore.deliveryMethod === 'VET Express' || cartStore.deliveryMethod === 'J&T Express') ? langStore.t('checkout.codViaCourier') : cartStore.deliveryMethod === 'Store Pickup' ? langStore.t('checkout.codAtStore') : langStore.t('checkout.payUponDelivery') }}
                </div>
              </div>
            </div>
          </div>

          <!-- ABA Instructions -->
          <div v-if="cartStore.paymentMethod === 'ABA Bank'" class="p-4 rounded-2xl bg-slate-950/80 border border-blue-900/60 text-xs space-y-2">
            <div class="font-bold text-blue-300">{{ langStore.t('checkout.abaInstructions') }}</div>
            <div class="text-slate-300">{{ langStore.t('checkout.accountName') }} <strong>G-ZEN PHONE STORE CO., LTD</strong></div>
            <div class="text-slate-300">{{ langStore.t('checkout.accountNumber') }} <strong class="text-white font-mono">001 888 999</strong> (USD)</div>
            <div>
              <label class="block text-slate-400 mt-2 mb-1">{{ langStore.t('checkout.transactionRefLabel') }}</label>
              <input 
                v-model="shippingData.abaTransactionRef"
                type="text" 
                placeholder="e.g. ABA-TRX-123456" 
                class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>
          </div>
        </div>
      </div>

      <!-- Right Column: Order Summary -->
      <div class="lg:col-span-5">
        <div class="glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-800 lg:sticky lg:top-28 space-y-5 sm:space-y-6">
          <h2 class="text-lg font-bold text-white pb-3 border-b border-slate-800">{{ langStore.t('checkout.orderSummary') }}</h2>

          <!-- Items list -->
          <div class="space-y-3 max-h-64 overflow-y-auto pr-1">
            <div 
              v-for="item in cartStore.items" 
              :key="item.id"
              class="flex items-center gap-3 text-xs"
            >
              <img :src="item.image || FALLBACK_PRODUCT_IMAGE" :alt="item.name" @error="handleImageError" class="w-12 h-12 rounded-lg object-cover bg-slate-900 border border-slate-800 shrink-0" />
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-white truncate">{{ item.name }}</div>
                <div class="text-slate-400">{{ langStore.t('common.quantity') }}: {{ item.quantity }} × ${{ item.price.toLocaleString() }}</div>
              </div>
              <div class="font-bold text-emerald-400">
                ${{ (item.price * item.quantity).toLocaleString() }}
              </div>
            </div>
          </div>

          <!-- Promo Code Input -->
          <div class="pt-3 border-t border-slate-800 space-y-2 text-xs">
            <div class="flex gap-2">
              <input
                v-model="promoInput"
                type="text"
                :disabled="Boolean(appliedPromo)"
                :placeholder="langStore.isKhmer ? 'កូដបញ្ចុះតម្លៃ (ឧ. GZEN10)' : 'Promo code (e.g. GZEN10)'"
                class="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white uppercase font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
              />
              <button
                v-if="!appliedPromo"
                type="button"
                @click="applyPromoCode"
                :disabled="promoLoading"
                class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold border border-slate-700 cursor-pointer disabled:opacity-50"
              >
                {{ promoLoading ? '...' : (langStore.isKhmer ? 'ប្រើកូដ' : 'Apply') }}
              </button>
              <button
                v-else
                type="button"
                @click="removePromoCode"
                class="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/60 text-red-300 font-bold border border-red-800/60 cursor-pointer"
              >
                {{ langStore.isKhmer ? 'ដកចេញ' : 'Remove' }}
              </button>
            </div>
            <div v-if="promoError" class="text-[11px] text-red-400">{{ promoError }}</div>
            <div v-if="appliedPromo" class="text-[11px] text-emerald-400 font-semibold">{{ appliedPromo.message }}</div>
          </div>

          <!-- Price breakdown -->
          <div class="pt-4 border-t border-slate-800 space-y-2 text-xs">
            <div class="flex justify-between text-slate-400">
              <span>{{ langStore.t('common.subtotal') }}</span>
              <span class="text-white font-medium">${{ cartStore.subtotal.toLocaleString() }}</span>
            </div>
            <div class="flex justify-between items-center text-slate-400 gap-2">
              <span class="truncate">{{ langStore.t('cart.deliveryFee') }} ({{ cartStore.deliveryMethod }} • {{ cartStore.selectedDistrict }})</span>
              <span class="text-emerald-400 font-semibold shrink-0">{{ cartStore.deliveryFee === 0 ? 'FREE ($0.00)' : `$${cartStore.deliveryFee.toFixed(2)}` }}</span>
            </div>
            <div v-if="appliedPromo" class="flex justify-between items-center text-emerald-400 font-semibold">
              <span>{{ langStore.isKhmer ? 'បញ្ចុះតម្លៃ' : 'Discount' }} ({{ appliedPromo.code }})</span>
              <span>-${{ Number(appliedPromo.discountAmount).toFixed(2) }}</span>
            </div>
            <div class="flex justify-between text-base font-extrabold text-white pt-2 border-t border-slate-800">
              <span>{{ langStore.t('common.total') }}</span>
              <span class="text-emerald-400">${{ finalTotal.toLocaleString() }}</span>
            </div>
          </div>

          <!-- Checkout Action CTA -->
          <div v-if="!authStore.isAuthenticated" class="p-3 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
            {{ langStore.isKhmer ? 'សូមបង្កើតគណនី ឬចូលគណនីក្នុងជំហានទី ១ ដើម្បីបន្តការបញ្ជាទិញ' : 'Please register or sign in in Step 1 to place your order.' }}
          </div>

          <button 
            v-else
            @click="handleCheckoutSubmit"
            :disabled="isSubmitting"
            class="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-sm shadow-glow flex items-center justify-center gap-2 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <span v-if="!isSubmitting">
              {{ cartStore.paymentMethod === 'KHQR' ? (langStore.isKhmer ? 'ស្កេនបាគង KHQR & បញ្ជាទិញ' : 'Scan KHQR & Place Order') : (langStore.isKhmer ? 'បញ្ជាក់ការបញ្ជាទិញ ($' + finalTotal.toLocaleString() + ')' : 'Confirm Order ($' + finalTotal.toLocaleString() + ')') }}
            </span>
            <span v-else>{{ langStore.t('checkout.processing') }}</span>
            <ArrowRight class="w-4 h-4" />
          </button>

          <div v-if="authStore.isAuthenticated && (shippingData.receiptEmail || authStore.user?.email)" class="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-[11px] text-emerald-300">
            <Mail class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span class="truncate">{{ langStore.t('checkout.receiptSummaryNote') }} <strong class="text-white">{{ shippingData.receiptEmail || authStore.user?.email }}</strong></span>
          </div>

          <div class="flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck class="w-3.5 h-3.5 text-emerald-400" />
            <span>{{ langStore.t('common.warrantyOneYear') }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- KHQR Modal Component with Real-Time Auto-Verification -->
    <KHQRModal 
      :is-open="isKHQROpen"
      :order="activeOrder"
      :khqr-data="activeKhqr"
      :amount="activeOrder?.totalAmount || cartStore.total"
      :order-number="activeOrder?.orderNumber"
      @close="handleModalClose"
      @payment-success="onKHQRPaymentSuccess"
    />

    <!-- Google Quick Checkout Modal -->
    <GoogleAuthModal 
      :is-open="isGoogleModalOpen"
      :default-email="authForm.email || loginForm.email"
      :title="langStore.t('auth.quickGoogleCheckout')"
      :subtitle="langStore.t('auth.quickGoogleCheckoutDesc')"
      @close="isGoogleModalOpen = false"
      @success="handleGoogleCheckoutSuccess"
    />
  </div>
</template>
