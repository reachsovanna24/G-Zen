<script setup>
import { ref, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../stores/authStore';
import { useLanguageStore } from '../stores/languageStore';
import GoogleAuthModal from '../components/GoogleAuthModal.vue';
import { useGoogleAuth } from '../composables/useGoogleAuth';
import { Smartphone, Lock, User, ArrowRight, AlertCircle, Eye, EyeOff, ShieldCheck } from 'lucide-vue-next';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const langStore = useLanguageStore();

const email = ref('');
const password = ref('');
const showPassword = ref(false);
const errorMessage = ref('');
const isLoading = ref(false);
const isGoogleModalOpen = ref(false);

onMounted(() => {
  authStore.fetchGoogleConfig();
});

const handleLogin = async () => {
  errorMessage.value = '';
  if (!email.value || !password.value) {
    errorMessage.value = langStore.isKhmer ? 'សូមបញ្ចូលអ៊ីមែល និងពាក្យសម្ងាត់របស់អ្នក' : 'Please enter your email and password.';
    return;
  }

  isLoading.value = true;
  try {
    const res = await authStore.login(email.value, password.value);
    
    // Check redirect
    const redirectUrl = route.query.redirect;
    if (res.user.role === 'admin') {
      router.push(redirectUrl && !redirectUrl.includes('/login') ? redirectUrl : '/gzenadmin');
    } else {
      router.push(redirectUrl && !redirectUrl.includes('/admin') && !redirectUrl.includes('/gzenadmin') ? redirectUrl : '/my-orders');
    }
  } catch (err) {
    errorMessage.value = err.message || (langStore.isKhmer ? 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ' : 'Invalid email or password.');
  } finally {
    isLoading.value = false;
  }
};

const handleGoogleSuccess = (res) => {
  const redirectUrl = route.query.redirect;
  if (res.user?.role === 'admin') {
    router.push(redirectUrl && !redirectUrl.includes('/login') ? redirectUrl : '/gzenadmin');
  } else {
    router.push(redirectUrl && !redirectUrl.includes('/admin') && !redirectUrl.includes('/gzenadmin') ? redirectUrl : '/my-orders');
  }
};

const { googleLoading, googleError, triggerGoogleSignIn } = useGoogleAuth({
  mode: 'auth',
  onSuccess: handleGoogleSuccess,
  openFallbackModal: () => { isGoogleModalOpen.value = true; },
});
</script>

<template>
  <div class="max-w-md mx-auto px-3.5 sm:px-4 py-8 sm:py-16">
    <div class="glass-panel p-5 sm:p-10 rounded-2xl sm:rounded-3xl border border-slate-800 shadow-2xl space-y-6">
      <div class="text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto shadow-glow bg-gradient-to-br from-emerald-400 to-teal-700 text-white">
          <Smartphone class="w-6 h-6" />
        </div>
        <h1 class="text-2xl font-black text-white tracking-tight">
          {{ langStore.t('auth.signInTitle') }}
        </h1>
        <p class="text-xs text-slate-400">
          {{ langStore.t('auth.signInSubtitle') }}
        </p>
      </div>

      <!-- Google Quick Login Option -->
      <button 
        type="button"
        :disabled="googleLoading"
        @click="triggerGoogleSignIn"
        class="w-full py-3 px-4 rounded-xl font-bold text-xs bg-slate-900 hover:bg-slate-800 text-white border border-slate-700/80 hover:border-slate-600 transition-all shadow-md flex items-center justify-center gap-3 cursor-pointer group hover:scale-[1.01] disabled:opacity-50"
      >
        <div class="w-5 h-5 bg-white rounded-full p-0.5 flex items-center justify-center shrink-0 shadow-sm group-hover:scale-110 transition-transform">
          <svg viewBox="0 0 24 24" class="w-3.5 h-3.5">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
          </svg>
        </div>
        <span>{{ langStore.t('auth.continueWithGoogle') }}</span>
      </button>

      <!-- Divider -->
      <div class="flex items-center gap-3">
        <div class="flex-1 h-px bg-slate-800"></div>
        <span class="text-[11px] text-slate-500 uppercase tracking-wider font-semibold">
          {{ langStore.t('auth.orContinueWithEmail') }}
        </span>
        <div class="flex-1 h-px bg-slate-800"></div>
      </div>

      <div v-if="errorMessage || googleError" class="p-3.5 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2">
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span>{{ errorMessage || googleError }}</span>
      </div>

      <form @submit.prevent="handleLogin" class="space-y-4 text-xs">
        <div>
          <label class="block font-semibold text-slate-300 mb-1">{{ langStore.t('auth.emailLabel') }}</label>
          <div class="relative">
            <User class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input 
              v-model="email"
              type="email" 
              placeholder="name@domain.com" 
              required
              class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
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
            <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input 
              v-model="password"
              :type="showPassword ? 'text' : 'password'" 
              placeholder="••••••••" 
              required
              class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-10 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button 
              type="button"
              @click="showPassword = !showPassword"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors cursor-pointer"
              tabindex="-1"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
            >
              <EyeOff v-if="showPassword" class="w-4 h-4" />
              <Eye v-else class="w-4 h-4" />
            </button>
          </div>
        </div>

        <button 
          type="submit" 
          :disabled="isLoading"
          class="w-full py-3.5 rounded-xl font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer bg-emerald-500 hover:bg-emerald-400 text-slate-950"
        >
          <span v-if="!isLoading">{{ langStore.t('auth.signInButton') }}</span>
          <span v-else>{{ langStore.t('common.loading') }}</span>
          <ArrowRight class="w-4 h-4" />
        </button>
      </form>

      <!-- Customer Registration Link -->
      <div class="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
        <span>{{ langStore.t('auth.newCustomer') }}</span>
        <router-link to="/register" class="text-emerald-400 hover:underline font-bold">
          {{ langStore.t('auth.createAccount') }}
        </router-link>
      </div>
    </div>

    <!-- Google Auth Modal -->
    <GoogleAuthModal 
      :is-open="isGoogleModalOpen"
      :default-email="email"
      @close="isGoogleModalOpen = false"
      @success="handleGoogleSuccess"
    />
  </div>
</template>
