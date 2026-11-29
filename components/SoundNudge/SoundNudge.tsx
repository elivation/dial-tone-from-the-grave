'use client';
import { useEffect, useState } from 'react';
import { getAudioEngine, type AudioEngine } from '@/lib/audio';
import { primeSpeech } from '@/lib/speak';

/** Session storage key that records the nudge has been shown. */
export const NUDGE_KEY = 'dtftg_sound_nudge';

export type NudgeAudio = Pick<AudioEngine, 'isMuted' | 'setMuted' | 'onMuteChange'>;

const BUTTON =
  'rounded border border-amber-200/40 bg-black/70 px-3 py-1 font-serif text-sm tracking-widest text-amber-200/90 hover:bg-amber-200/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200';

function alreadyShown(): boolean {
  try {
    return window.sessionStorage.getItem(NUDGE_KEY) === 'shown';
  } catch {
    // Some privacy settings make session storage throw. The nudge then shows on every visit to the page.
    return false;
  }
}

function markShown(): void {
  try {
    window.sessionStorage.setItem(NUDGE_KEY, 'shown');
  } catch {
    // Not remembered. Only a second nudge in this session is at stake.
  }
}

/**
 * Sound starts muted, and the Unmute button is small. Once per session, when the phone is first
 * picked up with the sound off, this says so and offers to turn it on. It plays nothing and does
 * not move, so reduced motion needs no special case.
 */
export function SoundNudge({ active, audio }: { active: boolean; audio?: NudgeAudio }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active || alreadyShown()) return;
    if ((audio ?? getAudioEngine()).isMuted()) {
      markShown();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the session record is only readable after mount
      setVisible(true);
    }
  }, [active, audio]);

  useEffect(() => {
    const engine = audio ?? getAudioEngine();
    return engine.onMuteChange(() => {
      if (!engine.isMuted()) setVisible(false);
    });
  }, [audio]);

  if (!visible || !active) return null;

  const unmute = () => {
    primeSpeech();
    (audio ?? getAudioEngine()).setMuted(false);
    setVisible(false);
  };

  return (
    <aside
      aria-label="Sound"
      className="pointer-events-auto flex flex-wrap items-center gap-2 rounded border border-amber-200/30 bg-black/75 p-2 font-serif text-sm text-amber-100"
    >
      <p>The line is quiet. Unmute to hear who answers.</p>
      <button type="button" onClick={unmute} className={BUTTON}>
        Turn sound on
      </button>
      <button type="button" onClick={() => setVisible(false)} className={BUTTON}>
        Not now
      </button>
    </aside>
  );
}
