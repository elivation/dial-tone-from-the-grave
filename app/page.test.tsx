import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Home from './page';

vi.mock('@/components/PhoneScene/PhoneScene', () => ({ PhoneScene: () => <div>scene</div> }));

describe('Home', () => {
  it('[Req 5.3] puts the candlelit desk gradient behind the scene', () => {
    render(<Home />);
    expect(screen.getByRole('main')).toHaveClass('desk-backdrop');
  });

  it('[Req 9.3] pins the scene to the screen and clips it, so the off-screen book cannot make the page scroll', () => {
    render(<Home />);
    // Fixed at the full dynamic height, and clipped rather than hidden: overflow hidden still lets
    // focus scroll the box, overflow clip does not.
    expect(screen.getByRole('main')).toHaveClass('fixed', 'inset-x-0', 'top-0', 'h-dvh');
    expect(screen.getByRole('main')).toHaveClass('overflow-clip');
  });

  it('names the page for screen readers', () => {
    render(<Home />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Dial Tone from the Grave' }),
    ).toBeInTheDocument();
  });
});
