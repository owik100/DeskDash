import { useEffect, useState } from 'react';

import {
  BAR_HEIGHT,
  BAR_WIDTH,
  BAR_X,
  BAR_YS,
  INTRO_BAR_MS,
  INTRO_FADE_MS,
  INTRO_HOLD_MS,
  INTRO_STAGGER_MS,
  MARK_BG,
  MARK_CLIP,
  MARK_INK,
  MARK_VIEW_BOX,
} from '../../../mobile/constants/brand-mark.ts';

/** Set once the opening has played in this tab: a reload or another page does not play it again. */
const SHOWN_KEY = 'deskdash.intro.shown';
const ASSEMBLE_MS = INTRO_STAGGER_MS * (BAR_YS.length - 1) + INTRO_BAR_MS;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * The opening of the phone app (mobile/components/intro.tsx), once per browser tab: on the mark's dark color, the five
 * bars slide in from the left one after another and make "DD", then it fades out to the panel. With reduced motion
 * on: the mark still, then the fade. A click or a key skips it.
 */
export function Intro() {
  const [phase, setPhase] = useState<'off' | 'on' | 'fading'>(() => (sessionStorage.getItem(SHOWN_KEY) ? 'off' : 'on'));

  useEffect(() => {
    if (phase !== 'on') return;
    sessionStorage.setItem(SHOWN_KEY, '1');
    const timer = setTimeout(() => setPhase('fading'), (reducedMotion() ? 0 : ASSEMBLE_MS) + INTRO_HOLD_MS);
    const skip = () => setPhase('fading');
    window.addEventListener('keydown', skip);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', skip);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'fading') return;
    const timer = setTimeout(() => setPhase('off'), INTRO_FADE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === 'off') return null;
  return (
    <div
      className={`intro${phase === 'fading' ? ' fading' : ''}`}
      style={{ background: MARK_BG, ['--intro-fade' as string]: `${INTRO_FADE_MS}ms` }}
      aria-hidden
      onClick={() => setPhase('fading')}>
      <svg className="intro-mark" viewBox={MARK_VIEW_BOX} width={200} height={200}>
        <defs>
          <clipPath id="deskdash-intro">
            <path fillRule="evenodd" clipRule="evenodd" d={MARK_CLIP} />
          </clipPath>
        </defs>
        <g clipPath="url(#deskdash-intro)" fill={MARK_INK}>
          {BAR_YS.map((y, index) => (
            <rect
              key={y}
              className="intro-bar"
              x={BAR_X}
              y={y}
              width={BAR_WIDTH}
              height={BAR_HEIGHT}
              style={{ animationDelay: `${index * INTRO_STAGGER_MS}ms`, animationDuration: `${INTRO_BAR_MS}ms` }}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
