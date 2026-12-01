import { FictionNotice } from '@/components/FictionNotice/FictionNotice';
import { PhoneScene } from '@/components/PhoneScene/PhoneScene';

export default function Home() {
  return (
    // Fixed and clipped, so the off-screen accessible book can never make the document taller
    // than the screen, and nothing (wheel, keys or focus) can scroll the scene away.
    <main className="desk-backdrop fixed inset-x-0 top-0 h-dvh w-full overflow-clip">
      <h1 className="sr-only">Dial Tone from the Grave</h1>
      <PhoneScene />
      <FictionNotice />
    </main>
  );
}
