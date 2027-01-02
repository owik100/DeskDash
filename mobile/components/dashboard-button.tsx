import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { useTheme } from '@/hooks/use-theme-preference';
import { dashboardSwitch, type DashboardList, type DashboardSwitch } from '@/lib/dashboard-switch';
import { useConnection } from '@/lib/desk-provider';
import { OptionSheet } from '@/widgets/select-widget';

/**
 * Beside the gear: opens the list of the PC's dashboards to show another one; not there while there is only one. When
 * the admin panel set one for this device, the list says so and where to change it.
 */
export function DashboardButton({ list }: { list: DashboardList | null }) {
  const theme = useTheme();
  const choice = useDashboardSwitch(list);
  const [open, setOpen] = useState(false);
  if (!choice) return null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={{ top: 12, bottom: 12, left: 4, right: 5 }}
        accessibilityRole="button"
        accessibilityLabel="Change the dashboard"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <IconSymbol name="square.grid.2x2" size={22} color={theme.muted} />
      </Pressable>
      {open && <DashboardSheet choice={choice} onClose={() => setOpen(false)} />}
    </>
  );
}

/** What there is to choose from here; null while there is nothing. */
export function useDashboardSwitch(list: DashboardList | null): DashboardSwitch | null {
  const { dashboardId } = useDashboardChoice();
  const connected = useConnection().status === 'connected';
  return dashboardSwitch(list, dashboardId, connected);
}

/** The list itself, also for the settings. onChosen: after a tap on one, also on the one already shown. */
export function DashboardSheet({ choice, onChosen, onClose }: { choice: DashboardSwitch; onChosen?: () => void; onClose: () => void }) {
  const theme = useTheme();
  const { setDashboardId } = useDashboardChoice();
  return (
    <OptionSheet
      title="Dashboard"
      options={choice.items}
      selected={choice.current ?? null}
      accent={theme.accent}
      locked={choice.locked}
      onChoose={option => {
        onClose();
        setDashboardId(option.id);
        onChosen?.();
      }}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  button: { padding: 2 },
  pressed: { opacity: 0.5 },
});
