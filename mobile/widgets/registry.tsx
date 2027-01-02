import type { ComponentType } from 'react';

import { AppsWidget } from '@/widgets/apps-widget';
import { ButtonsWidget } from '@/widgets/buttons-widget';
import { CalendarWidget } from '@/widgets/calendar-widget';
import { ChannelWidget } from '@/widgets/channel-widget';
import { ChartWidget } from '@/widgets/chart-widget';
import { ClockWidget } from '@/widgets/clock-widget';
import { FeedWidget } from '@/widgets/feed-widget';
import { GaugeWidget } from '@/widgets/gauge-widget';
import { MediaWidget } from '@/widgets/media-widget';
import { ObsWidget } from '@/widgets/obs-widget';
import { PlaceholderWidget } from '@/widgets/placeholder-widget';
import { PlanLimitsWidget } from '@/widgets/plan-limits-widget';
import { SelectWidget } from '@/widgets/select-widget';
import { ShortcutsWidget } from '@/widgets/shortcuts-widget';
import { SessionsWidget } from '@/widgets/sessions-widget';
import { SliderWidget } from '@/widgets/slider-widget';
import { PomodoroWidget } from '@/widgets/pomodoro-widget';
import { AirWidget } from '@/widgets/air-widget';
import { RateWidget } from '@/widgets/rate-widget';
import { ReminderWidget } from '@/widgets/reminder-widget';
import { StopwatchWidget } from '@/widgets/stopwatch-widget';
import { SwapWidget } from '@/widgets/swap-widget';
import { TimerWidget } from '@/widgets/timer-widget';
import { TouchpadWidget } from '@/widgets/touchpad-widget';
import { ToggleWidget } from '@/widgets/toggle-widget';
import { ValueWidget } from '@/widgets/value-widget';
import { WeatherWidget } from '@/widgets/weather-widget';
import type { WidgetProps } from '@/widgets/widget-props';

/** Widget kind → component. A kind missing here (newer server, typo) shows as a placeholder, never a crash. */
const widgets: Record<string, ComponentType<WidgetProps>> = {
  gauge: GaugeWidget,
  value: ValueWidget,
  chart: ChartWidget,
  slider: SliderWidget,
  buttons: ButtonsWidget,
  toggle: ToggleWidget,
  select: SelectWidget,
  swap: SwapWidget,
  media: MediaWidget,
  apps: AppsWidget,
  shortcuts: ShortcutsWidget,
  touchpad: TouchpadWidget,
  obs: ObsWidget,
  sessions: SessionsWidget,
  weather: WeatherWidget,
  air: AirWidget,
  rate: RateWidget,
  feed: FeedWidget,
  channel: ChannelWidget,
  twitch: ChannelWidget,
  calendar: CalendarWidget,
  claude: PlanLimitsWidget,
  codex: PlanLimitsWidget,
  opencode: PlanLimitsWidget,
  clock: ClockWidget,
  stopwatch: StopwatchWidget,
  timer: TimerWidget,
  pomodoro: PomodoroWidget,
  reminder: ReminderWidget,
};

export function widgetComponent(kind: string): ComponentType<WidgetProps> {
  return widgets[kind] ?? PlaceholderWidget;
}
