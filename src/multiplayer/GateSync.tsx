// The apartment garages' boom gates in a room: each player sends which garage's gate their car wants up (presence
// `gate`: its building key, or null), worked out on their own computer (a resident stopped in front of it, anyone
// stopped behind it); everyone raises a gate while anyone wants it (state.gatePeers), so all see the same arm.
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { GameState } from "@/game/state";
import type { NamedRoom } from "@/platform/realtime";

export function GateSync({ state, channel }: { state: GameState; channel: NamedRoom }) {
  const sent = useRef<string | null | undefined>(undefined);
  useFrame(() => {
    const mine = state.gateReq;
    if (mine !== sent.current) { sent.current = mine; void channel.presence({ gate: mine }).catch(() => {}); }
    const peers: string[] = [];
    for (const p of channel.peers()) {
      if (p.sameTab) continue;
      const v = p.presence["gate"];
      if (typeof v === "string") peers.push(v);
    }
    state.gatePeers = peers;
  });
  useEffect(() => () => { state.gatePeers = []; }, [state]);
  return null;
}
