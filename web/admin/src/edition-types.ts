import type { ComponentType } from 'react';

import type { HubLike } from '@protocol/client';

/**
 * What differs between the panel the server ships (edition.ts) and the web simulation's (simulation/edition.tsx).
 * vite.config.ts picks one by the build mode (alias @edition), so the normal build holds nothing of the simulation.
 */
export interface Edition {
  /** Sends a request of the admin API. */
  send(path: string, init: RequestInit): Promise<Response>;
  /** The hub the panel's DeskClient talks to; left out: SignalR to the server. */
  createHub?: () => HubLike;
  /** The phone app's page for the editor's preview (mobile/app/embed.tsx). */
  embedUrl: string;
  /** The page shown at an address without a section (#/status by default). */
  startSection?: string;
  /** The heading over the live meters on Status; "This PC now" by default. */
  liveHeading?: string;
  /** The web simulation's parts of the page; left out in the normal panel. */
  simulation?: SimulationParts;
}

export interface SimulationParts {
  /** Above the top bar: what this is, and the way to the real thing. */
  Bar: ComponentType;
  /** In place of a page the simulation doesn't have (Devices, Settings, Logs). */
  Note: ComponentType<{ section: string; label: string }>;
  /** The phone beside the page, showing the dashboard as a phone would. */
  Phone: ComponentType;
  /** At the top of Status: the way to the editor, where the simulation shows the most. */
  EditorCallout: ComponentType;
}
