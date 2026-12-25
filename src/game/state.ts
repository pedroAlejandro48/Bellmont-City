import type { Weather } from "./weather";
import type { ShopKind } from "./shops";
import { isItemKind, type ItemKind } from "./inventory";
import * as THREE from "three";
import type { Room, SitPlan } from "./restaurantRoom";
import { floorY } from "./apartments";
import { garageGround } from "./garage";
import type { NpcLink } from "./pedestrians";
import type { FoodLink, Mode, PackKind } from "./food";
import type { TrafficLink } from "./trafficShare";
import type { DoorLink } from "./doors";
import type { BodyRig } from "./CharacterBody";
import { readLife, type JobId, type Life, type ParkedBike } from "./life";
import { CYCLE, timeInfo } from "./config";
import { THROW_DISTANCE, healthAfterImpact, bikeCrashDamage, MPH_TO_MPS, type SaveData, type SolidBox, type VehicleKind, type RoadPath, GET_UP_SECONDS, KNOCKDOWN_SECONDS, floorHeight, BENCH_SEATS, STARTING_CASH, migrateApt } from "./config";

export type Accident = {
  phase: "down" | "rising";
  startedAt: number;
  riseStartedAt: number | null;
  vehicleId: number | null;
  direction: [number, number];
  launchSpeed: number;
  /** A plain fall (not a hit): the body just crumples, no flinging. */
  gentle?: boolean;
  /** Falling from up there (world height): the body starts there and drops. */
  fromY?: number;
  /** Solid slabs around (the edges of a hatch it falls through): world boxes, turned `rot` about the vertical. */
  slabs?: { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot: number }[];
  seed: number;
};
export type RoadIncident = { vehicleId: number; path: RoadPath; origin: [number, number]; startedAt: number; passed: boolean; stoodUpAt: number | null; scooterCrash?: boolean };

export type ScooterState = {
  /** Which bike this player controls: "own" in their city, a room bike's id in a room, null for none. */
  id: string | null;
  pos: THREE.Vector3; yaw: number; fallen: boolean; riding: boolean; speed: number;
  action: "mount" | "pickup" | "dismount" | null; actionAt: number; actionOrigin: THREE.Vector3;
  actionSide: 1 | -1; fallenAt: number | null; interactQueued: boolean; promptVisible: boolean;
  braking: boolean; pushVelocity: THREE.Vector3; lean: number; steering: number; throwVelocity: THREE.Vector3; throwRemaining: number;
  /** Which local side the fallen bike lies toward: 1 = +x (default), -1 = -x. */
  fallSide: 1 | -1;
  /** Upright tilt (rad, + toward local +x) and its angular velocity while parked. */
  tip: number; tipVel: number;
  /** The side stand (1 down, 0 up) and the stopped rider's right foot on the ground (0..1): Scooter.tsx sets both. */
  stand?: number; footDown?: number; footLean?: number; footSide?: 1 | -1 | 0;
  /** Nose-up tilt (rad) from the wheels' ground (kerbs, ramps), the suspended body height and its springs, and the fall speed off an edge. */
  pitch?: number; roll?: number; susp?: { h: number; hv: number; p: number; pv: number; vy: number; air: boolean };
  /** The engine (started with the key, Enter / the engine button) and Park (P), as on a car. */
  engine: boolean; park: boolean;
  /** Set when this bike was just swapped for another of yours (OwnBikes): its lean is put straight where it rests. */
  snapLean?: boolean;
};

/** The hardest a crash throws the rider (m/s), matching a full-speed traffic hit. */
const THROW_LAUNCH_MAX = THROW_DISTANCE * 1.75;

/** Scene objects whose transforms describe how this player looks right now (streamed to room peers). */
export type AvatarRig = { body: THREE.Object3D[]; ragdoll: THREE.Object3D[]; scooter: THREE.Object3D[] };
/** Another player's body on the ground plane, for bumping (`id` is their open tab in the room). */
export type OtherBody = { x: number; z: number; r: number; id?: string };
/** Another bike in the room (held by someone else, or parked and free), solid to this player. */
export type OtherBike = { id: string; box: SolidBox; fallen?: boolean };
/** Every parked bike that's solid (others' held ones, a room's free ones, owners' parked ones). */
export const solidBikes = (s: GameState): OtherBike[] => [...s.otherBikes, ...s.parkedBikes, ...s.ownBikes];
/** Something this player's bike crashed into that another player must hear about. */
export type Impact =
  | { kind: "bike"; id: string; side: 1 | -1 }
  /** Another player's car (their car `i`) knocked by a crash: the velocity and turn it gets. */
  | { kind: "car"; id: string; i: number; vx: number; vz: number; spin: number; mph: number }
  | { kind: "player"; id: string; direction: [number, number]; speed: number };

/** A hand reaching for a point in the world, its elbow pointing "low", "out" to the side or "back". */
export type WorldReach = { at: THREE.Vector3; blend: number; pole: "low" | "out" | "back" | "strum" | "fret" };
/**
 * A scripted movement this frame (going through a door, sitting on a chair): where the character is and how it
 * holds itself. `walk` is the speed along its facing, for the stepping legs.
 */
export type Script = { x: number; z: number; yaw: number; walk: number; sit: number; shuffle: number; lean: number; left: WorldReach | null; right: WorldReach | null; crouch?: number;
  /** Getting into bed: sat on its edge (sit), each leg up straight on it (legL, legR), lying back flat (lie); 0..1. */
  bed?: { sit: number; lie: number; legL: number; legR: number };
  /** Each leg set outright (a high step over a shower's curb): thigh forward (negative) and knee bend, radians. */
  legs?: { hipL: number; kneeL: number; hipR: number; kneeR: number; /** The hips this much lower (negative: higher). */ drop?: number; /** The knees this far apart (radians each side). */ spread?: number };
  /** Up off the floor (climbing a ladder): the feet's level, world height. */
  y?: number };
/** Someone's use of an apartment building's elevator: the car going `from` → `to` (the same: standing there), `at`
 * seconds into that (t0: when it started, on this player's clock), and whether they're using it now. */
/** Where a player is as far as the elevators care: the building they're in or near, their floor, in a car, in
 * a car's doorway. */
export type LiftPeer = { b: string | null; floor: number; inCar: boolean; inDoor: boolean; /** Where, in the building's frame. */ x?: number; z?: number };
/** Everything the room's elevator runner shares: each building's car, and the residents riding. */
export type LiftSnap = { cars: Record<string, import("./liftCar").Car>; riders: LiftRiderWire[]; aptDoors?: Record<string, number> };
/** A resident in a building (the same person as on the street: `id` is their NPC id). Where (building frame), on
 * which floor, walking or not, in the car, a hand reaching (x, y, z, how far) and the key in it, going through the
 * lobby's street door (which leaf, how long ago). */
export type LiftRiderWire = { id: number; b: string; seed: number; x: number; z: number; yaw: number; floor: number; walking: boolean; inCar: boolean; riding: boolean; lean?: number; reach?: [number, number, number, number] | null; key?: boolean; door?: { leaf: "left" | "right"; t: number } | null };
/** A room's elevators: one player (the longest there) runs them for everyone; the rest send their calls and
 * button presses, and say where they are. */
export type LiftLink = {
  isHost: () => boolean;
  publish: (snap: LiftSnap) => void;
  latest: () => { snap: LiftSnap; n: number } | null;
  request: (b: string, floor: number) => void;
  takeRequests: () => { b: string; floor: number }[];
  setMe: (p: LiftPeer) => void;
  others: () => LiftPeer[];
  /** Each player's apartment (building, floor) and whether its door is locked: nobody else can rent it. */
  setHome: (h: AptClaim | null) => void;
  homes: () => AptClaim[];
  /** What each player is doing in a kitchen, for the others to see (JSON text; see Apartments). */
  setShow: (json: string | null) => void;
  shows: () => { peer: string; json: string }[];
  /** Apartments' shared kitchens (see aptShare). */
  setApts: (docs: import("./aptShare").AptDoc[]) => void;
  apts: () => import("./aptShare").AptDoc[];
};
export type AptClaim = { b: string; floor: number; locked: boolean };
/** Inside (or going into, or out of) a restaurant. */
export type Interior = {
  key: string; phase: "entering" | "inside" | "leaving"; startedAt: number;
  /** Where the movement began, in the room's frame. */
  from: [number, number]; fromYaw: number;
  /** The spot outside the door facing the street (world), where saving puts the player. */
  outside: [number, number]; outsideYaw: number;
  cameraSet: boolean;
  /** Opening the door, or walking through behind someone who has it open (`walk` is that path). */
  mode?: "open" | "follow";
  walk?: import("./restaurantRoom").WalkThrough;
};

/** An NPC as the rest of the game sees it: where it stands, whether it is down, and a hit waiting to be felt. */
export type NpcBody = { id: number; x: number; z: number; down: boolean; moving: boolean; hit: { direction: [number, number]; speed?: number | undefined } | null };

/** Food in one of this player's hands. */
export type Held = { id: number; kind: PackKind; bags: number; cups: number; items?: string[] };
/** Reaching for food on a counter: which pack, which hand, when it started, and where the hand goes. */
export type Grab = { pack: number; hand: "left" | "right"; at: number; target: THREE.Vector3; kind: PackKind; bags: number; cups: number; confirmed: boolean };
/** The order menu on screen (at a counter), and the order the player has just placed from it. */
export type FoodUi = { /** The menu closed without ordering at this counter (its place's key): it stays closed until you step away. */ closed?: string | null; open: boolean; key: string | null; kind: import("./config").RestaurantKind | null; note: string | null; /** Working the register: what the customer at it asked for (id: who and when). */ work?: { id: string; text: string; names: string[]; mode: Mode; by: string; seen: number } | null };

/** A traffic vehicle's footprint this frame, for walking and riding into it. */
export type VehicleSolid = { index: number; kind: VehicleKind; box: SolidBox; speed: number; vx?: number; vz?: number };

export type GameState = {
  health: number;
  /** 0..100: how fed and how watered the character is (either at zero hurts). */
  hunger: number;
  /** 0..100: runs down through the day, faster running; sleep fills it. */
  energy: number;
  /** Running this frame (Player), for energy. */
  runningNow: boolean;
  thirst: number;
  deathStartedAt: number | null;
  lastImpactAt: number;
  elapsed: number;
  pos: THREE.Vector3;
  rotY: number;
  camYaw: number;
  camPitch: number;
  camOrbit: number;
  /** How far behind the character the camera wants to be (the wheel sets it), and first person (zoomed right in). */
  camDistance: number;
  firstPerson: boolean;
  lastMouseLookAt: number;
  movingForward: boolean;
  /** The on-screen joystick (touchscreens): x to the right, y forward, each -1..1 (length up to 1); null when untouched. */
  stick: { x: number; y: number } | null;
  /** The joystick was double-tapped (and is still held): pushing it runs. */
  stickRun: boolean;
  /** Fingers on the screen turning the view (not the joystick's), and when the last one let go (performance.now). */
  touchLook: { fingers: number; releasedAt: number };
  worldSeed: number;
  darkness: number;
  /** The weather now (from the clock and the world seed; set by the sky each frame). */
  weather: Weather;
  /** The shop whose counter is open (its panel), or null. */
  shop: ShopKind | null;
  /** A desk's worker greeting you (deskGreet.ts): the bubble over them, and the panel it brings up once due. */
  deskGreet: { key: string; venue: ShopKind; lines: string[]; at: number; x: number; y: number; z: number; opened: boolean } | null;
  /** The inventory grid is open. */
  inventoryOpen: boolean;
  /** The inventory slot whose thing is out in the right hand (the phone counts as out while it is open). */
  heldSlot: number | null;
  /** Trash in the right hand (an emptied bottle): it can't go in the inventory, only be put down (Q). */
  heldTrash: import("./inventory").TrashKind | null;
  /** An empty bottle or can in the left hand (picked up with the right hand full, or passed over). */
  heldTrashL: import("./inventory").TrashKind | null;
  /** Empties let go of over a bin, falling in (InventoryWorld draws them): what, from the hand, to the bin's bottom, when. */
  trashDrops: { kind: import("./inventory").TrashKind; from: [number, number, number]; to: [number, number, number]; at: number }[];
  /** A thing to take out of the inventory once the hands are ready (after passing or putting down what was in the right). */
  invNext: number | null;
  /** Doing something with a thing from the inventory: eating or drinking it, putting it down, picking one up. */
  invAct: { kind: "eat" | "drink" | "drop" | "pickup" | "pass"; at: number; /** Picked up into (or put down from) the left hand. */ left?: boolean; /** Eaten or put down from a hand (bought, not in the inventory). */ fromHand?: "left" | "right"; item: ItemKind | "bottle" | "can" | "groceryBag"; target: THREE.Vector3 | null; done: boolean; ground?: number; /** Put down from a kitchen hand (an empty pot, plate…), not the inventory. */ kitchenHand?: "left" | "right"; /** Onto a table: the top's height (world). */ topY?: number; /** Restaurant food put down (its pack id): the food code puts it on the floor. */ food?: number; /** From this inventory slot (not the thing out). */ slot?: number; /** Onto the apartment's desk (drop), or off it (pickup: which one). */ desk?: { index?: number }; /** Bell Mall: a carried bag (right hand) or the suitcase (left) put down with what's in it. */ bag?: "carried" | "case" } | null;
  /** Things from inventories lying on the ground (this player's world only); a grocery bag keeps what's in it. */
  groundItems: { id: number; kind: ItemKind | "bottle" | "can" | "groceryBag"; x: number; z: number; y?: number; yaw: number; at: number; contents?: ItemKind[] }[];
  /** A shopping basket in the right hand (what's in it), or null. */
  groceryBasket: ItemKind[] | null;
  /** Things taken off the grocery store's crates and shelves by hand (no basket): unpaid until paid at the till
   * (`src`: which crate or shelf, to put it back); paid ones that didn't fit in the inventory stay in the hand. */
  storeHands: { left: StoreHeld | null; right: StoreHeld | null };
  /** From the checkout tab: pay for the basket, or take one thing (by its place in the basket) out of it. */
  groceryAsk: { pay: true } | { remove: number } | null;
  /** A bag of groceries in the left hand (what's in it), or null: it can't go in the inventory, only be put down. */
  groceryBag: ItemKind[] | null;
  /** Restaurant food from the save, still to be handed back to whoever runs the food (Food). */
  foodRestore: import("./config").SavedPack[] | null;
  /** On an upper floor of an apartment building (its floor's height): the ground is that floor. */
  level: { building: string; floor: number; y: number } | null;
  /** In an apartment building's elevator car (riding, or standing in it). */
  inCar: boolean;
  /** While in a car: its building and the car's height (world) this frame — sent with the pose, so the others can
   *  draw this player standing in their own copy of the car rather than a little behind or ahead of it. */
  carRide: { b: string; y: number } | null;
  /** The height (world) of a building's car as this player sees it now (null: not known here). */
  carYOf: ((b: string) => number | null) | null;
  /** The elevator's buttons open: that car (its floor, way, the floors asked for). */
  liftView: { b: string; floor: number; dir: number; stops: number[]; /** Bell Mall: its floors (1 and 2). */ floors?: number[] } | null;
  /** Elevator calls and presses keyed by building (Bell Mall's: "mall:…"), handed to the shared LiftSystem. */
  liftCalls: { b: string; floor: number }[];
  /** The shared elevators (set by Apartments, which runs them): Bell Mall reads its car here. */
  liftSystem: import("./liftRiders").LiftSystem | null;
  /** Where this player is about a Bell Mall elevator (sent instead of the apartments' report while in a mall). */
  mallMe: LiftPeer | null;
  /** Floors pressed on those buttons, for the elevator to take. */
  liftPress: number[];
  /** While riding: the building and the floors to draw (those the car is passing). */
  liftShown: { b: string; floors: number[]; screen?: number } | null;
  /** The elevator's doorway where you are while its doors are shut (in the room's frame): the camera treats it as
   *  wall, from inside the car and from the hallway or lobby. */
  liftShut: { x: number; z: number; hx: number } | null;
  /** The elevator's doorway while its doors are open at your floor (world; n points out of the car). */
  liftLook: { b: string; x: number; z: number; nx: number; nz: number } | null;
  /** The room of an apartment floor you're in ("hall" / "main" / "bed" / "bath", "car" in the elevator), for lights
   * without shadows (LightPool lights only that room's). */
  lightRoom: string | null;
  /** The garage (its building's key) you're in — the ramp or the hall — and whether you're under the street. */
  garage: { key: string; under: boolean } | null;
  /** The garages' boom gates' arms while down (cars stop against them). */
  /** The lowered gate arms (y: the ground under each arm). */
  gateBoxes: (SolidBox & { y: number })[];
  /** Whether your car wants a gate up (garage key), for the room (presence `gate`). */
  gateReq: string | null;
  /** Other players' gate requests (garage keys). */
  gatePeers: string[];
  /** While a hinged apartment door is being opened: the room beyond (lit from the start of the move), the doorway's
   *  face on its side and its normal into it (world), how open the door is (0..1), and whether a glow comes through it
   *  onto the dark room's floor (gx, gz: the doorway's face on that side; y the floor). */
  /** The room being left through a door: its lights stay on (on its side of the doorway) until the door has shut
   * (`until`, performance.now() ms). */
  lightKeep: { room: string; cut: { x: number; z: number; nx: number; nz: number } | null; until: number } | null;
  lightPeek: { room: string; x: number; z: number; nx: number; nz: number; open: number; glow: number; gx: number; gz: number; y: number } | null;
  /** A door swinging shut on its own after a move that let light through it (DoorGlow keeps drawing it). */
  glowPeek: GameState["lightPeek"];
  /** The store basket you carry, as it shows (what's in it and where), for the others in a room. */
  basketShown?: { kind: string; x: number; y: number; z: number; rot: number }[] | null;
  /** In a room: what the room keeps for floors whose players aren't here (see platform/roomWorld). */
  roomKept?: { apts: import("./aptShare").AptDoc[]; homes: AptClaim[] } | null;
  /** In a room: keeps apartment kitchens (the documents aptShare publishes). */
  aptPersist?: ((docs: import("./aptShare").AptDoc[]) => void) | null;
  /** The street's people going into apartment buildings and coming out (set by the apartments). */
  liftBridge: import("./liftRiders").LiftBridge | null;
  /** Another player's apartment you're in (its kitchen and fridge, shared; your own hands). */
  aptHere: { key: string; kitchen: import("./kitchen").Kitchen; fridge: string[] } | null;
  /** Seated somewhere that isn't a park bench or a restaurant chair (an apartment's couch, dining chair or desk):
   * where take-out food can be set down (world; the hands' spots are the point ± the sideways step). */
  seatSurface: { x: number; y: number; z: number; yaw: number; lx: number; lz: number } | null;
  /** Door uses by the grocery's shoppers (their doors swing like everyone's). */
  extraDoorUses: import("./doors").DoorUse[];
  /** Some other panel that needs the mouse (a reception desk, an elevator's buttons…), by name. */
  uiLock: string | null;
  /** Handing things to other players (multiplayer/HandOver): who Q would offer the right hand's thing to now, my
   *  open offer, offers to me (cards), my answer to one, and the hand-over move itself. */
  giveTarget: string | null;
  giveOut: { id: string; to: string; item: string; key?: string | null; at: number } | null;
  giveIn: { id: string; from: string; item: string; key: string | null; name: string }[];
  giveAnswer: { id: string; yes: boolean } | null;
  handOver: { role: "give" | "take"; id: string; peer: string; item: string; key: string | null; start: number; done: boolean } | null;
  /** Other players' usernames by peer (RoomScene). */
  peerNames: Map<string, string>;
  /** Things tapped in the desk's panel, moved one at a time (DeskStorage): an inventory slot onto it, or a kind off it. */
  deskQueue: ({ put: number } | { take: ItemKind })[];
  /** The camera held on one view (world: where it is, what it looks at), e.g. the shower while showering. */
  /** Climbing an apartment building's roof ladder (up or down), since t0. */
  ladder: { dir: "up" | "down"; t0: number; building: string } | null;
  /** The ladder's E is showing (nothing else here takes E). */
  ladderPrompt: boolean;
  /** In an elevator's car: no jumping there. */
  noJump: boolean;
  /** In deep water (the river): swimming — set by Player each frame; energy runs down twice as fast. */
  swimming?: boolean;
  /** How far the body stands above state.pos this frame (shoe soles, heels: Player's footFix), for things posed
   * against the body in the world (the busking guitar). */
  bodyLift?: number;
  camLock: { pos: [number, number, number]; at: [number, number, number]; /** Put there at once (no easing). */ snap?: boolean; /** A field of view while held. */ fov?: number; /** Whose it is (only they let go of it). */ by?: string } | null;
  /** A kitchen panel's answer: a thing to take from the counter, or the cans to cook. */
  kitchenAsk: { rack?: import("./pantry").WareKind; cans?: import("./pantry").CanKind[]; burner?: number; /** Put away the new plates and cups from the bag. */ stow?: boolean } | null;
  /** Eating a home-cooked meal at the table (the fork to the mouth): when it started, how long. */
  meal: { at: number; T: number; bites?: number; left?: [number, number, number] } | null;
  /** Q pressed (for the kitchen, which looks at it after the food and inventory have). */
  kitchenQ: boolean;
  /** Things on their way into the fridge (one at a time, by hand): the name, and the grocery bag's kind if from the bag. */
  fridgeLoad: { name: string; bag: ItemKind | null }[];
  keys: Set<string>;
  jumpQueued: boolean;
  simulationTime: number;
  accident: Accident | null;
  incidents: RoadIncident[];
  scooter: ScooterState;
  bench: { seat: number; phase: "sit" | "seated" | "stand"; startedAt: number; origin: THREE.Vector3; originYaw: number } | null;
  seatOccupants: Map<number, string>;
  interactQueued: boolean;
  /** A hoodie's hood: up over the head or not, and the pull (E with nothing else to do) while it's moving. */
  hoodUp: boolean; hoodMove: { t0: number; up: boolean; at: number } | null;
  /** Bell Mall: a bag being put on (or taken off) by the right hand; when a suitcase was taken hold of (sim s). */
  bagMove: { t0: number; on: boolean; id: string } | null; caseT0: number;
  /** At the salon: the haircut being tried (shown on the body until Done or the panel closes). */
  hairPreview: import("./hair").Hair | null;
  avatar: AvatarRig;
  /** The character's colour (from the account's gender; white for guests). */
  bodyColor: string;
  /** The player's gender (from the account; null for guests). */
  gender: "female" | "male" | null;
  /** The signed-in account (null for guests): the phone's Messages app chats with its friends. */
  account: import("@/platform/account").Account | null;
  /** The room's code while playing in one (null in a city of your own): race invitations name it. */
  roomCode: string | null;
  /** The phone drawn over the whole screen (its ⤢ button, or a chat opened in Messages). */
  phoneFull: boolean;
  /** The friend whose chat is open in the phone's Messages (null: the list). */
  phoneChat: string | null;
  /** A place the Map app opens on, picked (a location sent in a chat): its id in mapPlaces. */
  mapFocus: string | null;
  /** Where the moon is in the sky (a unit vector from the viewer), kept by Sky. */
  moonDir: THREE.Vector3;
  /** Talking to the moon: her face in the sky (mood, blush 0..1) and until when it shows. */
  moonFace: { mood: import("./moon").Mood; blush: number; until: number } | null;
  others: OtherBody[];
  /** Other players' parked scooters: solid, but only their owners can move them. */
  otherBikes: OtherBike[];
  /** Parked room bikes nobody controls: solid until someone walks up and takes one. */
  parkedBikes: OtherBike[];
  /** Motorcycles parked by their owners (yours not in use, and in a room everyone's): solid like the rest. */
  ownBikes: OtherBike[];
  /** In a room, each other player's parked motorcycles (presence `obk`). */
  remoteOwnBikes: Map<string, ParkedBike[]>;
  /** Crashes into other players and their bikes, waiting for the room code to send them. */
  impacts: Impact[];
  vehicles: VehicleSolid[];
  /** Bike shoves on vehicles this frame, by vehicle index: a world-space velocity Traffic applies. */
  vehiclePushes: Map<number, [number, number]>;
  /** Crashes into traffic: the change of velocity (m/s) and turn (rad/s) a vehicle gets (Traffic applies them). */
  vehicleImpulses: { index: number; vx: number; vz: number; spin: number }[];
  /** Restaurant rooms visited (furniture where it was left), by building. */
  rooms: Map<string, Room>;
  interior: Interior | null;
  seat: { room: string; plan: SitPlan; phase: "sit" | "seated" | "stand"; startedAt: number } | null;
  script: Script | null;
  standQueued: boolean;
  /** Sitting (or on the way to sitting) on a venue's seat (VenueSeats), and a request to get up from it now. */
  venueSeat: { key: string; x: number; z: number; ax: number; az: number } | null;
  /** This player's hospital visit: asked for treatment (server ms), the round's start (server ms; null: waiting),
   * where they were when it started (the hospital's frame), what was paid, their health on the bed. */
  hospital: { key: string; req: number; start: number | null; spot: [number, number] | null; paid: number; h0?: number } | null;
  /** Others in the room at the hospital (from presence). */
  hospitalPeers: { id: string; key: string; req: number; start: number | null; spot: [number, number] | null }[];
  /** A gym workout under way (gym.ts: which gym, when it started in server ms), and everyone else's in the room. */
  workout: { key: string; start: number; slot: number; tie: number } | null;
  gymPeers: { id: string; key: string; start: number; slot: number; tie: number }[];
  /** The gym's treadmill decks as floor (stepped onto), while near the gym. */
  gymGround: ((x: number, z: number) => number | null) | null;
  /** Players working out here (their machines' spots): solid, nobody walks through them. */
  gymBodies: { x: number; z: number; r: number }[];
  /** Threads (the clothes store, threads.ts / Threads.tsx): the cart this player pushes (room frame, its pieces and,
   * once paid, the bags in it), a piece being picked, a fitting room being used, the clerk bagging, the checkout
   * panel, and what the panels ask for. */
  thr: {
    /** `held`: pushed (both hands on the handle); otherwise it stands where it was let go of (Q). */
    cart: { x: number; z: number; yaw: number; v: number; items: number[]; bags: number[][]; held: boolean } | null;
    /** Taking a cart off the line: walking to its handle from `from`, the hands on, pulling it back out. */
    take: { t0: number; from: [number, number, number] } | null;
    /** Going back to a cart that was let go of: walking to its handle from `from`, the hands on. */
    regrip: { t0: number; from: [number, number, number] } | null;
    /** Pieces carried in the hands while the cart stands (taken off the racks on foot, laid in the cart with E). */
    carry: { left: number | null; right: number | null };
    /** Picking a piece: into the cart (pushing it) or into the hand (on foot, `foot`), from where you stand. */
    pick: { n: number; slot: number; hand: "left" | "right"; t0: number; laid?: boolean; foot?: [number, number, number] } | null;
    /** Laying a carried piece in the standing cart. */
    lay: { hand: "left" | "right"; t0: number; at: [number, number, number] } | null;
    /** A fitting room: going in along `path` (the cart first backed off the spot in front of it, `back`), inside
     * (the body turned `spin` by finger or mouse), coming out. */
    fit: { room: number; phase: "back" | "in" | "inside" | "out"; t0: number; saved: number[]; path: [number, number][]; back?: { from: [number, number]; to: [number, number]; d: number }; spin: number; worn?: { left?: number; right?: number } } | null;
    /** Paying: from t0, the cart rolled up from `cartFrom` over `park` s, then the pieces (`order`, last in first)
     * handed over and bagged (`bags`), the bags put in the cart. */
    pay: { t0: number; order: number[]; bags: number[][]; cartFrom: [number, number, number]; park: number } | null;
    /** Leaving with the cart: `legs` (computed at the start, room frame) played from t0: walking to the cart, pushing
     * it back into the line, taking the bags out, walking to the door. */
    exit: { t0: number; legs: { kind: "walk" | "grab" | "push" | "nest" | "bags"; d: number; from: [number, number, number]; to: [number, number, number] }[] } | null;
    checkout: boolean;
    ask: { remove?: number; drop?: "left" | "right"; pay?: true; tryOn?: number; leaveFit?: true } | null;
    /** Q pressed while pushing (taken before anything else's Q): let go of the cart. */
    letGo: boolean;
  };
  /** Solid boxes in a venue room besides its fixtures (world): Threads' parked carts and a cart let go of. */
  thrBoxes: SolidBox[];
  /** Bell Mall floor 2's carts (by the upstairs room's key; room frame), with what's in each — `paid` once bought. */
  mallCarts: Record<string, { x: number; z: number; yaw: number; v: number; w: number; items: { id: string; paid: boolean }[] }[]>;
  /** Pushing one of them: taking hold (`take`), pushing, or laying a thing from the display in it (`put`, `slot`);
   * `hand` is where the right hand holds that thing (room frame) while it's carried over. */
  mallPush: { key: string; i: number; t0: number; phase: "take" | "push" | "put"; from: [number, number, number]; slot: number; hand: [number, number, number] | null } | null;
  /** Parked carts on floor 2 (world boxes; solid for the player). */
  mallBoxes: SolidBox[];
  /** Threads' shopping bags carried out of the store (the pieces in each; at most two: one a hand). */
  thrBags: number[][];
  /** Threads, third person: the shoe or glasses wall whose picker is open (one E for the whole wall), and the
   * piece chosen in it (taken like pressing E at it). */
  thrPicker: { wall: string; ns: number[] } | null; thrPickN: number | null;
  /** Other players in the room at Threads: their cart (world) and its pieces, and the fitting room they're in. */
  thrPeers: { id: string; cart: [number, number, number] | null; items: number[]; fit: number | null }[];
  /** Set when a camera lock ends: the view goes straight back behind the player (no easing). */
  camSnapBack: boolean;
  /** On an apartment building's stairs: what's underfoot there (Stairs sets it each frame; null elsewhere). */
  stairGround: ((x: number, z: number) => number) | null;
  /** On the stairs' steps: the legs reaching the feet planted tread to tread (null: the usual walk). */
  stairFeet: { hipL: number; kneeL: number; rollL: number; hipR: number; kneeR: number; rollR: number; drop: number } | null;
  /** Asleep in bed now (a room shares it); the "Get up" button pressed; in a room, how many are asleep of all. */
  asleep: boolean;
  bedGetUp: boolean;
  sleepWait: { asleep: number; total: number } | null;
  /** The body's ground velocity (Player keeps it). */
  bodyVel: { x: number; z: number } | null;
  venueSeatLeave: boolean;
  /** 0 clear .. 1 black: the fade between outside and inside. */
  fade: number;
  fadeInAt: number | null;
  /** Shown when the player can use a restaurant door, so the bike's hint stays out of the way. */
  doorPrompt: boolean;
  cash: number;
  /** Bank, levels, skills, goals, home (saved whole). */
  life: Life;
  /** Messages popping in at the top of the screen (pay, level up, goals done). */
  toasts: { id: number; title: string; body?: string; kind: "money" | "level" | "quest" | "info" | "warn" | "ticket"; at: number }[];
  /** Where the GPS is guiding the player (a job's next stop, or a place picked on the map). */
  waypoint: { x: number; z: number; label: string } | null;
  /** The phone: open or not, and which app (opened by P or the phone button, or by an ATM). */
  phone: { open: boolean; app: string | null; atm: boolean; /** Opened from another device in the inventory (a bought phone or your laptop): its slot. */ dev?: number };
  /** The job under way (not saved: it ends with the session). */
  job: ActiveJob | null;
  /** The front desk you're standing at (a place you can work at), set each frame by its scene; the job application
   *  panel open; a shift being worked (WorkShift.tsx). */
  workDesk: import("./work").WorkPlace | null;
  workApply: import("./work").WorkPlace | null;
  shift: import("./workShift").ShiftRun | null;
  /** "Start shift" pressed at the desk (the scene running the shift takes it). */
  shiftStart: boolean;
  /** Inside the player's home (its own little world below the city), and where to come back out. */
  home: { returnTo: [number, number]; returnYaw: number } | null;
  /** Busking right now: since when, and the tips so far. */
  busking: { since: number; tips: number; nextTip: number } | null;
  /** The NPCs around the player this frame (Pedestrians keeps them; Traffic and Player bump into them). */
  npcs: NpcBody[];
  /** In a multiplayer room: how the NPCs are shared with the others (null playing alone). */
  npcLink: NpcLink | null;
  /** In a multiplayer room: how the traffic is shared (null playing alone). */
  trafficLink: TrafficLink | null;
  /** In a multiplayer room: who is using which restaurant door (null playing alone). */
  doorLink: DoorLink | null;
  /** In a room: everyone's use of the apartment elevators. */
  liftLink: LiftLink | null;
  /** In a room: the grocery's shopper and everyone's checkout (null playing alone). */
  groceryLink: GroceryLink | null;
  /** Restaurant chairs other players are sitting on (or sitting down on), as `roomKey#index`. */
  takenChairs: Set<string>;
  /** Slow pushes this player's bike gave to other bikes this frame, by bike id: a world velocity (m/s). */
  bikePushes: Map<string, [number, number]>;
  /** In a multiplayer room: how orders, the restaurant staff and food are shared (null playing alone). */
  foodLink: FoodLink | null;
  /** What this player is holding in each hand, and a grab in progress. */
  hands: { left: Held | null; right: Held | null };
  /** Restaurant food leaving the right hand so a thing can come out of the inventory: into the left hand, or put
   * down on the floor at (x, z). Food.tsx sends it. */
  foodHandOff: { id: number; to: "left" } | { id: number; to: "floor"; x: number; z: number } | null;
  grab: Grab | null;
  /** Putting held food down (Q): when it started, and whether it has been let go of yet. */
  drop: { at: number; sent: boolean } | null;
  /** Setting something held down on a table or a bench (released when the hand gets there). */
  put: { pack: number; hand: "left" | "right"; at: number; target: THREE.Vector3; where: "table" | "aside"; yaw: number; sent: boolean } | null;
  /** Eating (or drinking) one item: from which pack, which item, since when (simulation time). */
  eating: { pack: number; item: string; at: number; drink: boolean } | null;
  /** A scripted movement from the food side (walking up to a bin and throwing things in). */
  foodScript: Script | null;
  /** Bellmont Motors: a model asked for at the desk (paid in full or financed), and the sale being handed over (the key
   * passed across the desk): started at simulationTime t0, in the dealership room `room`, for owned car `car`. */
  dealerAsk: { id: string; finance: boolean; trailer?: boolean } | null;
  dealerDeal: { t0: number; room: string; car: number; keyGiven: boolean } | null;
  /** Sends a request to the shared food (set by Food every frame), for things outside it (the home fridge). */
  foodSend: ((req: import("./food").FoodRequest) => void) | null;
  /** Everyone's door uses as RestaurantInteraction sees them (its clock), for customers who aren't players. */
  doorUsesNow: ((key: string, leaf: "left" | "right") => import("./doors").DoorUse[]) | null;
  /** Customers' door uses, on RestaurantInteraction's clock (so the doors swing for them too). */
  npcDoorUses: import("./doors").DoorUse[];
  /** Customers leaving with food to go, to be taken over by the street NPCs (who go and eat it on a bench). */
  npcAdopt: { x: number; z: number; yaw: number; female: boolean; holder: string; /** Off home (to an apartment building) rather than about town. */ home?: boolean }[];
  /** Running the food: a street NPC's request (`ped:<id>`), handing food over, and which street NPCs hold food. */
  foodHandle: ((by: string, req: import("./food").FoodRequest) => void) | null;
  foodTransfer: ((from: string, to: string) => void) | null;
  pedHolders: Set<string>;
  /** The shared food as last seen (every player), and how old that view is (s). */
  foodView: (() => { packs: import("./food").FoodPack[]; age: number }) | null;
  dropQueued: boolean;
  /** The DRINK button (F): drink the bottle or can in hand. */
  drinkQueued: boolean;
  /** Restaurant staff standing or walking about (world), solid to players. */
  staffBodies: { x: number; z: number; r: number }[];
  /** The apartment buildings' residents near you (by the elevator, in it): solid, like the staff. */
  liftBodies: { x: number; z: number; r: number }[];
  foodUi: FoodUi;
  /** An order placed from the menu, waiting to be sent. */
  foodOrder: { names: string[]; mode: Mode } | null;
  /** Working a register: the order typed in for the customer (Send order), waiting to be sent. */
  workTake: { names: string[]; mode: Mode } | null;
  /** Working Fresh Market's till: the basket being checked out (item kinds), which have been put in the bag (in the
   * order they went in), and Done pressed. ScanPanel draws it; Grocery moves the arm and hands the bag over. */
  groceryScan: { items: string[]; bagged: number[]; done: boolean } | null;
  /** Other players' bodies in a room, by their id (to put food they hold in their hands). */
  remoteRigs: Map<string, BodyRig>;
  /** Riding behind another player on their bike (rooms): whose, getting on / seated / getting off, since when, from
   * which side, and where E was pressed (vehicles/Pillion.tsx). */
  /** The cars you own as they are now (one per life.cars entry, kept in step by vehicles/Car.tsx). */
  cars: CarRun[];
  /** Which of them you're in (or getting into / out of): its index, else null. */
  inAuto: number | null;
  /** Valleystop's chronometer (lapChrono.ts), while it shows. */
  lap: import("./lapChrono").Lap | null;
  /** A Go Karts Club race going on here (kartState.ts), and the race karts others' vehicles can hit. */
  kartRace: import("./kartState").KartRaceRun | null;
  /** Being moved into a race (RaceWarp): when the fade began (simulationTime), the server time you're moved (sent
   *  to others as presence `warp`), your grid slot (null: not racing — only your vehicle is moved off the track), what else moves while it's black
   *  (`apply`), and whether you've been put in the kart yet. */
  raceWarp?: { t0: number; at: number; slot: number | null; seated: boolean; apply?: (() => void) | null } | null;
  /** A white flash out of somewhere and into somewhere else (server ms T is the move; a: where from, b: where to —
   * set once moved). Also what presence `warp` sends (the race's fade uses raceWarp.at). */
  warpFlash?: { T: number; a: [number, number, number] | null; b: [number, number, number] | null } | null;
  raceKarts: import("./kartState").RaceKartSolid[];
  /** Knocks given to race karts by a car this frame (Car.tsx → KartRace). */
  kartImpulses: { key: string; vx: number; vz: number }[];
  /** The Go Karts Club's cabins' panels (ticket office, paint shop) while open. */
  kartPanel: "tickets" | "paint" | null;
  /** The racing circuit's daily race going on here (circuitRuntime.ts), and its cabins' panels while open. */
  circuitRace: import("./circuitRuntime").CircuitRun | null;
  circuitPanel: "tickets" | "paint" | null;
  /** Other players' Go Karts Club bookings and race entries (rooms, presence `kart`). */
  /** Other players' Go Karts Club bookings (presence `kbook`: race ids, `rent` when they rented the track; `seen`
   * keeps every race they were booked for until it's over, since each clears its booking as its race starts) and,
   * racing, how far they've gone and their finish time (presence `krun`). */
  kartPeers: Map<string, { name: string; booked: { id: string; rent: boolean; code?: string }[]; seen: Record<string, boolean>; run: { id: string; dist: number; fin: number | null } | null }>;
  /** Pressed for the car (Enter: engine, P: Park, L: lock with the key in hand), taken by Car.tsx. */
  carEngineQueued: boolean; carParkQueued: boolean; carLockQueued: boolean;
  /** The horn is held down (H, or the dashboard's horn button): it sounds while a vehicle with one is driven (horn.ts). */
  hornHeld: boolean;
  /** The gear selector: steps asked for (R key −1 up, F key +1 down), or a place swiped to (0 P … 3 D). */
  carGearStep: number; carGearTo: number | null;
  /** Where you'd stand outside the car you're in (a save made in a car puts you there). */
  carOut: [number, number, number] | null;
  /** The engine sign has been seen and Enter pressed once (then it never shows again; localStorage). */
  carHintDone: boolean;
  /** At a car's boot (vehicles/Trunk.ts): which car, opening / open (its panel up) / closing, since when, where
   * you started from. */
  trunk: { car: string; phase: "open" | "held" | "close"; t0: number; from: [number, number]; yaw0: number; shut: boolean } | null;
  /** That boot as its panel shows it: what's in it, whether it's yours, whether it's a pickup's bed. */
  trunkView: { items: import("./vehicles/trunkThings").TrunkThing[]; mine: boolean; bed: boolean } | null;
  /** Traffic's car models as drawn here (vehicle index → group), for placing riders in a pickup's bed. */
  trafficModels: (THREE.Object3D | null)[];
  /** Your requests to change others' boots (rooms: presence `trunkOps`). */
  trunkOps: import("./vehicles/Trunk").TrunkOp[];
  /** Things to move by hand, queued by the boot's panel: into the boot (out of an inventory slot) or out of it. */
  trunkLoad: { kind: import("./vehicles/trunkThings").TrunkThing; dir: "in" | "out" }[];
  /** The thing in the right hand on its way in or out of the boot (drawn there). */
  trunkHand: import("./vehicles/trunkThings").TrunkThing | null;
  /** Pickups' open beds you can stand in (yours, others' and traffic's), kept by whoever moves each, by key. */
  carBeds: Map<string, CarBed>;
  /** The bed you're standing or riding in (its key), else null; the one you're over (in it, or jumping in or out). */
  bedKey: string | null; bedOver: string | null;
  /** The cars where traffic should see them (three points along each): parked ones are obstacles, moving ones followed. */
  /** Points along every car's outline for traffic; `cx`/`cz` its middle and `across` how far it reaches either side of it (for going round it). */
  /** Walking into a car this frame (Player): which of carBoxes, the push's direction (unit) and whether running. */
  carPush: { box: number; x: number; z: number; run: boolean; at: number } | null;
  carSpots: { key: string; x: number; z: number; speed: number; cx?: number; cz?: number; across?: number }[];
  /** Every car's footprint (solid to people on foot). */
  carBoxes: import("./config").SolidBox[];
  pillion: { peer: string; phase: "on" | "seated" | "off"; at: number; side: number; origin: THREE.Vector3; yaw: number; since: number } | null;
  /** Other players' bikes as drawn here (RoomScene): the bike's group, whether they ride it, their body, and who (a
   * peer id) sits behind them. */
  /** Other players' cars in a room (vehicles/Car.tsx carsWire rows), by player. */
  remoteCars: Map<string, import("./vehicles/Car").CarWire[]>;
  /** Other players' cars as drawn here (`peer|index` → the car's figure frame), for placing their bodies in them. */
  remoteCarFrames: Map<string, THREE.Object3D>;
  remoteBikes: Map<string, { obj: THREE.Object3D; model: string; riding: boolean; rider: BodyRig; passenger: string | null; down: boolean; speed: number; askOff: number | null }>;
  /** Who rides behind this player (a peer id), and when they asked this player to stop (so the rider waits for them
   * to get off first). */
  myPassenger: string | null;
  /** When this rider asked their passenger to get off (Date.now ms), until they have. */
  pillionOffAt: number | null;
  /** This tab's peer id in the room (null alone). */
  myPeer: string | null;
  /** Your account in a room (null alone): keys you put down or hand over carry it (life.ts worldKey). */
  myUid: string | null;
  /** Rooms: the bike each player brought (their account → life.bikeId), so riding a room bike takes its key. */
  bikeIds: Map<string, string>;
  /** Rooms: your cars lent to whoever holds their key (car index → their peer), and the last place each was seen. */
  lent: Map<number, { peer: string; row: import("./vehicles/Car").CarWire | null }>;
  /** Rooms: sending and asking for money (multiplayer/RoomMoney; the Bank app). null outside rooms. */
  roomMoney: RoomMoney | null;
};

/** The room's people and your transfers with them; send/request/answer resolve to an error message or null. */
export type RoomMoney = {
  uid: string;
  members: { uid: string; name: string; photo: string | null }[];
  online: Set<string>;
  list: import("@/platform/transfers").Transfer[];
  send: (to: string, cents: number) => Promise<string | null>;
  request: (to: string, cents: number) => Promise<string | null>;
  answer: (id: string, accept: boolean) => Promise<string | null>;
};

/** A thing from the grocery store in a hand. */
export type StoreHeld = { kind: ItemKind; paid: boolean; src?: number };
/** The grocery's shopper as sent around a room: who, which part of their visit and when it started (server ms),
 * where they were then (room frame x, z, yaw), what they still want (sources), and what they carry. */
export type GroceryShopperWire = { id: number; fem: boolean; stage: string; k: number; t0: number; at: [number, number, number]; wants: number[]; basket: { kind: string; x: number; y: number; z: number; rot: number }[] | null; bag: string[] | null; holding: string | null };
export type GroceryWire = { n: number; sh: GroceryShopperWire | null };
/** A player's checkout: when their basket went down on the belt (server ms), and what was in it. */
export type GroceryCheckoutWire = { t0: number; items: { kind: string; x: number; y: number; z: number; rot: number }[]; /** Paid from the hands (no basket). */ hand?: boolean };
export type GroceryLink = {
  isHost: () => boolean;
  publish: (sh: GroceryShopperWire | null) => void;
  latest: () => (GroceryWire & { from: string }) | null;
  myCheckout: (c: GroceryCheckoutWire | null) => void;
  checkouts: () => (GroceryCheckoutWire & { id: string })[];
  /** A player working this store's till (presence `gwork`): this player's, and another's (if any). */
  setWork: (w: GroceryWorkWire | null) => void;
  worker: (key: string) => (GroceryWorkWire & { id: string }) | null;
};
/** Who the worker at a till is serving (`npc:<id>`, or a player's peer id), which of their things are out of the basket,
 *  and when the bag was held out to them (server ms; 0 not yet). */
export type GroceryWorkWire = { key: string; who: string; gone: number[]; hand: number };

const guestGender = (life: unknown): "female" | "male" | null => { const g = (life as { gender?: unknown } | undefined)?.gender; return g === "female" || g === "male" ? g : null; };
export function createState(save: SaveData): GameState {
  if (save.apt) save = { ...save, apt: migrateApt(save.apt) };
  const s: GameState = {
    health: Math.max(0, Math.min(100, save.health ?? 100)),
    hunger: Math.max(0, Math.min(100, save.hunger ?? 100)),
    energy: Math.max(0, Math.min(100, save.energy ?? 100)), runningNow: false,
    thirst: Math.max(0, Math.min(100, save.thirst ?? 100)),
    deathStartedAt: save.health === 0 ? performance.now() : null,
    lastImpactAt: -Infinity,
    elapsed: save.elapsed,
    // Saved up in an apartment building: back on that floor (in the building, its room made by Apartments).
    pos: save.apt ? new THREE.Vector3(save.apt.x, floorY(Math.max(1, save.apt.floor)), save.apt.z) : new THREE.Vector3(...save.pos),
    rotY: save.apt ? save.apt.yaw : save.rotY,
    camYaw: save.camYaw,
    camOrbit: save.camYaw - save.rotY - Math.PI,
    camPitch: save.camPitch ?? 0.22,
    camDistance: 6, firstPerson: false,
    lastMouseLookAt: performance.now(),
    movingForward: false,
    stick: null, stickRun: false,
    touchLook: { fingers: 0, releasedAt: -Infinity },
    worldSeed: save.worldSeed ?? 1337,
    darkness: 0,
    weather: { kind: "clear", clouds: 0, rain: 0, fog: 0 },
    shop: null,
    deskGreet: null, workDesk: null, workApply: null, shift: null, shiftStart: false,
    inventoryOpen: false,
    heldSlot: null,
    heldTrash: null, heldTrashL: null, trashDrops: [], invNext: null,
    invAct: null,
    groundItems: [],
    groceryBasket: null, groceryAsk: null, storeHands: { left: null, right: null },
    groceryBag: null, foodRestore: null,
    extraDoorUses: [],
    level: save.apt && save.apt.floor >= 2 ? { building: save.apt.building, floor: save.apt.floor, y: floorY(save.apt.floor) } : null,
    seatSurface: null,
    inCar: false, carRide: null, carYOf: null, liftView: null, liftPress: [], liftCalls: [], liftSystem: null, mallMe: null, liftShown: null, liftShut: null, liftLook: null, lightRoom: null, garage: null, gateBoxes: [], gateReq: null, gatePeers: [], lightKeep: null, lightPeek: null, glowPeek: null, liftBridge: null, aptHere: null,
    uiLock: null, deskQueue: [], giveTarget: null, giveOut: null, giveIn: [], giveAnswer: null, handOver: null, peerNames: new Map(), fridgeLoad: [], camLock: null, ladder: null, ladderPrompt: false, noJump: false, kitchenAsk: null, meal: null, kitchenQ: false,
    keys: new Set(),
    jumpQueued: false, venueSeat: null, venueSeatLeave: false, hospital: null, hospitalPeers: [], thr: { cart: null, take: null, regrip: null, carry: { left: null, right: null }, pick: null, lay: null, fit: null, pay: null, exit: null, checkout: false, ask: null, letGo: false }, thrBags: [], thrPicker: null, thrPickN: null, thrBoxes: [], mallCarts: {}, mallPush: null, mallBoxes: [], thrPeers: [], workout: null, gymPeers: [], gymGround: null, gymBodies: [], camSnapBack: false, stairGround: null, stairFeet: null, bodyVel: null, asleep: false, bedGetUp: false, sleepWait: null,
    simulationTime: 0,
    accident: save.accident ? { phase: save.accident.phase, startedAt: -(KNOCKDOWN_SECONDS - save.accident.remaining), riseStartedAt: save.accident.phase === "rising" ? -(GET_UP_SECONDS - save.accident.remaining) : null, vehicleId: null, direction: save.accident.direction, launchSpeed: 0, seed: save.accident.seed } : null,
    incidents: [],
    interactQueued: false, hoodUp: false, hairPreview: null, hoodMove: null, bagMove: null, caseT0: -99,
    avatar: { body: [], ragdoll: [], scooter: [] },
    // (Guests stay white; their gender — for the clothes — comes from the starter outfit they chose.)
    bodyColor: "#ffffff", gender: guestGender(save.life), account: null, phoneFull: false, phoneChat: null, mapFocus: null, moonDir: new THREE.Vector3(0, 1, 0), moonFace: null,
    others: [],
    otherBikes: [],
    parkedBikes: [],
    ownBikes: [],
    remoteOwnBikes: new Map(),
    impacts: [],
    vehicles: [],
    vehiclePushes: new Map(),
    vehicleImpulses: [],
    rooms: new Map(), interior: save.apt ? { key: save.apt.floor >= 2 ? `${save.apt.building}#${save.apt.floor}` : save.apt.building, phase: "inside", startedAt: 0, from: [0, 0], fromYaw: 0, outside: save.apt.outside, outsideYaw: save.apt.outsideYaw, cameraSet: true } : null, seat: null, script: null, standQueued: false, fade: 0, fadeInAt: null, doorPrompt: false,
    cash: Math.max(0, save.cash ?? STARTING_CASH),
    life: readLife(save.life, timeInfo(save.elapsed).day),
    toasts: [], waypoint: null, phone: { open: false, app: null, atm: false }, job: null, home: null, busking: null,
    npcs: [], npcLink: null,
    trafficLink: null, doorLink: null, liftLink: null, groceryLink: null, bikePushes: new Map(), takenChairs: new Set(),
    foodLink: null, hands: { left: null, right: null }, foodHandOff: null, grab: null, drop: null, dropQueued: false, drinkQueued: false, staffBodies: [], liftBodies: [], put: null, eating: null, foodScript: null, dealerAsk: null, dealerDeal: null, foodSend: null, doorUsesNow: null, npcDoorUses: [], npcAdopt: [], foodHandle: null, foodTransfer: null, pedHolders: new Set(), foodView: null, foodUi: { open: false, key: null, kind: null, note: null }, foodOrder: null, workTake: null, groceryScan: null, remoteRigs: new Map(), pillion: null, cars: [], inAuto: null, lap: null, kartRace: null, raceKarts: [], kartImpulses: [], kartPanel: null, circuitRace: null, circuitPanel: null, kartPeers: new Map(), carEngineQueued: false, carParkQueued: false, carLockQueued: false, hornHeld: false, carGearStep: 0, carGearTo: null, carOut: null, carHintDone: false, trunk: null, trunkView: null, trunkOps: [], trafficModels: [], trunkLoad: [], trunkHand: null, carBeds: new Map(), bedKey: null, bedOver: null, carPush: null, carSpots: [], carBoxes: [], remoteCars: new Map(), remoteCarFrames: new Map(), remoteBikes: new Map(), myPassenger: null, pillionOffAt: null, myPeer: null, myUid: null, roomCode: null, lent: new Map(), bikeIds: new Map(), roomMoney: null,
    seatOccupants: new Map(save.benchSeat != null && BENCH_SEATS[save.benchSeat] ? [[save.benchSeat, "player"]] : []),
    bench: save.benchSeat != null && BENCH_SEATS[save.benchSeat] ? { seat: save.benchSeat, phase: "seated", startedAt: 0, origin: new THREE.Vector3(...save.pos), originYaw: save.rotY } : null,
    scooter: {
      id: "own",
      pos: save.scooter ? new THREE.Vector3(...save.scooter.pos) : new THREE.Vector3(save.pos[0] + 0.75, floorHeight(save.pos[0] + 0.75, save.pos[2]), save.pos[2]),
      yaw: save.scooter?.yaw ?? save.rotY, fallen: save.scooter?.fallen ?? false,
      riding: (save.scooter?.riding ?? false) && !save.scooter?.fallen && !save.accident,
      speed: 0, action: null, actionAt: 0, actionOrigin: new THREE.Vector3(...save.pos), actionSide: 1,
      fallenAt: save.scooter?.fallen ? 0 : null, interactQueued: false, promptVisible: false,
      braking: false, pushVelocity: new THREE.Vector3(), lean: 0, steering: 0, throwVelocity: new THREE.Vector3(), throwRemaining: 0, fallSide: 1, tip: 0, tipVel: 0, engine: false, park: false,
    },
  };
  // What was left lying about, and what was in the hands, as it was.
  s.groundItems = (save.ground ?? []).filter((g) => isItemKind(g.kind) || g.kind === "bottle" || g.kind === "can" || g.kind === "groceryBag").map((g, i) => ({
    id: i + 1, kind: g.kind as GameState["groundItems"][number]["kind"], x: g.x, z: g.z, ...(g.y !== undefined ? { y: g.y } : {}), yaw: g.yaw, at: 0,
    ...(g.contents ? { contents: g.contents.filter(isItemKind) } : {}),
  }));
  // (The phone is never lost: if it isn't in its slot, on the ground or on the desk, it's back in its slot.)
  if (!s.life.inventory[0] && !s.groundItems.some((g) => g.kind === "phone") && !s.life.desk.includes("phone")) s.life.inventory[0] = "phone";
  const h = save.held;
  if (h) {
    if (h.slot !== null && h.slot > 0 && s.life.inventory[h.slot]) s.heldSlot = h.slot;
    s.heldTrash = h.trash; s.heldTrashL = h.trashL ?? null;
    if (h.bag) s.groceryBag = h.bag.filter(isItemKind);
    for (const side of ["left", "right"] as const) { const k = side === "left" ? h.left : h.right; if (k && isItemKind(k)) s.storeHands[side] = { kind: k, paid: true }; }
  }
  s.foodRestore = save.food?.length ? save.food : null;
  return s;
}

/** A job in progress: where to collect, where to deliver, and when it began. */
export type ActiveJob = { id: JobId; stage: "pickup" | "deliver"; from: [number, number]; to: [number, number]; label: string; startedAt: number; metres: number;
  /** A bike delivery's order: a bag on the restaurant's counter (room key, world spot), then reached for (`at`:
   *  simulation time) and held in the left hand until delivered. */
  pick?: { key: string; kind: import("./config").RestaurantKind; x: number; z: number; yaw: number; bag: "counter" | "reach" | "held"; at: number } };

let toastId = 1;
/** Pops a message in at the top of the screen. */
/** A panel that needs the mouse is open (phone, shop counter, order menu, inventory…): the camera stays still and
 * the pointer is free. */
export function uiCaptured(s: GameState) {
  return s.phone.open || !!s.shop || s.foodUi.open || s.inventoryOpen || !!s.uiLock || !!s.groceryScan;
}
/** Panels that hold the view still too. (Not the inventory: it's only a row of slots, so fingers or a held mouse
 * still look around while it's open, as the joystick still walks.) */
export function lookCaptured(s: GameState) {
  return s.phone.open || !!s.shop || s.foodUi.open || !!s.uiLock || !!s.groceryScan;
}

/** The height of the ground under (x, z): an apartment building's floor while up there, else the street's. */
export const groundAt = (s: GameState, x: number, z: number) => (s.stairGround ? s.stairGround(x, z) : s.level ? s.level.y : (s.gymGround?.(x, z) ?? garageGround(x, z, s.pos.y) ?? floorHeight(x, z, s.pos.y)));

export function toast(state: GameState, title: string, kind: GameState["toasts"][number]["kind"] = "info", body?: string) {
  // The same notice again replaces the one showing (its time starts over); different ones stack.
  const same = state.toasts.findIndex((t) => t.title === title && t.kind === kind);
  const next = { id: same >= 0 ? state.toasts[same]!.id : toastId++, title, kind, at: performance.now(), ...(body ? { body } : {}) };
  if (same >= 0) { state.toasts[same] = next; return; }
  state.toasts.push(next);
  if (state.toasts.length > 4) state.toasts.shift();
}

/** A pickup's bed as it is this frame: where the truck is (x, z, heading yaw, ground height y), its bed in its own
 * frame (x0 front .. x1 back along it, ±hw across, the floor and the sides' top above the ground), how fast it's
 * going (world m/s) and the frame it was last seen (so stale ones go). */
export type CarBed = { x: number; z: number; yaw: number; y: number; x0: number; x1: number; hw: number; floor: number; rim: number; vx: number; vz: number; seen: number; box: SolidBox | null; traffic?: number };
/** A car as it is now (the owned car's place, plus everything that moves while it's used). */
export type CarRun = {
  model: string; pos: THREE.Vector3; yaw: number; speed: number; steer: number; spin: number;
  /** The front wheels' (and steering wheel's) drawn angle: the steering shown clearly at any speed (shownSteer). */
  show?: number;
  /** Knocked by a crash: a sideways slide (m/s) and a turn (rad/s) the tyres scrub away (Car.tsx). */
  kick?: { vx: number; vz: number; spin: number };
  /** Drifting (vehicles/drift.ts; sports cars and the buggy): the slide, whether the brake was down last frame (a
   * tap starts it), when the last tyre dust was left. */
  drift?: import("./vehicles/drift").Drift & { kick?: number }; brakeWas?: boolean; dustAt?: number;
  /** In a kart race: the brake held on past a stop is driving it backward. */
  kRev?: boolean;
  /** A kart's slide: how long it's gone straight (s; 2 ends it). */
  kStraight?: number;
  engine: boolean; park: boolean; locked: boolean; braking: boolean; accel: number;
  /** The automatic's selector (carDrive GEARS: 0 P, 1 R, 2 N, 3 D); `park` follows it. */
  gear: 0 | 1 | 2 | 3;
  /** How open each door is (0..1), in seat order: driver, front right, rear left, rear right. */
  doors: [number, number, number, number];
  /** The seat you sit in (null: not in it). */
  seat: number | null;
  /** Getting in or out: which seat, when it started, where you were. */
  act: { kind: "in" | "out" | "swim"; seat: number; at: number; origin: THREE.Vector3; yaw: number; walk: number } | null;
  /** The door someone swam out of once it sank (seat index): left open for good (saved as OwnedCar.flood). */
  flood?: number;
  /** The drawn model and its figure-frame group (set by Car.tsx), and the pose for the body in it this frame. */
  view: { built: import("./vehicles/carModel").BuiltCar; frame: THREE.Object3D; outer?: THREE.Object3D; tilt?: THREE.Object3D } | null;
  /** A pickup's car trailer (vehicles/trailer.ts), following the ball under its bed. */
  trailer?: import("./vehicles/trailer").TrailerState;
  pose: import("./vehicles/rigIK").Pose | null;
  /** The body's tilt and bounce on its springs: height, pitch (+ nose up), roll (+ left up), with their speeds. */
  susp: { h: number; hv: number; p: number; pv: number; r: number; rv: number };
  /** Lights flashed (lock/unlock) until this simulation time. */
  flashUntil: number;
  /** How far the boot's lid is up (0..1). */
  lid: number;
  /** Off the ground (flown off the top of a garage ramp too fast): its height's speed; no steering or throttle. */
  air?: boolean; vy?: number;
  /** The slope under its wheels along its length (sine, + nose up): gravity pulls it downhill by 9.8 × this. */
  grade?: number;
};
export function toSave(s: GameState): SaveData {
  const atP = elevatorP(s);
  return {
    health: s.health,
    elapsed: s.elapsed, cycle: CYCLE,
    // Saved inside a restaurant, the game comes back just outside its door.
    pos: atP ? atP.pos : s.carOut && s.inAuto !== null ? s.carOut : s.home ? [s.home.returnTo[0], 0.15, s.home.returnTo[1]] : s.interior ? [s.interior.outside[0], s.level?.building.startsWith("mall:") ? 0.15 : s.pos.y, s.interior.outside[1]] : [s.pos.x, s.pos.y, s.pos.z],
    rotY: atP ? atP.yaw : s.interior ? s.interior.outsideYaw : s.rotY,
    cash: s.cash,
    // (In a fitting room the save keeps what you came in wearing, not what you're trying on.)
    // (Other players' cars you're holding the key of aren't yours to keep: their owners save them.)
    life: { ...s.life, ...(s.thr.fit ? { wearing: s.thr.fit.saved } : {}), cars: s.life.cars.filter((c) => !c.from && !c.race) },
    hunger: Math.round(s.hunger * 100) / 100,
    energy: Math.round(s.energy * 100) / 100,
    thirst: Math.round(s.thirst * 100) / 100,
    camYaw: s.camYaw,
    camPitch: s.camPitch,
    worldSeed: s.worldSeed,
    benchSeat: s.bench?.phase === "stand" ? null : s.bench?.seat ?? null,
    apt: atP ? null : aptSave(s),
    ground: s.groundItems.map((g) => ({ kind: g.kind, x: r3(g.x), z: r3(g.z), ...(g.y !== undefined ? { y: r3(g.y) } : {}), yaw: r3(g.yaw), ...(g.contents ? { contents: g.contents } : {}) })),
    held: { slot: s.heldSlot, trash: s.heldTrash, trashL: s.heldTrashL, bag: s.groceryBag, left: s.storeHands.left?.paid ? s.storeHands.left.kind : null, right: s.storeHands.right?.paid ? s.storeHands.right.kind : null },
    food: foodSave(s),
    scooter: { pos: [s.scooter.pos.x, s.scooter.pos.y, s.scooter.pos.z], yaw: s.scooter.yaw, fallen: s.scooter.fallen, riding: s.scooter.riding },
    ...(s.accident ? { accident: { phase: s.accident.phase, remaining: Math.max(0, s.accident.phase === "rising" ? GET_UP_SECONDS - (s.simulationTime - (s.accident.riseStartedAt ?? 0)) : KNOCKDOWN_SECONDS - (s.simulationTime - s.accident.startedAt)), direction: s.accident.direction, seed: s.accident.seed } } : { accident: null }),
  };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** This player's restaurant food to go: in the hands (or set beside them on a bench), or left on the ground. */
function foodSave(s: GameState): import("./config").SavedPack[] {
  const me = s.foodLink?.me() ?? "me", packs = s.foodView?.().packs ?? [];
  const out: import("./config").SavedPack[] = [...(s.foodRestore ?? [])];
  for (const p of packs) {
    if (p.kind !== "bag" && p.kind !== "cup" && p.kind !== "big") continue;
    const mine = (p.where === "held" || p.where === "aside") && p.holder === me;
    if (!mine && !(p.where === "ground" && p.owner === me)) continue;
    const held = p.where === "held";
    out.push({ where: held ? "held" : "ground", hand: p.hand, key: p.key, kind: p.kind, bags: p.bags, cups: p.cups, items: [...p.items], ...(p.bottle ? { bottle: true } : {}),
      x: r3(held ? s.pos.x : p.gx), y: r3(held ? 0 : p.gy), z: r3(held ? s.pos.z : p.gz), yaw: r3(held ? s.rotY : p.gyaw) });
  }
  return out.slice(0, 40);
}

/** Where to come back in an apartment building (floor 2 and up), or null: on the floor (in the elevator, the floor it
 * is at or going to, out in the hallway in front of it). */
function aptSave(s: GameState): import("./config").SavedApt | null {
  if (!s.interior || s.interior.phase !== "inside") return null;
  const lvl = s.level;
  const building = lvl?.building ?? (s.inCar ? s.interior.key.split("#")[0] : undefined);
  // (Bell Mall's floor 2 is saved like its shop: just outside its door.)
  if (!building || building.startsWith("mall:")) return null;
  const outside = s.interior.outside, outsideYaw = s.interior.outsideYaw;
  if (s.inCar) {
    // In the elevator (going up, down, or waiting in it): back on the floor its screen showed, out in front of its
    // doors (the hallway; floor 1 the lobby) — never somewhere up a shaft, where the car may not be.
    const lobby = s.rooms.get(building);
    if (!lobby) return null;
    const screen = s.liftShown?.b === building && typeof s.liftShown.screen === "number" ? s.liftShown.screen : lvl?.floor ?? 1;
    const floor = Math.max(1, Math.min(15, Math.round(screen)));
    // (At P the car's way out is its back door, onto the garage: toSave puts you there — see elevatorP.)
    const f = lobby.frame, at: [number, number] = [lobby.bounds.minX + LOBBY_SHAFT / 2, lobby.bounds.minZ + LOBBY_SHAFT + 0.9];
    return { building, floor, x: f.ox + at[0] * f.c + at[1] * f.s, z: f.oz - at[0] * f.s + at[1] * f.c, yaw: f.rot, outside, outsideYaw, v: 3 };
  }
  let floor = lvl?.floor;
  if (!floor || floor < 2) return null;
  // On the roof or its ladder: back on the top floor, in front of the ladder.
  if (floor > 15 || s.ladder) {
    const room = s.rooms.get(`${building}#15`) as (import("./restaurantRoom").Room & { roofSpot?: [number, number] }) | undefined;
    if (!room?.roofSpot) return null;
    const f = room.frame, at = room.roofSpot;
    return { building, floor: 15, x: f.ox + at[0] * f.c + at[1] * f.s, z: f.oz - at[0] * f.s + at[1] * f.c, yaw: f.rot, outside, outsideYaw, v: 3 };
  }
  floor = floor as number;
  let x = s.pos.x, z = s.pos.z, yaw = s.rotY;
  if (s.seat) {
    // Sat on a chair: where one sat down from.
    const room = s.rooms.get(`${building}#${floor}`);
    if (!room) return null;
    const at = s.seat.plan.start, f = room.frame;
    x = f.ox + at[0] * f.c + at[1] * f.s; z = f.oz - at[0] * f.s + at[1] * f.c;
    yaw = f.rot + s.seat.plan.startYaw;
  }
  // (Never a place in the shaft — the car may be elsewhere when the game comes back: out in front of its doors.)
  const lobby = s.rooms.get(building);
  if (lobby) {
    const f = lobby.frame, dx = x - f.ox, dz = z - f.oz, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c;
    if (lx < lobby.bounds.minX + LOBBY_SHAFT + 0.05 && lz < lobby.bounds.minZ + LOBBY_SHAFT + 0.3) {
      const at: [number, number] = [lobby.bounds.minX + LOBBY_SHAFT / 2, lobby.bounds.minZ + LOBBY_SHAFT + 0.9];
      x = f.ox + at[0] * f.c + at[1] * f.s; z = f.oz - at[0] * f.s + at[1] * f.c; yaw = f.rot;
    }
  }
  return { building, floor, x, z, yaw, outside, outsideYaw, v: 3 };
}
/** In the elevator with its screen showing P: the garage's hall just out of its back door (a place on the ground,
 * not an apartment place), or null. */
function elevatorP(s: GameState): { pos: [number, number, number]; yaw: number } | null {
  if (!s.inCar || !s.liftShown || Math.round(s.liftShown.screen ?? 1) !== 0) return null;
  const lobby = s.rooms.get(s.liftShown.b);
  if (!lobby) return null;
  const f = lobby.frame, at: [number, number] = [lobby.bounds.minX + LOBBY_SHAFT / 2, lobby.bounds.minZ - 0.9];
  return { pos: [f.ox + at[0] * f.c + at[1] * f.s, floorY(0), f.oz - at[0] * f.s + at[1] * f.c], yaw: f.rot + Math.PI };
}
/** The elevator shaft's size (venueRoom SHAFT), for the lobby spot in front of it. */
const LOBBY_SHAFT = 2.6;

export function knockDown(state: GameState, vehicleId: number, path: RoadPath, position: [number, number], direction: [number, number], launchSpeed: number, seed: number) {
  // (Inside a car nothing on the road reaches you.)
  if (state.inAuto !== null) return false;
  const riding = state.scooter.riding ? Math.abs(state.scooter.speed) / MPH_TO_MPS : 0;
  if (state.accident || !hitByVehicle(state, performance.now(), riding ? bikeCrashDamage(riding) : undefined)) return false;
  state.keys.clear(); state.jumpQueued = false;
  if (state.bench) state.seatOccupants.delete(state.bench.seat); state.bench = null;
  state.accident = { phase: "down", startedAt: state.simulationTime, riseStartedAt: null, vehicleId, direction, launchSpeed, seed };
  state.incidents.push({ vehicleId, path: { ...path }, origin: position, startedAt: state.simulationTime, passed: false, stoodUpAt: null });
  if (state.scooter.riding || state.scooter.action === "mount") {
    state.scooter.riding = false; state.scooter.action = null; state.scooter.fallen = true;
    state.scooter.fallenAt = state.simulationTime; state.scooter.speed = 0;
    state.scooter.throwVelocity.set(direction[0] * launchSpeed, 3.2, direction[1] * launchSpeed);
    state.scooter.throwRemaining = 1.6;
    const incident = state.incidents[state.incidents.length - 1];
    if (incident) incident.scooterCrash = true;
  }
  return true;
}

/**
 * The player's own bike crashes into something at speed: the rider is thrown along `direction` (unit, ground
 * plane) like any accident, losing health, and the bike tumbles back from the impact. No vehicle is involved,
 * so traffic does not queue for it.
 */
export function crashBike(state: GameState, direction: [number, number], speed: number, seed: number, wall = false) {
  // (Riding: the usual knock up to 40 mph, more above it — all of it at 70.)
  if (state.accident || !hitByVehicle(state, performance.now(), bikeCrashDamage(Math.abs(speed) / MPH_TO_MPS))) return false;
  state.keys.clear(); state.jumpQueued = false;
  // (Into a wall or a building the rider can't fly on through it: they're knocked back off it, slowly.)
  const launchSpeed = wall ? Math.min(2.2, Math.abs(speed) * 0.1) : Math.min(THROW_LAUNCH_MAX, Math.abs(speed) * 0.55);
  if (wall) direction = [-direction[0], -direction[1]];
  state.accident = { phase: "down", startedAt: state.simulationTime, riseStartedAt: null, vehicleId: null, direction, launchSpeed, seed };
  const bike = state.scooter;
  if (bike.riding || bike.action === "mount") {
    bike.riding = false; bike.action = null; bike.fallen = true;
    bike.fallenAt = state.simulationTime; bike.speed = 0;
    // (Thrown back from what it hit, harder the faster it went; it tumbles from there — Scooter.)
    const back = 1.6 + Math.abs(speed) * 0.12;
    const away = wall ? -1 : 1; // (direction already points back off the wall)
    bike.throwVelocity.set(-direction[0] * back * away, 2.2 + Math.abs(speed) * 0.06, -direction[1] * back * away);
    bike.throwRemaining = 1.2;
  }
  return true;
}

/** Knocked down by another player's crash (they hit this player at speed, or this player hit them). */
export function knockedByPlayer(state: GameState, direction: [number, number], speed: number, seed: number) {
  return crashBike(state, direction, speed, seed);
}

export function hitByVehicle(state: GameState, now: number, damage?: number) {
  if (state.health === 0 || now - state.lastImpactAt < 1000) return false;
  state.health = healthAfterImpact(state.health, damage);
  state.lastImpactAt = now;
  if (state.health === 0) {
    state.deathStartedAt = now;
    state.keys.clear();
    state.jumpQueued = false;
  }
  return true;
}

/** Where a bike nobody here controls is parked in this player's simulation: far away, so nothing touches it. */
const NO_BIKE = 100_000;

/** Lets go of the controlled bike (a room bike becomes someone else's to take). */
export function dropScooter(state: GameState) {
  const bike = state.scooter;
  Object.assign(bike, { id: null, riding: false, action: null, speed: 0, engine: false, park: false, fallen: false, fallenAt: null, tip: 0, tipVel: 0, throwRemaining: 0, lean: 0, steering: 0, braking: false, promptVisible: false });
  bike.pos.set(NO_BIKE, 0, NO_BIKE);
  bike.pushVelocity.set(0, 0, 0); bike.throwVelocity.set(0, 0, 0);
}

/** Takes control of a parked bike. */
export function takeScooter(state: GameState, id: string, at: { pos: [number, number, number]; yaw: number; fallen: boolean; fallSide: 1 | -1 }) {
  dropScooter(state);
  const bike = state.scooter;
  bike.id = id;
  bike.pos.set(...at.pos);
  bike.yaw = at.yaw; bike.fallen = at.fallen; bike.fallSide = at.fallSide;
  bike.fallenAt = at.fallen ? state.simulationTime - 60 : null;
}
