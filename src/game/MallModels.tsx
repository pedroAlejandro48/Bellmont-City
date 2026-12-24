// Bell Mall's things as drawn (public/models/mall.glb, blender/mall.py: one node per item id, plus a bag's straps
// "<id>Straps"/"<id>Strap", a suitcase's handle "<id>Handle", the laptop's lid, the clocks' hands).
import { useMemo } from "react";
import * as THREE from "three";
import { ModelPart } from "./Model";
import { useModelParts } from "./models";
import { mallItem } from "./mallShop";

const ZERO = new THREE.Euler();
const WATCH_ROT = new THREE.Euler(0, -Math.PI / 2, -Math.PI / 2, "ZYX");
/** Headphones on show lie on their side on the table (the band flat, toward the back, the cups on their rims). */
const LIE_ROT = new THREE.Euler(-Math.PI / 2, 0, 0);
/** How far a suitcase's handle comes out (small, big). */
export const CASE_EXT = { S: 0.42, B: 0.5 };

/** One item at its real size, standing on y 0 (a clock: its middle at 0, face to +z), as in the review page. */
export function MallModel({ id, handle = 0, straps = false, shown = false, lid = -1.85 }: { id: string; handle?: number; straps?: boolean; shown?: boolean; /** The laptop's lid angle (−1.85 open, 0 shut). */ lid?: number }) {
  const it = mallItem(id), parts = useModelParts("mall", id);
  // The lowest point of its own shape (watches laid down round their cushion first).
  const rot = it?.kind === "watch" ? WATCH_ROT : shown && it?.kind === "headset" ? LIE_ROT : ZERO;
  const lift = useMemo(() => {
    if (!parts?.length || !it || it.kind === "clock") return 0;
    const box = new THREE.Box3(), m = new THREE.Matrix4().makeRotationFromEuler(rot);
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!.clone().applyMatrix4(m)); }
    return -box.min.y;
  }, [parts, it, rot]);
  if (!it) return null;
  const k = it.kind, t = new Date(), H = (t.getHours() % 12) / 12, M = t.getMinutes() / 60;
  return <group position-y={lift}>
    <group rotation={rot}><ModelPart file="mall" node={id} shadow={false} /></group>
    {straps && k === "backpack" && <ModelPart file="mall" node={`${id}Straps`} shadow={false} />}
    {(k === "purseS" || k === "purseB") && <ModelPart file="mall" node={`${id}Strap`} shadow={false} />}
    {(k === "caseS" || k === "caseB") && <ModelPart file="mall" node={`${id}Handle`} shadow={false} position-y={handle} />}
    {k === "laptop" && <ModelPart file="mall" node="laptopLid" shadow={false} position={[0, 0.016, -0.11]} rotation-x={lid} />}
    {k === "clock" && <><ModelPart file="mall" node="clockHour" shadow={false} rotation-z={-H * Math.PI * 2} /><ModelPart file="mall" node="clockMinute" shadow={false} rotation-z={-M * Math.PI * 2} /></>}
  </group>;
}
