import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NUDGE_KEY, SoundNudge, type NudgeAudio } from './SoundNudge';

function fakeEngine(muted: boolean) {
  let state = muted;
  const listeners = new Set<() => void>();
  const engine = {
    isMuted: vi.fn(() => state),
    setMuted: vi.fn((next: boolean) => {
      state = next;
      listeners.forEach((listener) => listener());
    }),
    onMuteChange: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  } satisfies NudgeAudio;
  return engine;
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('SoundNudge', () => {
  it('[Req 8.7] says the sound is off once the phone is picked up while muted', () => {
    render(<SoundNudge active audio={fakeEngine(true)} />);
    expect(screen.getByRole('complementary', { name: 'Sound' })).toHaveTextContent(
      'The line is quiet. Unmute to hear who answers.',
    );
  });

  it('[Req 8.7] stays away while the phone is on its hook, and while sound is on', () => {
    const { rerender } = render(<SoundNudge active={false} audio={fakeEngine(true)} />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    rerender(<SoundNudge active audio={fakeEngine(false)} />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('[Req 8.7] its Turn sound on button turns the sound on, primes speech and goes away', async () => {
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak, cancel: () => {}, getVoices: () => [] });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        volume = 1;
        constructor(public text: string) {}
      },
    );
    const audio = fakeEngine(true);
    render(<SoundNudge active audio={audio} />);
    await userEvent.click(screen.getByRole('button', { name: 'Turn sound on' }));
    expect(audio.setMuted).toHaveBeenCalledWith(false);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('[Req 8.7] can be dismissed, and is shown only once per session', async () => {
    const audio = fakeEngine(true);
    const { unmount } = render(<SoundNudge active audio={audio} />);
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(audio.setMuted).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(NUDGE_KEY)).toBe('shown');
    unmount();
    render(<SoundNudge active audio={audio} />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('[Req 8.7] goes away by itself when the sound is turned on elsewhere', () => {
    const audio = fakeEngine(true);
    render(<SoundNudge active audio={audio} />);
    act(() => audio.setMuted(false));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('[Req 8.7] still shows where session storage is not available', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    render(<SoundNudge active audio={fakeEngine(true)} />);
    expect(screen.getByRole('complementary', { name: 'Sound' })).toBeInTheDocument();
  });
});
