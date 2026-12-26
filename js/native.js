// Integración con la app nativa (Capacitor). En el navegador todo esto es opcional:
// si no hay Capacitor, las funciones no hacen nada (o usan la vibración web si existe).
const cap = () => window.Capacitor;
export const isNative = () => !!cap()?.isNativePlatform?.();
const haptics = () => cap()?.Plugins?.Haptics;

/** Vibración corta. kind: 'light' | 'medium' | 'heavy' | 'success' | 'warning'. */
export function haptic(kind = 'light') {
  try {
    const h = haptics();
    if (h) {
      if (kind === 'success' || kind === 'warning') return h.notification({ type: kind.toUpperCase() });
      return h.impact({ style: kind.toUpperCase() });
    }
    if (navigator.vibrate) navigator.vibrate(kind === 'success' ? [12, 60, 12] : kind === 'heavy' ? 25 : 10);
  } catch { /* sin vibración */ }
}

export function initNative() {
  if (!isNative()) return;
  document.documentElement.classList.add('native');
}
