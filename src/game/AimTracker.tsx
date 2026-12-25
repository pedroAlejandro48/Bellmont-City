// The view's ray for first-person aiming (aim.ts), taken from the camera before anything else this frame, and last
// frame's E-sign counts closed off; plus the white dot drawn in the middle of the screen in first person.
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { aimCount, aimRay } from "./aim";
import { uiCaptured, type GameState } from "./state";

export function AimTracker() {
  const camera = useThree((t) => t.camera);
  useFrame(() => {
    camera.getWorldPosition(aimRay.o); camera.getWorldDirection(aimRay.d);
    aimCount.lastShown = aimCount.shown; aimCount.lastAimed = aimCount.aimed; aimCount.shown = 0; aimCount.aimed = 0;
  }, -100);
  return null;
}

/** The white dot (first person, nothing open over the view). */
export function AimDot({ state }: { state: GameState }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const id = window.setInterval(() => setOn(state.firstPerson && state.inAuto === null && !state.scooter.riding && !state.pillion && !uiCaptured(state) && state.health > 0 && !state.accident), 120); return () => window.clearInterval(id); }, [state]);
  return on ? <div className="aim-dot" aria-hidden="true" /> : null;
}
