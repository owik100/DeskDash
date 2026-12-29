import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

import { coveredHeight, coveredPart, type CoveredPart } from '@/lib/covered-bottom';
import type { Dashboard } from '@/lib/protocol/types';

const CoveredBottomContext = createContext<{ percent: number; setPercent: (percent: number) => void }>({
  percent: 0,
  setPercent: () => {},
});

/** Keeps how much of the screen the dashboard on screen says is covered at the bottom, also for what lies over it. */
export function CoveredBottomProvider({ children }: { children: ReactNode }) {
  const [percent, setPercent] = useState(0);
  const value = useMemo(() => ({ percent, setPercent }), [percent]);
  return <CoveredBottomContext.Provider value={value}>{children}</CoveredBottomContext.Provider>;
}

/** Names the covered part of the dashboard on screen (Dashboard.coveredBottom) while its screen is open; the others scroll. */
export function useDashboardCoveredBottom(percent: number | undefined): void {
  const { setPercent } = useContext(CoveredBottomContext);
  useFocusEffect(
    useCallback(() => {
      setPercent(percent ?? 0);
      return () => setPercent(0);
    }, [percent, setPercent]),
  );
}

/** The covered part over the grid of this dashboard, which has `margin` px around it inside the safe area. */
export function useCoveredPart(dashboard: Dashboard, margin: number): CoveredPart | undefined {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  return useMemo(() => {
    const grid = { left: insets.left + margin, width: frame.width - insets.left - insets.right - 2 * margin };
    return coveredPart(dashboard, frame.width, grid, coveredHeight(dashboard.coveredBottom, frame.height) - insets.bottom);
  }, [dashboard, frame.width, frame.height, insets.left, insets.right, insets.bottom, margin]);
}

/**
 * How high the bottom of the screen is covered, in px, for what goes over the whole width (a list, a question). It is
 * measured from the edge of the screen, so it is not added to the system's own inset there: `beyond` is what it takes
 * over that inset (0 when the inset is bigger), `height` the whole of it (0 when `beyond` is).
 */
export function useCoveredBottom(): { beyond: number; height: number } {
  const { percent } = useContext(CoveredBottomContext);
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const beyond = Math.max(0, coveredHeight(percent, frame.height) - insets.bottom);
  return { beyond, height: beyond > 0 ? beyond + insets.bottom : 0 };
}
