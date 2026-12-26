<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';
import { useWishlistStore } from '../stores/wishlistStore';
import { useLanguageStore } from '../stores/languageStore';
import GoogleAuthModal from '../components/GoogleAuthModal.vue';
import { useGoogleAuth } from '../composables/useGoogleAuth';
import api from '../services/api';
import {
  User,
  Mail,
  Phone,
  MapPin,
  Send,
  ShieldCheck,
  QrCode,
  CreditCard,
  DollarSign,
  Camera,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Lock,
  Eye,
  EyeOff,
  Package,
  Heart,
  ShoppingBag,
  LogOut,
  ArrowRight,
  Bell,
  Sparkles
} from 'lucide-vue-next';

const router = useRouter();
const authStore = useAuthStore();
const cartStore = useCartStore();
const wishlistStore = useWishlistStore();
const langStore = useLanguageStore();

const activeTab = ref('personal'); // 'personal' | 'security'
const isGoogleModalOpen = ref(false);
const avatarInputRef = ref(null);

// Profile stats from user's orders
const orderCount = ref(0);
const totalSpent = ref(0);

// Profile Edit Form
const form = ref({
  name: '',
  phone: '',
  address: '',
  avatar: null,
  defaultDistrict: 'Toul Kork',
  preferredPayment: 'KHQR',
  telegramHandle: '',
  emailNotifications: true,
  telegramNotifications: true,
});

const syncFormFromUser = (u) => {
  if (!u) return;
  form.value = {
    name: u.name || '',
    phone: u.phone || '',
    address: u.address || '',
    avatar: u.avatar || null,
    defaultDistrict: u.defaultDistrict || 'Toul Kork',
    preferredPayment: u.preferredPayment || 'KHQR',
    telegramHandle: u.telegramHandle || '',
    emailNotifications: u.emailNotifications !== undefined ? Boolean(u.emailNotifications) : true,
    telegramNotifications: u.telegramNotifications !== undefined ? Boolean(u.telegramNotifications) : true,
  };
};

watch(() => authStore.user, (u) => syncFormFromUser(u), { immediate: true });

const isSavingProfile = ref(false);
const profileMessage = ref('');
const profileError = ref('');

// Password Update Form
const passwordForm = ref({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});
const showCurrentPw = ref(false);
const showNewPw = ref(false);
const isUpdatingPassword = ref(false);
const passwordMessage = ref('');
const passwordError = ref('');

const userInitials = computed(() => {
  const n = (authStore.user?.name || 'C').trim();
  const parts = n.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return n.slice(0, 2).toUpperCase();
});

const fetchOrderStats = async () => {
  try {
    const res = await api.get('/orders/my-orders');
    if (res && res.success && Array.isArray(res.orders)) {
      orderCount.value = res.orders.length;
      totalSpent.value = res.orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    }
  } catch {}
};

onMounted(async () => {
  await authStore.checkAuth();
  syncFormFromUser(authStore.user);
  fetchOrderStats();
});

const triggerAvatarUpload = () => {
  avatarInputRef.value?.click();
};

const handleAvatarFileChange = (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    profileError.value = langStore.isKhmer ? 'សូមជ្រើសរើសឯកសាររូបភាព (JPG, PNG, WebP)' : 'Please select an image file (JPG, PNG, WebP).';
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const size = 200;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      form.value.avatar = canvas.toDataURL('image/jpeg', 0.85);
      profileError.value = '';
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
};

const resetAvatar = () => {
  form.value.avatar = null;
};

const handleSaveProfile = async () => {
  profileMessage.value = '';
  profileError.value = '';

  if (!form.value.name.trim()) {
    profileError.value = langStore.isKhmer ? 'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក' : 'Full name is required.';
    return;
  }

  isSavingProfile.value = true;
  try {
    const res = await authStore.updateProfile({
      name: form.value.name.trim(),
      phone: form.value.phone.trim(),
      address: form.value.address.trim(),
      avatar: form.value.avatar,
      defaultDistrict: form.value.defaultDistrict,
      preferredPayment: form.value.preferredPayment,
      telegramHandle: form.value.telegramHandle.trim(),
      emailNotifications: form.value.emailNotifications,
      telegramNotifications: form.value.telegramNotifications,
    });
    if (res.success) {
      cartStore.setDistrict(form.value.defaultDistrict);
      cartStore.setPaymentMethod(form.value.preferredPayment);
      profileMessage.value = langStore.t('profile.savedSuccess');
    }
  } catch (err) {
    profileError.value = err.message || 'Failed to save profile.';
  } finally {
    isSavingProfile.value = false;
  }
};

const handleUpdatePassword = async () => {
  passwordMessage.value = '';
  passwordError.value = '';

  if (!passwordForm.value.newPassword || passwordForm.value.newPassword.length < 6) {
    passwordError.value = langStore.isKhmer ? 'ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៦ តួអក្សរ' : 'New password must be at least 6 characters.';
    return;
  }

  if (passwordForm.value.newPassword !== passwordForm.value.confirmPassword) {
    passwordError.value = langStore.isKhmer ? 'ការបញ្ជាក់ពាក្យសម្ងាត់ថ្មីមិនត្រូវគ្នាទេ' : 'New password confirmation does not match.';
    return;
  }

  isUpdatingPassword.value = true;
  try {
    const res = await authStore.updatePassword({
      currentPassword: passwordForm.value.currentPassword,
      newPassword: passwordForm.value.newPassword,
    });
    if (res.success) {
      passwordMessage.value = langStore.t('profile.passwordUpdated');
      passwordForm.value = { currentPassword: '', newPassword: '', confirmPassword: '' };
    }
  } catch (err) {
    passwordError.value = err.message || 'Failed to update password.';
  } finally {
    isUpdatingPassword.value = false;
  }
};

const handleGoogleLinked = () => {
  profileMessage.value = langStore.isKhmer
    ? 'បានភ្ជាប់គណនី Google ទៅក្នុងប្រវត្តិរូបដោយជោគជ័យ'
    : 'Google account linked to your profile!';
};

const { googleLoading, triggerGoogleSignIn } = useGoogleAuth({
  mode: 'link',
  onSuccess: handleGoogleLinked,
  openFallbackModal: () => { isGoogleModalOpen.value = true; },
});

const handleLogout = () => {
  authStore.logout();
  router.push('/');
};
</script>

<template>
  <div class="max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
    <!-- Top Header Card -->
    <div class="glass-panel rounded-3xl border border-slate-800 p-5 sm:p-8 shadow-2xl">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <!-- User Identity & Avatar -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
          <div class="relative self-start">
            <img
              v-if="form.avatar"
              :src="form.avatar"
              :alt="authStore.userName"
              class="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-emerald-500/60 shadow-glow"
            />
            <div
              v-else
              class="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-black text-2xl sm:text-3xl flex items-center justify-center shadow-glow border border-emerald-400/30"
            >
              {{ userInitials }}
            </div>

            <button
              type="button"
              @click="triggerAvatarUpload"
              class="absolute -bottom-2 -right-2 w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg cursor-pointer transition-transform hover:scale-105"
              :title="langStore.t('profile.uploadPhoto')"
            >
              <Camera class="w-4 h-4" />
            </button>
            <input
              ref="avatarInputRef"
              type="file"
              accept="image/*"
              class="hidden"
              @change="handleAvatarFileChange"
            />
          </div>

          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {{ authStore.userName }}
              </h1>
              <span
                v-if="authStore.user?.googleConnected"
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold"
              >
                <svg viewBox="0 0 24 24" class="w-3.5 h-3.5">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>{{ langStore.t('profile.googleConnectedBadge') }}</span>
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold"
              >
                <ShieldCheck class="w-3 h-3 text-emerald-400" />
                <span>{{ langStore.t('profile.emailAccountBadge') }}</span>
              </span>
            </div>

            <p class="text-xs sm:text-sm text-slate-400 flex items-center gap-1.5">
              <Mail class="w-3.5 h-3.5 text-slate-500" />
              <span>{{ authStore.user?.email }}</span>
            </p>
            <p class="text-xs text-slate-500">
              {{ langStore.t('profile.subtitle') }}
            </p>
          </div>
        </div>

        <!-- Quick Stat Pills -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 shrink-0">
          <router-link
            to="/my-orders"
            class="glass-card p-3 rounded-2xl border border-slate-800 text-center hover:border-emerald-500/40 transition-colors"
          >
            <div class="text-lg sm:text-xl font-black text-white">{{ orderCount }}</div>
            <div class="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5">
              {{ langStore.t('profile.statsOrders') }}
            </div>
          </router-link>

          <div class="glass-card p-3 rounded-2xl border border-slate-800 text-center">
            <div class="text-lg sm:text-xl font-black text-emerald-400">${{ totalSpent.toLocaleString() }}</div>
            <div class="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5">
              {{ langStore.t('profile.statsSpent') }}
            </div>
          </div>

          <router-link
            to="/favorites"
            class="glass-card p-3 rounded-2xl border border-slate-800 text-center hover:border-emerald-500/40 transition-colors"
          >
            <div class="text-lg sm:text-xl font-black text-white">{{ wishlistStore.count }}</div>
            <div class="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5">
              {{ langStore.t('profile.statsFavorites') }}
            </div>
          </router-link>

          <button
            type="button"
            @click="cartStore.openCart()"
            class="glass-card p-3 rounded-2xl border border-slate-800 text-center hover:border-emerald-500/40 transition-colors cursor-pointer"
          >
            <div class="text-lg sm:text-xl font-black text-white">{{ cartStore.cartCount }}</div>
            <div class="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5">
              {{ langStore.t('profile.statsCart') }}
            </div>
          </button>
        </div>
      </div>
    </div>

    <!-- Main Content Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
      <!-- Left Navigation / Quick Shortcuts -->
      <div class="lg:col-span-4 space-y-5">
        <!-- Section Switcher -->
        <div class="glass-panel p-3 rounded-2xl border border-slate-800 space-y-1.5">
          <button
            type="button"
            @click="activeTab = 'personal'"
            class="w-full px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer"
            :class="activeTab === 'personal' ? 'bg-emerald-500 text-slate-950 shadow-glow' : 'text-slate-300 hover:bg-slate-800/60'"
          >
            <span class="flex items-center gap-2.5">
              <User class="w-4 h-4" />
              <span>{{ langStore.t('profile.personalTab') }}</span>
            </span>
            <ArrowRight class="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            @click="activeTab = 'security'"
            class="w-full px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer"
            :class="activeTab === 'security' ? 'bg-emerald-500 text-slate-950 shadow-glow' : 'text-slate-300 hover:bg-slate-800/60'"
          >
            <span class="flex items-center gap-2.5">
              <ShieldCheck class="w-4 h-4" />
              <span>{{ langStore.t('profile.securityTab') }}</span>
            </span>
            <ArrowRight class="w-3.5 h-3.5" />
          </button>
        </div>

        <!-- Google Connection Card (Sidebar Status) -->
        <div class="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3.5">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow">
              <svg viewBox="0 0 24 24" class="w-5 h-5">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
            </div>
            <div>
              <div class="text-xs font-bold text-white">{{ langStore.t('profile.linkedGoogleAccount') }}</div>
              <div class="text-[11px] text-slate-400 truncate max-w-[200px]">
                {{ authStore.user?.googleEmail || (authStore.user?.googleConnected ? authStore.user?.email : 'Not connected') }}
              </div>
            </div>
          </div>

          <p v-if="!authStore.user?.googleConnected" class="text-[11px] text-slate-400 leading-relaxed">
            {{ langStore.t('profile.notLinkedGoogleDesc') }}
          </p>

          <button
            type="button"
            :disabled="googleLoading"
            @click="triggerGoogleSignIn"
            class="w-full py-2.5 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <span>
              {{ authStore.user?.googleConnected ? langStore.t('profile.switchGoogleCta') : langStore.t('profile.connectGoogleCta') }}
            </span>
          </button>
        </div>

        <!-- Quick Shortcuts -->
        <div class="glass-panel p-5 rounded-2xl border border-slate-800 space-y-2.5 text-xs">
          <div class="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            {{ langStore.t('profile.quickLinksTitle') }}
          </div>
          <router-link
            to="/my-orders"
            class="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 text-slate-200 transition-colors"
          >
            <span class="flex items-center gap-2.5 font-semibold">
              <Package class="w-4 h-4 text-emerald-400" />
              <span>{{ langStore.t('nav.myOrders') }}</span>
            </span>
            <ArrowRight class="w-3.5 h-3.5 text-slate-500" />
          </router-link>

          <router-link
            to="/favorites"
            class="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 text-slate-200 transition-colors"
          >
            <span class="flex items-center gap-2.5 font-semibold">
              <Heart class="w-4 h-4 text-rose-400" />
              <span>{{ langStore.t('favorites.title') }}</span>
            </span>
            <ArrowRight class="w-3.5 h-3.5 text-slate-500" />
          </router-link>

          <router-link
            to="/checkout"
            class="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 text-slate-200 transition-colors"
          >
            <span class="flex items-center gap-2.5 font-semibold">
              <ShoppingBag class="w-4 h-4 text-emerald-400" />
              <span>{{ langStore.t('cart.proceedToCheckout') }}</span>
            </span>
            <ArrowRight class="w-3.5 h-3.5 text-slate-500" />
          </router-link>

          <button
            type="button"
            @click="handleLogout"
            class="w-full flex items-center justify-center gap-2 p-2.5 rounded-xl bg-red-950/40 hover:bg-red-950/70 border border-red-900/50 text-red-400 font-bold transition-colors cursor-pointer mt-2"
          >
            <LogOut class="w-4 h-4" />
            <span>{{ langStore.t('nav.signOut') }}</span>
          </button>
        </div>
      </div>

      <!-- Right Editable Form Panels -->
      <div class="lg:col-span-8">
        <!-- TAB 1: PERSONAL & DELIVERY PREFERENCES -->
        <div v-if="activeTab === 'personal'" class="glass-panel p-5 sm:p-8 rounded-3xl border border-slate-800 space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h2 class="text-lg font-bold text-white">{{ langStore.t('profile.personalTab') }}</h2>
              <p class="text-xs text-slate-400 mt-0.5">{{ langStore.t('profile.photoHint') }}</p>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="triggerAvatarUpload"
                class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Camera class="w-3.5 h-3.5 text-emerald-400" />
                <span>{{ langStore.t('profile.uploadPhoto') }}</span>
              </button>
              <button
                v-if="form.avatar"
                type="button"
                @click="resetAvatar"
                class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw class="w-3.5 h-3.5" />
                <span>{{ langStore.t('profile.resetPhoto') }}</span>
              </button>
            </div>
          </div>

          <div v-if="profileMessage" class="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-700 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-400" />
            <span class="font-semibold">{{ profileMessage }}</span>
          </div>

          <div v-if="profileError" class="p-3.5 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle class="w-4 h-4 shrink-0 text-red-400" />
            <span>{{ profileError }}</span>
          </div>

          <form @submit.prevent="handleSaveProfile" class="space-y-5 text-xs">
            <!-- Name & Phone -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('auth.fullName') }} *</label>
                <div class="relative">
                  <User class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    v-model="form.name"
                    type="text"
                    required
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('checkout.phoneCambodia') }}</label>
                <div class="relative">
                  <Phone class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    v-model="form.phone"
                    type="text"
                    placeholder="e.g. 098 765 432"
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <!-- Telegram & Default Khan -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('profile.telegramLabel') }}</label>
                <div class="relative">
                  <Send class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    v-model="form.telegramHandle"
                    type="text"
                    :placeholder="langStore.t('profile.telegramPlaceholder')"
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('profile.defaultDistrictLabel') }}</label>
                <div class="relative">
                  <MapPin class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <select
                    v-model="form.defaultDistrict"
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                  >
                    <optgroup :label="langStore.t('checkout.phnomPenhGroup')">
                      <option v-for="district in cartStore.phnomPenhDistricts" :key="district" :value="district">
                        {{ district }}
                      </option>
                    </optgroup>
                    <optgroup :label="langStore.t('checkout.provincesGroup')">
                      <option v-for="province in cartStore.cambodiaProvinces" :key="province" :value="province">
                        {{ province }}
                      </option>
                    </optgroup>
                  </select>
                </div>
              </div>
            </div>

            <!-- Street / House Address -->
            <div>
              <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('checkout.streetHouse') }}</label>
              <input
                v-model="form.address"
                type="text"
                :placeholder="langStore.isKhmer ? 'ឧ. ផ្ទះលេខ ៤២ ផ្លូវ ៣១៥ ខណ្ឌទួលគោក' : 'e.g. House #42, St. 315, Toul Kork'"
                class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <!-- Preferred Payment Method -->
            <div class="space-y-2">
              <label class="block font-semibold text-slate-300">{{ langStore.t('profile.preferredPaymentLabel') }}</label>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  @click="form.preferredPayment = 'KHQR'"
                  class="p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3"
                  :class="form.preferredPayment === 'KHQR' ? 'bg-red-950/30 border-red-500 shadow-glow' : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'"
                >
                  <div class="p-2 rounded-xl bg-red-500/20 text-red-400">
                    <QrCode class="w-4 h-4" />
                  </div>
                  <div>
                    <div class="font-bold text-white">{{ langStore.t('checkout.khqrInstant') }}</div>
                    <div class="text-[10px] text-slate-400">Bakong / ABA</div>
                  </div>
                </button>

                <button
                  type="button"
                  @click="form.preferredPayment = 'ABA Bank'"
                  class="p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3"
                  :class="form.preferredPayment === 'ABA Bank' ? 'bg-blue-950/30 border-blue-500 shadow-glow' : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'"
                >
                  <div class="p-2 rounded-xl bg-blue-500/20 text-blue-400">
                    <CreditCard class="w-4 h-4" />
                  </div>
                  <div>
                    <div class="font-bold text-white">{{ langStore.t('checkout.abaTransfer') }}</div>
                    <div class="text-[10px] text-slate-400">ABA PayWay</div>
                  </div>
                </button>

                <button
                  type="button"
                  @click="form.preferredPayment = 'Cash on Delivery'"
                  class="p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3"
                  :class="form.preferredPayment === 'Cash on Delivery' ? 'bg-emerald-950/30 border-emerald-500 shadow-glow' : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'"
                >
                  <div class="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                    <DollarSign class="w-4 h-4" />
                  </div>
                  <div>
                    <div class="font-bold text-white">{{ langStore.t('checkout.cashOnDelivery') }}</div>
                    <div class="text-[10px] text-slate-400">Phnom Penh</div>
                  </div>
                </button>
              </div>
            </div>

            <!-- Notifications Toggles -->
            <div class="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div class="flex items-center gap-2 font-bold text-slate-200">
                <Bell class="w-4 h-4 text-emerald-400" />
                <span>{{ langStore.t('profile.notificationsTitle') }}</span>
              </div>

              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <span class="text-slate-300">{{ langStore.t('profile.emailNotifLabel') }}</span>
                <input
                  v-model="form.emailNotifications"
                  type="checkbox"
                  class="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                />
              </label>

              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <span class="text-slate-300">{{ langStore.t('profile.telegramNotifLabel') }}</span>
                <input
                  v-model="form.telegramNotifications"
                  type="checkbox"
                  class="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                />
              </label>
            </div>

            <button
              type="submit"
              :disabled="isSavingProfile"
              class="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Sparkles class="w-4 h-4" />
              <span>{{ isSavingProfile ? langStore.t('profile.savingChanges') : langStore.t('profile.saveChanges') }}</span>
            </button>
          </form>
        </div>

        <!-- TAB 2: GOOGLE CONNECTION & PASSWORD SECURITY -->
        <div v-else class="glass-panel p-5 sm:p-8 rounded-3xl border border-slate-800 space-y-6">
          <div class="pb-4 border-b border-slate-800">
            <h2 class="text-lg font-bold text-white">{{ langStore.t('profile.securityTab') }}</h2>
            <p class="text-xs text-slate-400 mt-0.5">{{ langStore.t('profile.securityPasswordDesc') }}</p>
          </div>

          <!-- Google Account Linking Box -->
          <div class="p-4 sm:p-5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3.5">
              <div class="w-11 h-11 rounded-2xl bg-white p-2 flex items-center justify-center shrink-0 shadow">
                <svg viewBox="0 0 24 24" class="w-6 h-6">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
              </div>
              <div>
                <div class="text-sm font-bold text-white">{{ langStore.t('profile.linkedGoogleAccount') }}</div>
                <div v-if="authStore.user?.googleConnected" class="text-xs text-emerald-400 font-medium">
                  ✓ {{ authStore.user?.googleEmail || authStore.user?.email }}
                </div>
                <div v-else class="text-xs text-slate-400">
                  {{ langStore.t('profile.notLinkedGoogleDesc') }}
                </div>
              </div>
            </div>

            <button
              type="button"
              :disabled="googleLoading"
              @click="triggerGoogleSignIn"
              class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-glow cursor-pointer transition-all shrink-0 disabled:opacity-50"
            >
              {{ authStore.user?.googleConnected ? langStore.t('profile.switchGoogleCta') : langStore.t('profile.connectGoogleCta') }}
            </button>
          </div>

          <!-- Password Change / Backup Password Form -->
          <div class="space-y-4">
            <h3 class="text-sm font-bold text-white flex items-center gap-2">
              <Lock class="w-4 h-4 text-emerald-400" />
              <span>
                {{ (authStore.user?.googleConnected && !authStore.user?.hasCustomPassword)
                  ? langStore.t('profile.setBackupPasswordTitle')
                  : langStore.t('profile.securityPasswordTitle') }}
              </span>
            </h3>

            <div v-if="passwordMessage" class="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-700 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-400" />
              <span class="font-semibold">{{ passwordMessage }}</span>
            </div>

            <div v-if="passwordError" class="p-3.5 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle class="w-4 h-4 shrink-0 text-red-400" />
              <span>{{ passwordError }}</span>
            </div>

            <form @submit.prevent="handleUpdatePassword" class="space-y-4 text-xs">
              <div v-if="!authStore.user?.googleConnected || authStore.user?.hasCustomPassword">
                <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('profile.currentPasswordLabel') }} *</label>
                <div class="relative">
                  <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    v-model="passwordForm.currentPassword"
                    :type="showCurrentPw ? 'text' : 'password'"
                    required
                    placeholder="••••••••"
                    class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-10 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    @click="showCurrentPw = !showCurrentPw"
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white cursor-pointer"
                    tabindex="-1"
                  >
                    <EyeOff v-if="showCurrentPw" class="w-4 h-4" />
                    <Eye v-else class="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('profile.newPasswordLabel') }} *</label>
                  <div class="relative">
                    <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input
                      v-model="passwordForm.newPassword"
                      :type="showNewPw ? 'text' : 'password'"
                      required
                      placeholder="••••••••"
                      class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-10 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      @click="showNewPw = !showNewPw"
                      class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white cursor-pointer"
                      tabindex="-1"
                    >
                      <EyeOff v-if="showNewPw" class="w-4 h-4" />
                      <Eye v-else class="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label class="block font-semibold text-slate-300 mb-1.5">{{ langStore.t('profile.confirmPasswordLabel') }} *</label>
                  <div class="relative">
                    <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input
                      v-model="passwordForm.confirmPassword"
                      :type="showNewPw ? 'text' : 'password'"
                      required
                      placeholder="••••••••"
                      class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                :disabled="isUpdatingPassword"
                class="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck class="w-4 h-4 text-emerald-400" />
                <span>{{ langStore.t('profile.updatePasswordBtn') }}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>

    <!-- Link Google Account Modal -->
    <GoogleAuthModal
      :is-open="isGoogleModalOpen"
      mode="link"
      :title="langStore.t('profile.connectGoogleCta')"
      :subtitle="langStore.t('profile.notLinkedGoogleDesc')"
      @close="isGoogleModalOpen = false"
      @success="handleGoogleLinked"
    />
  </div>
</template>

