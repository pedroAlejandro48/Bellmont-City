import type * as THREE from "three";

/** Every character body's root on screen (CharacterBody adds and removes them): CharacterShadows lays their shadows. */
export const BODY_ROOTS = new Set<THREE.Object3D>();
