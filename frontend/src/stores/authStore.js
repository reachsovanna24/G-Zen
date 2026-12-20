import { defineStore } from 'pinia';
import api from '../services/api';

const BROWSER_GOOGLE_ACCOUNTS_KEY = 'gzen_browser_google_accounts';

export const useAuthStore = defineStore('auth', {
  state: () => {
    let savedUser = null;
    try {
      savedUser = JSON.parse(localStorage.getItem('gzen_user') || 'null');
      // Clean up legacy key if present from older builds
      localStorage.removeItem('gzen_last_google_account');
    } catch (e) {
      savedUser = null;
    }
    return {
      user: savedUser,
      token: localStorage.getItem('gzen_token') || null,
      loading: false,
      error: null,
      googleConfig: {
        loaded: false,
        googleOAuthEnabled: Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID),
        clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
      },
    };
  },

  getters: {
    isAuthenticated: (state) => !!state.token && !!state.user,
    isAdmin: (state) => state.user?.role === 'admin',
    userName: (state) => state.user?.name || 'Customer',
    userRole: (state) => state.user?.role || 'guest',
  },

  actions: {
    getSavedGoogleAccounts() {
      try {
        const list = JSON.parse(localStorage.getItem(BROWSER_GOOGLE_ACCOUNTS_KEY) || '[]');
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },

    saveBrowserGoogleAccount(profile) {
      if (!profile || !profile.email) return;
      try {
        const cleanEmail = profile.email.trim().toLowerCase();
        const existing = this.getSavedGoogleAccounts().filter(a => a.email !== cleanEmail);
        existing.unshift({
          email: cleanEmail,
          name: profile.name || cleanEmail.split('@')[0],
          avatar: profile.avatar || null,
          lastUsedAt: new Date().toISOString(),
        });
        localStorage.setItem(BROWSER_GOOGLE_ACCOUNTS_KEY, JSON.stringify(existing.slice(0, 3)));
      } catch {}
    },

    removeSavedGoogleAccount(email) {
      if (!email) return;
      try {
        const cleanEmail = email.trim().toLowerCase();
        const filtered = this.getSavedGoogleAccounts().filter(a => a.email !== cleanEmail);
        localStorage.setItem(BROWSER_GOOGLE_ACCOUNTS_KEY, JSON.stringify(filtered));
      } catch {}
    },

    async fetchGoogleConfig(force = false) {
      if (this.googleConfig.loaded && !force) {
        return this.googleConfig;
      }
      const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
      try {
        const res = await api.get('/auth/google/config');
        if (res && res.success) {
          const clientId = envClientId || (res.clientId || '').trim();
          this.googleConfig = {
            loaded: true,
            googleOAuthEnabled: Boolean(clientId),
            clientId,
          };
          return this.googleConfig;
        }
      } catch {}
      this.googleConfig = {
        loaded: true,
        googleOAuthEnabled: Boolean(envClientId),
        clientId: envClientId,
      };
      return this.googleConfig;
    },

    async register(formData) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/register', formData);
        if (res.success) {
          this.token = res.token;
          this.user = res.user;
          localStorage.setItem('gzen_token', res.token);
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async login(email, password) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/login', { email, password });
        if (res.success) {
          this.token = res.token;
          this.user = res.user;
          localStorage.setItem('gzen_token', res.token);
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async googleConnect({ accessToken, credential, email, name, avatar, googleId }) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/google/connect', {
          accessToken,
          credential,
          email,
          name,
          avatar,
          googleId,
        });
        if (res.success) {
          this.token = res.token;
          this.user = res.user;
          localStorage.setItem('gzen_token', res.token);
          localStorage.setItem('gzen_user', JSON.stringify(res.user));

          // Save only this visitor's own newly connected session on this browser
          this.saveBrowserGoogleAccount({
            name: res.user.name,
            email: res.user.email,
            avatar: res.user.avatar,
          });

          return res;
        }
        throw new Error(res.message || 'Google account connection failed');
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async googleAuth({ email, password, name, phone, address }) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/google', { email, password, name, phone, address });
        if (res.success) {
          this.token = res.token;
          this.user = res.user;
          localStorage.setItem('gzen_token', res.token);
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
        throw new Error(res.message || 'Google authentication failed');
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async updateProfile(profileData) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.put('/auth/profile', profileData);
        if (res.success) {
          if (res.token) {
            this.token = res.token;
            localStorage.setItem('gzen_token', res.token);
          }
          this.user = res.user;
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
        throw new Error(res.message || 'Failed to update profile.');
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async updatePassword({ currentPassword, newPassword }) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.put('/auth/profile/password', { currentPassword, newPassword });
        if (res.success) {
          if (res.user) {
            this.user = res.user;
            localStorage.setItem('gzen_user', JSON.stringify(res.user));
          }
          return res;
        }
        throw new Error(res.message || 'Failed to update password.');
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async linkGoogleAccount({ accessToken, credential, googleEmail, avatar }) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/profile/link-google', {
          accessToken,
          credential,
          googleEmail,
          avatar,
        });
        if (res.success) {
          this.user = res.user;
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
        throw new Error(res.message || 'Failed to connect Google account.');
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async adminLogin(email, password) {
      this.loading = true;
      this.error = null;
      try {
        const res = await api.post('/auth/admin/login', { email, password });
        if (res.success) {
          if (res.user.role !== 'admin') {
            throw new Error('Access Denied: Administrative privileges required.');
          }
          this.token = res.token;
          this.user = res.user;
          localStorage.setItem('gzen_token', res.token);
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
          return res;
        }
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    logout() {
      this.user = null;
      this.token = null;
      localStorage.removeItem('gzen_token');
      localStorage.removeItem('gzen_user');
      localStorage.removeItem('gzen_role_view');
    },

    async checkAuth() {
      if (!this.token) return;
      try {
        const res = await api.get('/auth/me');
        if (res.success) {
          this.user = res.user;
          localStorage.setItem('gzen_user', JSON.stringify(res.user));
        }
      } catch (err) {
        this.logout();
      }
    }
  }
});
