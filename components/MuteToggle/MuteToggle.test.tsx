import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MuteToggle, type MuteControl } from './MuteToggle';

function fakeEngine(muted: boolean) {
  let state = muted;
  return {
    isMuted: vi.fn(() => state),
    setMuted: vi.fn((next: boolean) => {
      state = next;
    }),
  } satisfies MuteControl;
}

describe('MuteToggle', () => {
  it('[Req 8.7] starts muted, offering to unmute', () => {
    render(<MuteToggle audio={fakeEngine(true)} />);
    const button = screen.getByRole('button', { name: 'Unmute' });
    // The label says what a press will do, so it must not also claim to be pressed.
    expect(button).not.toHaveAttribute('aria-pressed');
  });

  it('[Req 8.7] unmutes on click, and the label changes to Mute', async () => {
    const audio = fakeEngine(true);
    render(<MuteToggle audio={audio} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(audio.setMuted).toHaveBeenCalledWith(false);
    const button = screen.getByRole('button', { name: 'Mute' });
    await userEvent.click(button);
    expect(audio.setMuted).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
  });

  it('[Req 3.5] unmuting primes speech on the click, and muting does not', async () => {
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak, cancel: () => {}, getVoices: () => [] });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        volume = 1;
        constructor(public text: string) {}
      },
    );
    render(<MuteToggle audio={fakeEngine(true)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(speak).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(speak).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('[Req 8.7] follows the engine when the sound is turned on somewhere else', () => {
    let state = true;
    const listeners = new Set<() => void>();
    const audio = {
      isMuted: () => state,
      setMuted: (next: boolean) => {
        state = next;
        listeners.forEach((listener) => listener());
      },
      onMuteChange: (listener: () => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
    render(<MuteToggle audio={audio} />);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
    act(() => audio.setMuted(false));
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('[Req 8.7] shows the choice remembered for the session', () => {
    render(<MuteToggle audio={fakeEngine(false)} />);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('[Req 9.3] works from the keyboard', async () => {
    const audio = fakeEngine(true);
    render(<MuteToggle audio={audio} />);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Unmute' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(audio.setMuted).toHaveBeenCalledWith(false);
  });
});
