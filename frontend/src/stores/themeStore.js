import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

const THEME_STORAGE_KEY = 'gzen_theme_mode';
const LEGACY_THEME_STORAGE_KEY = 'gzen_theme';

export const useThemeStore = defineStore('theme', () => {
  const resolveInitialTheme = () => {
    if (typeof window === 'undefined') return 'dark';
    if (localStorage.getItem(LEGACY_THEME_STORAGE_KEY) !== null) {
      localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    }
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  };

  // Default to Dark Theme on initial visit and after clearing legacy light state
  const currentTheme = ref(resolveInitialTheme());

  const isDark = computed(() => currentTheme.value === 'dark');
  const isLight = computed(() => currentTheme.value === 'light');

  const applyThemeToDOM = (theme) => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('theme-light');
      root.classList.remove('theme-dark', 'dark');
      root.setAttribute('data-theme', 'light');
    } else {
      root.classList.remove('theme-light');
      root.classList.add('theme-dark', 'dark');
      root.setAttribute('data-theme', 'dark');
    }
  };

  // Initialize DOM immediately
  applyThemeToDOM(currentTheme.value);

  const setTheme = (theme) => {
    const normalized = theme === 'light' ? 'light' : 'dark';
    currentTheme.value = normalized;
    if (typeof window !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    }
    applyThemeToDOM(normalized);
  };

  const toggleTheme = () => {
    setTheme(currentTheme.value === 'dark' ? 'light' : 'dark');
  };

  return {
    currentTheme,
    isDark,
    isLight,
    setTheme,
    toggleTheme,
    applyThemeToDOM,
  };
});

