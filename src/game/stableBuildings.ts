import { useMemo, useRef } from "react";
import { sameList, type Building, type City } from "./config";

/** The city's buildings that `pick` keeps, as the same array while they're the same buildings (generateCity hands
 * back the very same objects block after block), so what's worked out from them isn't redone at every block. */
export function useBuildings(city: City, pick: (b: Building) => boolean): Building[] {
  const prev = useRef<Building[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (prev.current = sameList(prev.current, city.buildings.filter(pick))), [city]);
}
