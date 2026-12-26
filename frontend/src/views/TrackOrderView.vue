<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLanguageStore } from '../stores/languageStore';
import api from '../services/api';
import { Search, Package, ArrowRight, AlertCircle, Truck, ShieldCheck } from 'lucide-vue-next';

const router = useRouter();
const langStore = useLanguageStore();

const orderNumber = ref('');
const loading = ref(false);
const errorMessage = ref('');

const handleTrack = async () => {
  errorMessage.value = '';
  const clean = orderNumber.value.trim().toUpperCase();
  if (!clean) {
    errorMessage.value = langStore.isKhmer
      ? 'សូមបញ្ចូលលេខ Order របស់អ្នក (ឧ. GZ-96508015)'
      : 'Please enter your Order Number (e.g. GZ-96508015).';
    return;
  }

  loading.value = true;
  try {
    const res = await api.get(`/orders/track/${encodeURIComponent(clean)}`);
    if (res.success && res.order) {
      router.push(`/order-success/${encodeURIComponent(res.order.orderNumber)}`);
    } else {
      errorMessage.value = langStore.isKhmer
        ? `រកមិនឃើញលេខ Order "${clean}" ទេ។`
        : `Order "${clean}" not found. Please double-check your Order Number.`;
    }
  } catch (err) {
    errorMessage.value = err.message || (langStore.isKhmer ? 'រកមិនឃើញ Order នេះទេ' : 'Order not found.');
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="max-w-xl mx-auto px-3.5 sm:px-6 py-10 sm:py-16">
    <div class="glass-panel p-6 sm:p-10 rounded-3xl border border-slate-800 shadow-2xl space-y-6">
      <div class="text-center space-y-2">
        <div class="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-glow">
          <Truck class="w-7 h-7" />
        </div>
        <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">
          {{ langStore.isKhmer ? 'តាមដានការបញ្ជាទិញ (Track Order)' : 'Track Your Order' }}
        </h1>
        <p class="text-xs sm:text-sm text-slate-400">
          {{ langStore.isKhmer
            ? 'បញ្ចូលលេខ Order របស់អ្នក ដើម្បីមើលស្ថានភាពដឹកជញ្ជូន Real-Time ដោយមិនបាច់ Login។'
            : 'Enter your Order Number (e.g. GZ-96508015) to view live fulfillment progress without signing in.' }}
        </p>
      </div>

      <div v-if="errorMessage" class="p-3.5 rounded-xl bg-red-950/80 border border-red-800 text-red-300 text-xs flex items-center gap-2">
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span>{{ errorMessage }}</span>
      </div>

      <form @submit.prevent="handleTrack" class="space-y-4">
        <div class="relative">
          <Package class="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            v-model="orderNumber"
            type="text"
            placeholder="e.g. GZ-96508015"
            required
            class="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white font-mono uppercase placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-glow flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
        >
          <Search class="w-4 h-4" />
          <span>{{ loading ? (langStore.isKhmer ? 'កំពុងស្វែងរក...' : 'Searching...') : (langStore.isKhmer ? 'តាមដាន Order ឥឡូវនេះ' : 'Track Order Live') }}</span>
          <ArrowRight class="w-4 h-4" />
        </button>
      </form>

      <div class="pt-4 border-t border-slate-800 flex items-center justify-center gap-2 text-[11px] text-slate-500">
        <ShieldCheck class="w-3.5 h-3.5 text-emerald-400" />
        <span>{{ langStore.isKhmer ? 'ធ្វើបច្ចុប្បន្នភាពស្ថានភាព Real-Time' : 'Real-Time Live Fulfillment Updates' }}</span>
      </div>
    </div>
  </div>
</template>
