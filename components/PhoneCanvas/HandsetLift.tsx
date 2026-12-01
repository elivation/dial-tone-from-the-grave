'use client';

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { usePrefersReducedMotion } from '@/lib/useReducedMotion';
import { poseHandset, stepLift, type HandsetRig } from './handsetRig';

/** Lifts the 3D handset off the cradle while the call is off the hook, and settles it back after. */
export function HandsetLift({ rig, offHook }: { rig: HandsetRig; offHook: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const amount = useRef(0);
  const posed = useRef<number | null>(null);
  useFrame((_, delta) => {
    amount.current = stepLift(amount.current, offHook, delta, reducedMotion);
    if (posed.current === amount.current) return;
    poseHandset(rig, amount.current);
    posed.current = amount.current;
  });
  return null;
}
