import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { useDashboardChoice } from '@/hooks/use-dashboard-choice';
import { useTheme } from '@/hooks/use-theme-preference';
import { dashboardSwitch, type DashboardList } from '@/lib/dashboard-switch';
import { useConnection } from '@/lib/desk-provider';
import { OptionSheet } from '@/widgets/select-widget';

/**
 * Beside the gear: opens the list of the PC's dashboards to show another one; not there while there is only one. When
 * the admin panel set one for this device, the list says so and where to change it.
 */
export function DashboardButton({ list }: { list: DashboardList | null }) {
  const theme = useTheme();
  const { dashboardId, setDashboardId } = useDashboardChoice();
  const connected = useConnection().status === 'connected';
  const [open, setOpen] = useState(false);
  const choice = dashboardSwitch(list, dashboardId, connected);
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
      {open && (
        <OptionSheet
          title="Dashboard"
          options={choice.items}
          selected={choice.current ?? null}
          accent={theme.accent}
          locked={choice.locked}
          onChoose={option => {
            setOpen(false);
            setDashboardId(option.id);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  button: { padding: 2 },
  pressed: { opacity: 0.5 },
});
