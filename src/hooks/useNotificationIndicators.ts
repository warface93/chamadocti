import { useEffect } from 'react';
import { titleWithCount } from '@/lib/adminNotifications';

/** Retain the CTI icon; add a badge using the active theme's semantic colors. */
export function useNotificationIndicators(count: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const baseTitle = document.title;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const originalHref = icon?.href;
    const originalType = icon?.type;
    let cancelled = false;
    document.title = titleWithCount(baseTitle, count);
    if (icon && originalHref && count > 0) {
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 64;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(image, 0, 0, 64, 64);
          const tokens = getComputedStyle(document.documentElement);
          ctx.fillStyle = `hsl(${tokens.getPropertyValue('--critical')})`;
          ctx.beginPath(); ctx.arc(49, 15, 15, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `hsl(${tokens.getPropertyValue('--critical-foreground')})`;
          ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(count > 9 ? '9+' : String(count), 49, 15);
          icon.href = canvas.toDataURL(); icon.type = 'image/png';
        } catch { /* Indicator failures must not affect the app. */ }
      };
      image.src = originalHref;
    }
    const badgeNavigator = navigator as Navigator & {
      setAppBadge?: (count: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (count > 0) void badgeNavigator.setAppBadge?.(count).catch(() => {});
      else void badgeNavigator.clearAppBadge?.().catch(() => {});
    } catch { /* Browser may expose but not support app badges. */ }
    return () => {
      cancelled = true;
      document.title = baseTitle;
      if (icon && originalHref) { icon.href = originalHref; icon.type = originalType || ''; }
      try { void badgeNavigator.clearAppBadge?.().catch(() => {}); } catch { /* optional */ }
    };
  }, [count, enabled]);
}