import type * as THREE from "three";

/** Every character body's root on screen (CharacterBody and the ragdoll add and remove them): roomLight keeps them
 *  out of the room lights' shadows (only the sun and moon shadow characters). */
export const BODY_ROOTS = new Set<THREE.Object3D>();
