<script setup>
import { ref, watch, onMounted, computed, nextTick } from 'vue';
import { useAuthStore } from '../stores/authStore';
import { useLanguageStore } from '../stores/languageStore';
import { 
  X, 
  Mail, 
  User, 
  UserPlus, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  ExternalLink
} from 'lucide-vue-next';

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false,
  },
  defaultEmail: {
    type: String,
    default: '',
  },
  title: {
    type: String,
    default: '',
  },
  subtitle: {
    type: String,
    default: '',
  },
  mode: {
    type: String,
    default: 'auth', // 'auth' | 'link'
  },
});

const emit = defineEmits(['close', 'success']);

const authStore = useAuthStore();
const langStore = useLanguageStore();

// View state: 'list' (visitor's own browser sessions) | 'custom' (enter visitor Google email)
const viewMode = ref('custom');
const savedAccounts = ref([]);

const customEmail = ref('');
const customName = ref('');
const isLoading = ref(false);
const connectingEmail = ref('');
const errorMessage = ref('');
const successMessage = ref('');
const googleButtonRef = ref(null);
const gsiReady = ref(false);

const googleOAuthEnabled = computed(() => authStore.googleConfig.googleOAuthEnabled);
const googleClientId = computed(() => authStore.googleConfig.clientId);

// Suggest adding @gmail.com if visitor typed just their handle
const gmailSuggestion = computed(() => {
  const val = customEmail.value.trim();
  if (!val || val.includes('@') || val.includes(' ')) return '';
  return `${val}@gmail.com`;
});

const applyGmailSuggestion = () => {
  if (gmailSuggestion.value) {
    customEmail.value = gmailSuggestion.value;
  }
};

const syncBrowserAccounts = () => {
  savedAccounts.value = authStore.getSavedGoogleAccounts();
  if (savedAccounts.value.length > 0 && props.mode !== 'link') {
    viewMode.value = 'list';
  } else {
    viewMode.value = 'custom';
  }
};

const ensureGoogleGsiLoaded = async (timeoutMs = 5000) => {
  if (window.google?.accounts?.id && window.google?.accounts?.oauth2) {
    return true;
  }

  if (!document.querySelector('script[src*="accounts.google.com/gsi/client"]')) {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (window.google?.accounts?.id && window.google?.accounts?.oauth2) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return Boolean(window.google?.accounts?.id || window.google?.accounts?.oauth2);
};

const handleGoogleCredentialResponse = async (response) => {
  if (!response?.credential) {
    errorMessage.value = 'Google sign-in did not return a valid credential.';
    return;
  }

  errorMessage.value = '';
  successMessage.value = '';
  isLoading.value = true;
  connectingEmail.value = 'google-oauth';

  try {
    const action = props.mode === 'link'
      ? authStore.linkGoogleAccount({ credential: response.credential })
      : authStore.googleConnect({ credential: response.credential });
    const res = await action;
    if (res.success) {
      successMessage.value = langStore.isKhmer
        ? `បានភ្ជាប់គណនី Google ដោយជោគជ័យ៖ ${res.user.name}`
        : `Connected with Google as ${res.user.name}!`;
      setTimeout(() => {
        emit('success', res);
        emit('close');
      }, 650);
    }
  } catch (err) {
    errorMessage.value = err.message || 'Failed to verify Google account.';
  } finally {
    isLoading.value = false;
    connectingEmail.value = '';
  }
};

const renderGoogleSignInButton = async () => {
  if (!googleOAuthEnabled.value || !googleClientId.value) return;

  const loaded = await ensureGoogleGsiLoaded();
  gsiReady.value = loaded;
  if (!loaded || !window.google?.accounts?.id) return;

  await nextTick();
  if (!googleButtonRef.value) return;

  try {
    googleButtonRef.value.innerHTML = '';
    window.google.accounts.id.initialize({
      client_id: googleClientId.value,
      callback: handleGoogleCredentialResponse,
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    window.google.accounts.id.renderButton(googleButtonRef.value, {
      theme: 'outline',
      size: 'large',
      type: 'standard',
      shape: 'pill',
      text: props.mode === 'link' ? 'continue_with' : 'signin_with',
      logo_alignment: 'left',
      width: Math.min(340, googleButtonRef.value.clientWidth || 320),
    });
  } catch (err) {
    console.warn('Google renderButton error:', err);
  }
};

// Trigger official Google OAuth 2.0 browser popup synchronously on user click
const launchRealGooglePopup = () => {
  errorMessage.value = '';
  if (!googleClientId.value) {
    viewMode.value = 'custom';
    return;
  }
  if (!window.google?.accounts?.oauth2) {
    errorMessage.value = langStore.isKhmer
      ? 'Google Identity Services មិនទាន់រួចរាល់ទេ សូមសាកល្បងម្តងទៀត'
      : 'Google Sign-In library is still loading. Please try again in a moment.';
    return;
  }

  isLoading.value = true;
  connectingEmail.value = 'google-oauth';
  try {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId.value,
      scope: 'openid email profile',
      callback: async (tokenResponse) => {
        if (!tokenResponse || !tokenResponse.access_token) {
          isLoading.value = false;
          connectingEmail.value = '';
          if (tokenResponse?.error && tokenResponse.error !== 'popup_closed_by_user') {
            errorMessage.value = tokenResponse.error_description || 'Google sign-in was not completed.';
          }
          return;
        }
        try {
          const action = props.mode === 'link'
            ? authStore.linkGoogleAccount({ accessToken: tokenResponse.access_token })
            : authStore.googleConnect({ accessToken: tokenResponse.access_token });
          const res = await action;
          if (res.success) {
            successMessage.value = langStore.isKhmer
              ? `បានភ្ជាប់គណនី Google ដោយជោគជ័យ៖ ${res.user.name}`
              : `Connected with Google as ${res.user.name}!`;
            setTimeout(() => {
              emit('success', res);
              emit('close');
            }, 650);
          }
        } catch (err) {
          errorMessage.value = err.message || 'Failed to verify Google account.';
        } finally {
          isLoading.value = false;
          connectingEmail.value = '';
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  } catch (err) {
    isLoading.value = false;
    connectingEmail.value = '';
    errorMessage.value = err.message || 'Unable to launch Google popup.';
  }
};

watch(() => props.isOpen, async (open) => {
  if (open) {
    errorMessage.value = '';
    successMessage.value = '';
    connectingEmail.value = '';
    await authStore.fetchGoogleConfig();
    syncBrowserAccounts();
    if (props.defaultEmail) {
      customEmail.value = props.defaultEmail;
    } else if (props.mode === 'link') {
      customEmail.value = '';
    }
    if (googleOAuthEnabled.value) {
      await renderGoogleSignInButton();
    }
  }
});

onMounted(() => {
  authStore.fetchGoogleConfig();
});

const connectWithSavedSession = async (acc) => {
  errorMessage.value = '';
  successMessage.value = '';
  connectingEmail.value = acc.email;
  isLoading.value = true;

  try {
    const res = await authStore.googleConnect({
      email: acc.email,
      name: acc.name,
      avatar: acc.avatar,
    });
    if (res.success) {
      successMessage.value = langStore.isKhmer
        ? `សូមស្វាគមន៍មកវិញ៖ ${res.user.name}`
        : `Welcome back, ${res.user.name}!`;
      setTimeout(() => {
        emit('success', res);
        emit('close');
      }, 650);
    }
  } catch (err) {
    errorMessage.value = err.message || (langStore.isKhmer ? 'ការភ្ជាប់មិនបានជោគជ័យទេ' : 'Failed to connect Google account.');
  } finally {
    isLoading.value = false;
    connectingEmail.value = '';
  }
};

const forgetSavedAccount = (email) => {
  authStore.removeSavedGoogleAccount(email);
  syncBrowserAccounts();
};

const handleCustomConnect = async () => {
  errorMessage.value = '';
  successMessage.value = '';

  const cleanEmail = customEmail.value.trim().toLowerCase();
  if (!cleanEmail) {
    errorMessage.value = langStore.isKhmer ? 'សូមបញ្ចូលអ៊ីមែល Google របស់អ្នក' : 'Please enter your Google email.';
    return;
  }

  if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
    errorMessage.value = langStore.isKhmer ? 'សូមបញ្ចូលទម្រង់អ៊ីមែលឲ្យបានត្រឹមត្រូវ' : 'Please enter a valid Google email address.';
    return;
  }

  isLoading.value = true;
  connectingEmail.value = cleanEmail;

  try {
    const res = props.mode === 'link'
      ? await authStore.linkGoogleAccount({ googleEmail: cleanEmail })
      : await authStore.googleConnect({
          email: cleanEmail,
          name: customName.value.trim(),
        });

    if (res.success) {
      successMessage.value = props.mode === 'link'
        ? (langStore.isKhmer ? `បានភ្ជាប់គណនី Google (${cleanEmail}) ទៅក្នុងប្រវត្តិរូបរបស់អ្នក` : `Google account (${cleanEmail}) connected to your profile!`)
        : res.isNew
          ? (langStore.isKhmer ? `បានបង្កើត និងភ្ជាប់គណនីដោយជោគជ័យ៖ ${res.user.name}` : `Account created and connected as ${res.user.name}!`)
          : (langStore.isKhmer ? `សូមស្វាគមន៍មកវិញ៖ ${res.user.name}` : `Welcome back, ${res.user.name}!`);

      setTimeout(() => {
        emit('success', res);
        emit('close');
      }, 650);
    }
  } catch (err) {
    errorMessage.value = err.message || (langStore.isKhmer ? 'ការភ្ជាប់មិនបានជោគជ័យទេ' : 'Failed to connect Google account.');
  } finally {
    isLoading.value = false;
    connectingEmail.value = '';
  }
};

const handleClose = () => {
  if (!isLoading.value) {
    emit('close');
  }
};
</script>

<template>
  <div 
    v-if="isOpen" 
    class="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200"
    @click.self="handleClose"
  >
    <div 
      class="relative w-full max-w-md glass-panel bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 text-white"
      @click.stop
    >
      <!-- Close Button -->
      <button 
        type="button"
        @click="handleClose"
        class="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
        aria-label="Close modal"
      >
        <X class="w-5 h-5" />
      </button>

      <!-- Google Official Header -->
      <div class="text-center space-y-2 pt-1">
        <div class="w-14 h-14 rounded-2xl bg-white shadow-glow flex items-center justify-center mx-auto p-3">
          <svg viewBox="0 0 24 24" class="w-8 h-8">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
          </svg>
        </div>
        
        <div>
          <h2 class="text-xl sm:text-2xl font-black tracking-tight text-white">
            {{ title || langStore.t('auth.googleModalTitle') }}
          </h2>
          <p class="text-xs text-slate-400 mt-1">
            {{ subtitle || langStore.t('auth.googleToContinue') }}
          </p>
        </div>
      </div>

      <!-- Error Alert -->
      <div 
        v-if="errorMessage" 
        class="p-3.5 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2 animate-in fade-in"
      >
        <AlertCircle class="w-4 h-4 shrink-0 text-red-400" />
        <span>{{ errorMessage }}</span>
      </div>

      <!-- Success Alert -->
      <div 
        v-if="successMessage" 
        class="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs flex items-center gap-2 animate-in fade-in"
      >
        <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-400" />
        <span class="font-semibold">{{ successMessage }}</span>
      </div>

      <!-- REAL GOOGLE OAUTH POPUP LAUNCHER (When Client ID is configured) -->
      <div v-if="googleOAuthEnabled" class="space-y-4">
        <!-- Official Google Identity Services Button -->
        <div class="flex flex-col items-center gap-3">
          <div ref="googleButtonRef" class="flex justify-center min-h-[44px] w-full"></div>
          <div class="flex items-center gap-2 w-full">
            <div class="flex-1 h-px bg-slate-800"></div>
            <span class="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
              {{ langStore.isKhmer ? 'ឬ' : 'OR' }}
            </span>
            <div class="flex-1 h-px bg-slate-800"></div>
          </div>
        </div>

        <button 
          type="button"
          :disabled="isLoading"
          @click="launchRealGooglePopup"
          class="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs shadow-glow flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-50"
        >
          <svg viewBox="0 0 24 24" class="w-5 h-5 shrink-0">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
          </svg>
          <span v-if="connectingEmail === 'google-oauth'">{{ langStore.t('auth.googleConnecting') }}</span>
          <span v-else>{{ langStore.isKhmer ? 'ជ្រើសរើសគណនី Google របស់អ្នក' : 'Choose Your Google Account' }}</span>
          <ExternalLink class="w-4 h-4 text-slate-500" />
        </button>
        <p class="text-[11px] text-center text-slate-400">
          {{ langStore.isKhmer ? 'ផ្ទាំង Google ផ្លូវការនឹងបើកឡើងដើម្បីភ្ជាប់គណនីផ្ទាល់ខ្លួនរបស់អ្នក' : 'Google will display your signed-in browser accounts to connect automatically.' }}
        </p>
      </div>

      <!-- VIEW 1: THIS VISITOR'S OWN PREVIOUSLY SAVED SESSIONS ON THIS BROWSER -->
      <div v-else-if="viewMode === 'list' && savedAccounts.length > 0" class="space-y-3">
        <div class="space-y-2">
          <div
            v-for="acc in savedAccounts"
            :key="acc.email"
            class="relative group"
          >
            <button
              type="button"
              :disabled="isLoading"
              @click="connectWithSavedSession(acc)"
              class="w-full p-3 sm:p-3.5 pr-10 rounded-2xl bg-slate-950/80 hover:bg-slate-800/90 border border-slate-800 hover:border-emerald-500/60 transition-all flex items-center justify-between text-left cursor-pointer disabled:opacity-50"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="relative shrink-0">
                  <img 
                    v-if="acc.avatar"
                    :src="acc.avatar" 
                    :alt="acc.name"
                    class="w-10 h-10 rounded-full object-cover border border-slate-700 group-hover:border-emerald-400 transition-colors"
                    @error="(e) => e.target.style.display = 'none'"
                  />
                  <div 
                    v-else 
                    class="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-bold text-xs flex items-center justify-center border border-slate-700"
                  >
                    {{ (acc.name || acc.email).charAt(0).toUpperCase() }}
                  </div>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="font-bold text-white text-xs sm:text-sm truncate group-hover:text-emerald-400 transition-colors">
                    {{ acc.name }}
                  </div>
                  <div class="text-[11px] text-slate-400 truncate">
                    {{ acc.email }}
                  </div>
                </div>
              </div>

              <div class="shrink-0 pl-2">
                <span 
                  v-if="connectingEmail === acc.email"
                  class="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-[11px] font-bold animate-pulse"
                >
                  {{ langStore.t('auth.googleConnecting') }}
                </span>
                <span 
                  v-else
                  class="px-2.5 py-1 rounded-full bg-slate-800 group-hover:bg-emerald-500 text-slate-300 group-hover:text-slate-950 text-[11px] font-bold transition-all flex items-center gap-1"
                >
                  {{ langStore.t('auth.googleInstantConnect') }}
                  <ArrowRight class="w-3.5 h-3.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              @click.stop="forgetSavedAccount(acc.email)"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-colors cursor-pointer"
              title="Remove saved account from this browser"
              aria-label="Remove saved account"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <button
          type="button"
          :disabled="isLoading"
          @click="viewMode = 'custom'"
          class="w-full p-3 sm:p-3.5 rounded-2xl bg-slate-950/40 hover:bg-slate-800/60 border border-dashed border-slate-700 hover:border-slate-500 transition-all flex items-center gap-3 text-left group cursor-pointer text-xs text-slate-300 hover:text-white"
        >
          <div class="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 group-hover:text-emerald-400 shrink-0">
            <UserPlus class="w-5 h-5" />
          </div>
          <div>
            <div class="font-bold">{{ langStore.t('auth.googleUseAnother') }}</div>
            <div class="text-[11px] text-slate-500">{{ langStore.t('auth.googleNoPasswordNeeded') }}</div>
          </div>
        </button>
      </div>

      <!-- VIEW 2: ENTER VISITOR'S OWN GOOGLE ACCOUNT (ZERO OWNER ACCOUNTS SHOWN) -->
      <div v-else class="space-y-4 text-xs animate-in fade-in duration-200">
        <div v-if="savedAccounts.length > 0 && mode !== 'link'" class="flex items-center justify-between pb-1">
          <button 
            type="button"
            @click="viewMode = 'list'"
            class="text-xs text-emerald-400 hover:underline flex items-center gap-1.5 font-bold cursor-pointer"
          >
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>{{ langStore.t('auth.googleChooseAccount') }}</span>
          </button>
        </div>

        <form @submit.prevent="handleCustomConnect" class="space-y-3.5">
          <div>
            <label class="block font-semibold text-slate-300 mb-1">
              {{ langStore.t('auth.googleEnterEmailOnly') }} *
            </label>
            <div class="relative">
              <Mail class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input 
                v-model="customEmail"
                type="email"
                required
                autofocus
                :placeholder="langStore.t('auth.googleEmailPlaceholder')"
                class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
            <!-- Quick @gmail.com append suggestion chip -->
            <div v-if="gmailSuggestion" class="mt-1.5">
              <button
                type="button"
                @click="applyGmailSuggestion"
                class="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                + {{ gmailSuggestion }}
              </button>
            </div>
          </div>

          <div v-if="mode !== 'link'">
            <label class="block font-semibold text-slate-300 mb-1">
              {{ langStore.t('auth.googleNameOptional') }}
            </label>
            <div class="relative">
              <User class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input 
                v-model="customName"
                type="text"
                :placeholder="langStore.t('auth.googleNamePlaceholder')"
                class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>

          <div class="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-400">
            <ShieldCheck class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p class="leading-relaxed">
              {{ langStore.t('auth.googleAutoNotice') }}
            </p>
          </div>

          <button 
            type="submit"
            :disabled="isLoading"
            class="w-full py-3.5 rounded-xl font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all cursor-pointer bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50"
          >
            <div class="w-4 h-4 bg-white rounded-full p-0.5 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" class="w-3 h-3">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
            </div>
            <span v-if="!isLoading">{{ langStore.t('auth.googleConfirmButton') }}</span>
            <span v-else>{{ langStore.t('auth.googleConnecting') }}</span>
            <ArrowRight v-if="!isLoading" class="w-4 h-4" />
          </button>
        </form>
      </div>

      <!-- Google Privacy & Consent Note -->
      <div class="pt-3 border-t border-slate-800 text-[11px] text-slate-500 text-center leading-relaxed space-y-2">
        <p>{{ langStore.t('auth.googleConsentText') }}</p>
        <div
          v-if="!googleOAuthEnabled"
          class="p-2.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-amber-300/90 text-[10px] text-left leading-relaxed"
        >
          <span class="font-bold">Google Account Chooser Popup Inactive:</span>
          Add <code class="px-1 py-0.5 rounded bg-slate-950 text-amber-200">GOOGLE_CLIENT_ID</code> in <code class="px-1 py-0.5 rounded bg-slate-950 text-amber-200">backend/.env</code> or Admin Settings to open the official <span class="font-mono">accounts.google.com</span> chooser popup.
        </div>
      </div>
    </div>
  </div>
</template>
