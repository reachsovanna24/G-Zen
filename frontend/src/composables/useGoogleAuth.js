import { ref } from 'vue';
import { useAuthStore } from '../stores/authStore';

/**
 * Launches Google's official OAuth 2.0 Account Chooser popup directly when a Client ID is configured.
 * Falls back to opening GoogleAuthModal when no Client ID is set yet.
 */
export function useGoogleAuth({ mode = 'auth', onSuccess, openFallbackModal } = {}) {
  const authStore = useAuthStore();
  const googleLoading = ref(false);
  const googleError = ref('');

  const triggerGoogleSignIn = () => {
    googleError.value = '';
    const clientId = authStore.googleConfig.clientId;

    if (!authStore.googleConfig.googleOAuthEnabled || !clientId || !window.google?.accounts?.oauth2) {
      if (typeof openFallbackModal === 'function') {
        openFallbackModal();
      }
      return;
    }

    googleLoading.value = true;
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        callback: async (tokenResponse) => {
          if (!tokenResponse || !tokenResponse.access_token) {
            googleLoading.value = false;
            if (tokenResponse?.error && tokenResponse.error !== 'popup_closed_by_user') {
              googleError.value = tokenResponse.error_description || 'Google sign-in was not completed.';
            }
            return;
          }

          try {
            const res = mode === 'link'
              ? await authStore.linkGoogleAccount({ accessToken: tokenResponse.access_token })
              : await authStore.googleConnect({ accessToken: tokenResponse.access_token });
            if (res?.success && typeof onSuccess === 'function') {
              onSuccess(res);
            }
          } catch (err) {
            googleError.value = err.message || 'Failed to verify Google account.';
          } finally {
            googleLoading.value = false;
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      googleLoading.value = false;
      googleError.value = err.message || 'Unable to open Google Account Chooser.';
      if (typeof openFallbackModal === 'function') {
        openFallbackModal();
      }
    }
  };

  return {
    googleLoading,
    googleError,
    triggerGoogleSignIn,
  };
}
