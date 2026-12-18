import { expect, it } from "vitest";
import { totals, remaining, streak, type Meeting } from "./attendance";
const register = {
  marks: [1, 2, 3, 0],
  extra: [
    { name: "Pat", first: true },
    { name: "Sam", personId: 1 },
  ],
  anonymous: 2,
  first: 1,
  room: 10,
  note: "",
};
it("marks only outstanding names and counts each guest once", () => {
  const marks = remaining(register.marks);
  expect(marks).toEqual([1, 2, 3, 1]);
  expect(totals(register, "group").valid).toBe(false);
  expect(totals({ ...register, marks }, "group")).toMatchObject({
    total: 6,
    first: 2,
    known: 1,
    named: 1,
    valid: true,
  });
});
it("keeps names inside the room total and rejects impossible totals", () => {
  const mixed = { ...register, marks: [] };
  expect(totals(mixed, "both").total).toBe(10);
  expect(totals({ ...mixed, room: 3 }, "both").valid).toBe(false);
});
it("breaks absence streaks for apologies and missing reports", () => {
  const rows = [2, 2, 3, 2].map((mark) => ({
    members: [{ id: 4 }],
    published: { marks: [mark] },
  })) as Meeting[];
  expect(streak(rows, 4)).toBe(2);
  expect(streak([{} as Meeting, ...rows], 4)).toBe(0);
});
