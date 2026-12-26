import type { DashboardWidget } from '@protocol/types';

import { FEED_SLOTS, feedKeysOf } from '../../../../mobile/lib/feeds/feed.ts';
import type { FeedChoice } from '../admin-types';
import { setFeeds } from './model';
import { SourceFields } from './SourceFields';

/** The feeds of a news widget, and what is asked for them. */
export function FeedFields({ widget, onChange }: { widget: DashboardWidget; onChange: (widget: DashboardWidget) => void }) {
  const keys = feedKeysOf(widget.bind);
  // Cards that may have no room for the line that is tapped (mobile/lib/feeds/feed.ts hasSwitch).
  const { rowSpan = 0, columnSpan = 0 } = widget.position ?? {};
  const small = rowSpan === 1 || (columnSpan === 1 && rowSpan === 2);
  const stuck = keys.length > 1 && small && (widget.config?.rotate ?? 'off') === 'off';
  return (
    <SourceFields<FeedChoice>
      api="/api/admin/feeds"
      one="feed"
      many="feeds"
      keys={keys}
      most={FEED_SLOTS.length}
      onChange={next => onChange(setFeeds(widget, next))}
      hostOf={hostOf}
      addressOf={urlOf}
      placeholder="Address of a site"
      addressLabel="Address of a site or of its feed"
      removeText="Widgets that show it on any dashboard get no news from it until you add it again."
      help="A news site, a blog or the address of an RSS or Atom feed. Your PC reads it from the site every 15 minutes while a device or this editor shows it. The address stays on your PC.">
      {stuck && <span className="muted small">A card this small may have no room for the line you tap to change the feed. Make it bigger, or turn on Look → Change by itself.</span>}
    </SourceFields>
  );
}

const urlOf = (feed: FeedChoice) => feed.url;

function hostOf({ url }: FeedChoice): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}
