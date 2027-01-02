import type { DashboardWidget } from '@protocol/types';
import type { ReactNode } from 'react';

import { CHANNEL_SLOTS, channelKeysOf, serviceName } from '../../../../mobile/lib/channels/channel.ts';
import type { ChannelChoice, TwitchSettings, YouTubeSettings } from '../admin-types';
import { SETTINGS_ADDRESS } from '../sections';
import { useAdmin } from '../use-admin';
import { setChannels } from './model';
import { SourceFields } from './SourceFields';

interface ChannelFieldsProps {
  widget: DashboardWidget;
  onChange: (widget: DashboardWidget) => void;
}

/** The channels of a YouTube widget, and the way to the key their numbers need. */
export function YouTubeChannelFields(props: ChannelFieldsProps) {
  const { data } = useAdmin<YouTubeSettings>('/api/admin/youtube');
  return (
    <ServiceChannels
      {...props}
      service="youtube"
      placeholder="youtube.com/@name"
      addressLabel="Address of a YouTube channel, or its @name"
      help={
        <>
          The address of a YouTube channel, or its @name. Your PC asks YouTube every 15 minutes while a device or this editor shows it. Over 1,000 subscribers YouTube gives only the first three digits, also of your own channel.{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
            YouTube Terms of Service
          </a>
        </>
      }>
      {data && !data.hasKey && (
        <span className="warning-text small">
          YouTube gives its numbers only with a key of your own. It is free: <a href={SETTINGS_ADDRESS.sources}>how to get one</a>
        </span>
      )}
    </ServiceChannels>
  );
}

/** The channels of a Twitch widget, and the way to the account their numbers need. */
export function TwitchChannelFields(props: ChannelFieldsProps) {
  const { data } = useAdmin<TwitchSettings>('/api/admin/twitch');
  return (
    <ServiceChannels
      {...props}
      service="twitch"
      placeholder="Name of the channel"
      addressLabel="Name of a Twitch channel, or its address"
      help="The name of a Twitch channel, or its address. Your PC asks Twitch every 15 minutes while a device or this editor shows it.">
      {data && !data.connected && (
        <span className="warning-text small">
          Twitch gives its numbers only to someone signed in: <a href={SETTINGS_ADDRESS.sources}>connect your account</a>
        </span>
      )}
    </ServiceChannels>
  );
}

function ServiceChannels({
  widget,
  onChange,
  service,
  ...texts
}: ChannelFieldsProps & { service: string; placeholder: string; addressLabel: string; help: ReactNode; children?: ReactNode }) {
  return (
    <SourceFields<ChannelChoice>
      api={`/api/admin/channels/${service}`}
      one="channel"
      many="channels"
      keys={channelKeysOf(widget.bind)}
      most={CHANNEL_SLOTS.length}
      onChange={next => onChange(setChannels(widget, next))}
      hostOf={hostOf}
      removeText="Widgets that show it on any dashboard get no numbers from it until you add it again."
      {...texts}
    />
  );
}

const hostOf = ({ service }: ChannelChoice) => serviceName(service);
