import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { AreaAccents } from '@theme';
import type { Catalog, DashboardWidget, DataValue } from '@protocol/types';
import { isPaletteName, isWidgetColor } from '@protocol/widget-kinds';

import { levelOf, widgetBlinks, widgetLevels } from '../../../../mobile/lib/widget-logic.ts';
import { adminFetch } from '../api';
import { desk } from '../desk';

/** The live value of a key from the panel's hub connection; subscribed while a component shows it. */
export function useLiveValue(key: string | undefined): DataValue | undefined {
  const subscribe = useCallback((changed: () => void) => (key ? desk.watch(key, changed) : () => {}), [key]);
  return useSyncExternalStore(subscribe, () => (key ? desk.get(key) : undefined));
}

/** GET /api/catalog, again when the server says CatalogChanged (the data on offer changed) and after a reconnect. */
export function useCatalog(): { catalog: Catalog | undefined; error: string | undefined } {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion(v => v + 1);
    const stopCatalog = desk.onCatalogChanged(bump);
    const stopDashboards = desk.onDashboardsChanged(bump); // also called after a reconnect
    return () => {
      stopCatalog();
      stopDashboards();
    };
  }, []);

  useEffect(() => {
    let current = true;
    adminFetch<Catalog>('/api/catalog')
      .then(answer => {
        if (!current) return;
        setCatalog(answer);
        setError(undefined);
      })
      .catch((failure: unknown) => {
        if (current) setError(failure instanceof Error ? failure.message : String(failure));
      });
    return () => {
      current = false;
    };
  }, [version]);

  return { catalog, error };
}

/** Graphics card names by index ("0" → "NVIDIA GeForce RTX 4060"), read once from gpu.N.name. */
export function useGpuNames(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    adminFetch<{ values: Record<string, DataValue> }>('/api/data?keys=gpu.*')
      .then(answer => {
        const found: Record<string, string> = {};
        for (const [key, value] of Object.entries(answer.values)) {
          const match = /^gpu\.(\d+)\.name$/.exec(key);
          if (match && typeof value.v === 'string') found[match[1]] = value.v;
        }
        setNames(found);
      })
      .catch(() => undefined); // labels without card names
  }, []);

  return names;
}

/** A color of a widget option or a threshold as CSS: a palette name follows the theme, #hex stays. */
export function cssColor(color: string | undefined, fallback: string): string {
  if (!isWidgetColor(color)) return fallback;
  return isPaletteName(color) ? `var(--${color})` : color;
}

/** The widget's accent, as on the phone: config.accent, else the color of the data's area, else the brand color. */
export function accentOf(widget: DashboardWidget): string {
  const area = AreaAccents.find(a => a.match(widget.bind.value ?? ''));
  const configured = widget.config?.accent;
  return cssColor(typeof configured === 'string' ? configured : undefined, area ? `var(--${area.color})` : 'var(--accent)');
}

/**
 * How a tile shows the status, as on the phone (lib/widget-logic.ts statusLook), in CSS colors. The editor works it
 * out from the widget's levels as they are being edited (the server's rule), so a change shows before it is saved;
 * the phone takes the status the server sends.
 */
export function statusOf(
  value: DataValue | undefined,
  widget: DashboardWidget,
): { level?: 'warning' | 'critical'; color?: string; blink: boolean; stale: boolean } {
  const stale = value?.stale === true;
  const level = levelOf(value, widgetLevels(widget));
  if (!level) return { blink: false, stale };
  const blink = !stale && level === 'critical' && widgetBlinks(widget);
  return { level, color: level === 'critical' ? 'var(--critical)' : 'var(--warning)', blink, stale };
}
