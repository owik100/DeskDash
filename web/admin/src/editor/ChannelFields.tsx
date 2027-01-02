import type { DashboardWidget } from '@protocol/types';

import { CHANNEL_SLOTS, channelKeysOf, serviceName } from '../../../../mobile/lib/channels/channel.ts';
import type { ChannelChoice, YouTubeSettings } from '../admin-types';
import { SETTINGS_ADDRESS } from '../sections';
import { useAdmin } from '../use-admin';
import { setChannels } from './model';
import { SourceFields } from './SourceFields';

/** The channels of a channel widget, and the way to the key its numbers need. */
export function ChannelFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const { data: youTube } = useAdmin<YouTubeSettings>('/api/admin/youtube');
  return (
    <SourceFields<ChannelChoice>
      api="/api/admin/channels"
      one="channel"
      many="channels"
      keys={channelKeysOf(widget.bind)}
      most={CHANNEL_SLOTS.length}
      onChange={next => onChange(setChannels(widget, next))}
      hostOf={hostOf}
      placeholder="youtube.com/@name"
      addressLabel="Address of a YouTube channel, or its @name"
      removeText="Widgets that show it on any dashboard get no numbers from it until you add it again."
      help={
        <>
          The address of a YouTube channel, or its @name. Your PC asks YouTube every 15 minutes while a device or this editor shows it. Over 1,000 subscribers YouTube gives only the first three digits, also of your own channel.{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
            YouTube Terms of Service
          </a>
        </>
      }>
      {youTube && !youTube.hasKey && (
        <span className="warning-text small">
          YouTube gives its numbers only with a key of your own. It is free: <a href={SETTINGS_ADDRESS.sources}>how to get one</a>
        </span>
      )}
    </SourceFields>
  );
}

const hostOf = ({ service }: ChannelChoice) => serviceName(service);
