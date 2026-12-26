<script setup>
import { ref, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useProductStore } from '../stores/productStore';
import { useCartStore } from '../stores/cartStore';
import { useLanguageStore } from '../stores/languageStore';
import { useAuthStore } from '../stores/authStore';
import api from '../services/api';
import { 
  ShoppingBag, 
  ShieldCheck, 
  Truck, 
  ArrowLeft, 
  Check, 
  Star, 
  Plus, 
  Minus,
  Sparkles,
  RefreshCw,
  Cpu,
  Smartphone
} from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const cartStore = useCartStore();
const productStore = useProductStore();
const langStore = useLanguageStore();
const authStore = useAuthStore();

const product = ref(null);
const loading = ref(true);
const quantity = ref(1);
const activeImage = ref('');

// Customer Reviews
const reviews = ref([]);
const averageRating = ref(0);
const totalReviews = ref(0);
const canReview = ref(false);
const reviewForm = ref({ rating: 5, comment: '' });
const isSubmittingReview = ref(false);
const reviewMessage = ref('');
const reviewError = ref('');

const handleImageError = (e) => {
  e.target.onerror = null;
  e.target.src = 'https://images.unsplash.com/photo-1710023038502-ba80a70a9f53?w=800&auto=format&fit=crop&q=80';
};

const galleryImages = computed(() => {
  if (!product.value) return [];
  const list = [];
  if (product.value.image) list.push(product.value.image);
  if (Array.isArray(product.value.images)) {
    product.value.images.forEach(img => {
      if (img && !list.includes(img)) list.push(img);
    });
  }
  return list;
});

onMounted(async () => {
  try {
    const id = route.params.id;
    const [res, revRes] = await Promise.all([
      api.get(`/products/${id}`),
      api.get(`/reviews/${id}`).catch(() => null),
    ]);
    if (res.success) {
      product.value = res.product;
      activeImage.value = res.product.image;
    }
    if (revRes?.success) {
      reviews.value = revRes.reviews || [];
      averageRating.value = revRes.averageRating || 0;
      totalReviews.value = revRes.totalReviews || 0;
      canReview.value = Boolean(revRes.canReview);
    }
  } catch (err) {
    console.error('Failed to load product detail', err);
  } finally {
    loading.value = false;
  }
});

const submitReview = async () => {
  if (!product.value) return;
  reviewMessage.value = '';
  reviewError.value = '';
  if (!reviewForm.value.comment.trim() || reviewForm.value.comment.trim().length < 3) {
    reviewError.value = langStore.isKhmer ? 'សូមសរសេរមតិយោបល់យ៉ាងតិច ៣ តួអក្សរ' : 'Please write at least 3 characters.';
    return;
  }
  isSubmittingReview.value = true;
  try {
    const res = await api.post(`/reviews/${product.value.id}`, reviewForm.value);
    if (res.success) {
      reviews.value = res.reviews || [];
      averageRating.value = res.averageRating || 0;
      totalReviews.value = res.totalReviews || 0;
      reviewForm.value = { rating: 5, comment: '' };
      reviewMessage.value = res.message || 'Review submitted!';
    }
  } catch (err) {
    reviewError.value = err.message || 'Failed to submit review.';
  } finally {
    isSubmittingReview.value = false;
  }
};

const addToCart = () => {
  if (product.value) {
    cartStore.addToCart(product.value, quantity.value);
  }
};

const categoryLabel = computed(() => {
  const cat = product.value?.category;
  if (cat === 'Smartphones') return langStore.t('common.smartphones');
  if (cat === 'Tablets') return langStore.t('common.tablets');
  if (cat === 'Laptops') return langStore.t('common.laptops');
  if (cat === 'Accessories') return langStore.t('common.accessories');
  return cat || '';
});
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
    <!-- Back Button -->
    <button 
      @click="router.back()"
      class="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white mb-6 transition-colors"
    >
      <ArrowLeft class="w-4 h-4" />
      <span>{{ langStore.t('productDetail.back') }}</span>
    </button>

    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 gap-10">
      <div class="h-96 rounded-3xl bg-slate-900 animate-pulse"></div>
      <div class="space-y-4">
        <div class="h-8 bg-slate-900 rounded-xl animate-pulse w-3/4"></div>
        <div class="h-6 bg-slate-900 rounded-xl animate-pulse w-1/3"></div>
        <div class="h-32 bg-slate-900 rounded-xl animate-pulse"></div>
      </div>
    </div>

    <div v-else-if="product" class="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10">
      <!-- Left: Image Gallery -->
      <div class="lg:col-span-6 space-y-4">
        <div class="rounded-2xl sm:rounded-3xl glass-panel p-4 sm:p-8 flex items-center justify-center bg-slate-900/40 border border-slate-800 min-h-[320px] sm:min-h-[420px] relative overflow-hidden group">
          <img 
            :src="activeImage || product.image" 
            :alt="product.name" 
            @error="handleImageError"
            class="max-h-64 sm:max-h-96 w-auto object-contain transition-all duration-300 transform group-hover:scale-105"
          />
        </div>

        <!-- Thumbnails if multiple -->
        <div v-if="galleryImages.length > 1" class="flex gap-3 overflow-x-auto pb-2">
          <button 
            v-for="(img, idx) in galleryImages" 
            :key="idx"
            @click="activeImage = img"
            class="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 transition-all p-1 bg-slate-900 shrink-0 cursor-pointer"
            :class="activeImage === img ? 'border-emerald-500 scale-105 ring-2 ring-emerald-500/20' : 'border-slate-800 opacity-60 hover:opacity-100 hover:border-slate-700'"
          >
            <img :src="img" @error="handleImageError" class="w-full h-full object-cover rounded-lg" />
          </button>
        </div>
      </div>

      <!-- Right: Product Specs & Purchase Box -->
      <div class="lg:col-span-6 space-y-5 sm:space-y-6">
        <div class="space-y-3">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full">
              {{ categoryLabel }}
            </span>
            <span class="text-xs font-semibold text-slate-400">• {{ product.brand }}</span>
          </div>

          <h1 class="text-2xl sm:text-3xl font-black text-white leading-tight">
            {{ product.name }}
          </h1>

          <div class="flex items-center gap-4">
            <div class="flex items-baseline gap-3">
              <span class="text-3xl font-black text-emerald-400">
                ${{ product.price.toLocaleString() }}
              </span>
              <span 
                v-if="product.originalPrice" 
                class="text-sm text-slate-500 line-through"
              >
                ${{ product.originalPrice.toLocaleString() }}
              </span>
            </div>

            <div class="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full" :class="totalReviews > 0 ? 'text-amber-400 bg-amber-400/10' : 'text-slate-400 bg-slate-800/60'">
              <Star class="w-3.5 h-3.5" :class="totalReviews > 0 ? 'fill-amber-400 text-amber-400' : 'text-slate-500'" />
              <span v-if="totalReviews > 0">{{ averageRating }} ({{ totalReviews }})</span>
              <span v-else>{{ langStore.isKhmer ? 'មិនទាន់មានពិន្ទុ' : 'No ratings yet' }}</span>
            </div>
          </div>

          <p class="text-sm text-slate-300 leading-relaxed pt-2">
            {{ product.description }}
          </p>
        </div>

        <!-- Specifications Breakdown -->
        <div v-if="product.specs" class="glass-panel p-4 sm:p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <Cpu class="w-4 h-4 text-emerald-400" />
            <span>{{ langStore.t('productDetail.specifications') }}</span>
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs">
            <div 
              v-for="(val, key) in product.specs" 
              :key="key"
              class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80"
            >
              <div class="text-slate-400 capitalize font-medium">{{ key }}</div>
              <div class="text-slate-100 font-semibold mt-0.5">{{ val }}</div>
            </div>
          </div>
        </div>

        <!-- Guarantees -->
        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center gap-2.5">
            <ShieldCheck class="w-5 h-5 text-emerald-400 shrink-0" />
            <span class="text-slate-300 text-[11px] sm:text-xs">{{ product.warranty || langStore.t('common.warrantyOneYear') }}</span>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center gap-2.5">
            <Truck class="w-5 h-5 text-emerald-400 shrink-0" />
            <span class="text-slate-300 text-[11px] sm:text-xs">{{ langStore.t('quickView.expressDelivery') }}</span>
          </div>
        </div>

        <!-- Quantity & Add to Cart -->
        <div class="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4">
          <div class="flex items-center justify-between sm:justify-center border border-slate-700 rounded-xl bg-slate-950 px-3 py-1.5 sm:px-2 sm:py-1">
            <button 
              @click="quantity = Math.max(1, quantity - 1)"
              class="p-2 text-slate-400 hover:text-white"
            >
              <Minus class="w-4 h-4" />
            </button>
            <span class="w-12 text-center text-base font-bold text-white">{{ quantity }}</span>
            <button 
              @click="quantity = Math.min(product.stock, quantity + 1)"
              class="p-2 text-slate-400 hover:text-white"
            >
              <Plus class="w-4 h-4" />
            </button>
          </div>

          <button 
            @click="addToCart"
            :disabled="product.stock <= 0"
            class="w-full sm:flex-1 py-3.5 sm:py-4 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-glow flex items-center justify-center gap-2 transition-all hover:scale-105 text-center"
          >
            <ShoppingBag class="w-5 h-5" />
            <span>{{ langStore.isKhmer ? 'ដាក់ ' + quantity + ' ក្នុងកន្ត្រក • $' + (product.price * quantity).toLocaleString() : 'Add ' + quantity + ' to Cart • $' + (product.price * quantity).toLocaleString() }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Customer Reviews & Ratings Section -->
    <div v-if="product" class="mt-10 sm:mt-14 glass-panel rounded-2xl sm:rounded-3xl border border-slate-800 p-5 sm:p-8 space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h2 class="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Star class="w-5 h-5 text-amber-400 fill-amber-400" />
            <span>{{ langStore.isKhmer ? 'ការវាយតម្លៃ និងមតិអតិថិជន' : 'Customer Reviews & Ratings' }}</span>
          </h2>
          <p class="text-xs text-slate-400 mt-1">
            {{ totalReviews > 0
              ? `${averageRating} / 5.0 ★ (${totalReviews} ${totalReviews === 1 ? 'review' : 'reviews'})`
              : (langStore.isKhmer ? 'មិនទាន់មានការវាយតម្លៃនៅឡើយទេ' : 'No reviews yet — be the first to review this device!') }}
          </p>
        </div>
      </div>

      <!-- Write a Review Form (Verified Buyers Only) -->
      <div v-if="authStore.isAuthenticated && canReview" class="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3 text-xs">
        <div class="font-bold text-white">{{ langStore.isKhmer ? 'សរសេរការវាយតម្លៃរបស់អ្នក' : 'Write a Review' }}</div>
        <div class="flex items-center gap-1.5">
          <button
            v-for="s in 5"
            :key="s"
            type="button"
            @click="reviewForm.rating = s"
            class="p-1 cursor-pointer transition-transform hover:scale-110"
          >
            <Star class="w-5 h-5" :class="s <= reviewForm.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-600'" />
          </button>
          <span class="ml-2 text-slate-400 font-semibold">{{ reviewForm.rating }} / 5</span>
        </div>
        <textarea
          v-model="reviewForm.comment"
          rows="2"
          :placeholder="langStore.isKhmer ? 'ចែករំលែកបទពិសោធន៍របស់អ្នកអំពីទូរស័ព្ទនេះ...' : 'Share your experience with this device...'"
          class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
        ></textarea>
        <div v-if="reviewError" class="text-red-400 font-semibold">{{ reviewError }}</div>
        <div v-if="reviewMessage" class="text-emerald-400 font-semibold">{{ reviewMessage }}</div>
        <button
          type="button"
          @click="submitReview"
          :disabled="isSubmittingReview"
          class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
        >
          {{ isSubmittingReview ? '...' : (langStore.isKhmer ? 'ផ្ញើការវាយតម្លៃ' : 'Submit Review') }}
        </button>
      </div>
      <div v-else-if="authStore.isAuthenticated && !canReview" class="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
        {{ langStore.isKhmer
          ? 'មានតែអតិថិជនដែលបានទិញទំនិញនេះប៉ុណ្ណោះ ទើបអាចវាយតម្លៃ (Rating) បាន។'
          : 'Only customers who have purchased this product can leave a rating and review.' }}
      </div>
      <div v-else class="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400 flex items-center justify-between gap-3">
        <span>{{ langStore.isKhmer ? 'សូមចូលគណនីដើម្បីសរសេរការវាយតម្លៃ' : 'Sign in to write a review for this product.' }}</span>
        <router-link :to="`/login?redirect=${encodeURIComponent(route.fullPath)}`" class="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold shrink-0">
          {{ langStore.isKhmer ? 'ចូលគណនី' : 'Sign In' }}
        </router-link>
      </div>

      <!-- Reviews List -->
      <div v-if="reviews.length" class="space-y-3">
        <div v-for="rev in reviews" :key="rev.id" class="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-2 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="font-bold text-white">{{ rev.userName }}</span>
              <span v-if="rev.verifiedBuyer" class="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800 text-[10px] font-bold">
                ✓ Verified Buyer
              </span>
            </div>
            <div class="flex items-center gap-0.5">
              <Star v-for="s in 5" :key="s" class="w-3.5 h-3.5" :class="s <= rev.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-700'" />
            </div>
          </div>
          <p class="text-slate-300 leading-relaxed">{{ rev.comment }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
