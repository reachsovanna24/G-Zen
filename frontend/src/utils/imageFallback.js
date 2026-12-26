export const FALLBACK_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1710023038502-ba80a70a9f53?w=800&auto=format&fit=crop&q=80';

export const handleImageError = (event) => {
  const img = event?.target;
  if (!img) return;
  img.onerror = null;
  if (img.src !== FALLBACK_PRODUCT_IMAGE) {
    img.src = FALLBACK_PRODUCT_IMAGE;
  }
};
