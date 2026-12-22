import { describe, expect, it } from "vitest";
import { GOALS, futureGoals, futureLabel, reachedGoals, todaysGoals } from "@/game/goals";
import { newLife, readLife } from "@/game/life";

describe("goals", () => {
  it("today is the next three not done; the rest wait in order", () => {
    expect(todaysGoals([])).toEqual(GOALS.slice(0, 3).map((g) => g.id));
    expect(todaysGoals(["hired", "restaurant"])).toEqual(["shift", "rent", "groceries"]);
    expect(futureGoals([], todaysGoals([]))[0]!.id).toBe(GOALS[3]!.id);
    expect(futureLabel(["a", "b"])).toBe("Getting started");
    expect(futureLabel(["a", "b", "c"])).toBe("Future tasks");
  });
  it("goals are seen from the life or marked by an event, once", () => {
    const life = newLife(1);
    expect(reachedGoals({ life, x: 0, driving: false }, [])).toHaveLength(0);
    life.hired.push("courier"); life.jobsDone = 1;
    expect(reachedGoals({ life, x: 0, driving: false }, []).map((g) => g.id)).toEqual(["hired", "shift"]);
    expect(reachedGoals({ life, x: 0, driving: false }, ["hired", "shift"], "cook").map((g) => g.id)).toEqual(["cook"]);
    // (The Metro every player starts with isn't "your first car".)
    expect(reachedGoals({ life, x: 0, driving: false }, ["hired", "shift"]).some((g) => g.id === "car")).toBe(false);
  });
  it("old saves load with no goals done and the new skills", () => {
    const life = readLife({ skills: { riding: 50, charm: 30, work: 10 } }, 3);
    expect(life.goalsDone).toEqual([]);
    expect(life.skills).toEqual({ fitness: 0, driving: 0, work: 10 });
  });
});
