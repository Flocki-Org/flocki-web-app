import { mount, flushPromises } from "@vue/test-utils";
import { expect, it, vi, afterEach } from "vitest";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import Attendance from "./Attendance.vue";
import type { Meeting } from "./attendance";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/axios", () => ({ axios: api }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.clearAllMocks();
});
const draft = {
  marks: [1, 0, 0],
  extra: [],
  room: null,
  anonymous: 0,
  first: 0,
  note: "",
};
async function setup(overrides: Partial<Meeting> = {}) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const meeting = {
    key: "12:2026-12-02",
    title: "Test study",
    date: "2026-12-02",
    groupId: 1,
    groupName: "North",
    members: [
      { id: 1, name: "One" },
      { id: 2, name: "Two" },
      { id: 3, name: "Three" },
    ],
    helpers: [],
    mode: "group",
    manage: true,
    version: 0,
    ...overrides,
  };
  api.get
    .mockResolvedValueOnce({ data: [meeting] })
    .mockResolvedValue({ data: meeting });
  api.put.mockImplementation((_url, body) =>
    Promise.resolve({
      data: { ...meeting, published: body.register, version: 1 },
    }),
  );
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/attendance", component: Attendance }],
  });
  await router.push("/attendance");
  const view = mount(RouterView, {
    global: { plugins: [router] },
    attachTo: document.body,
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  await flushPromises();
  async function click(label: string) {
    const button = view
      .findAll("button")
      .find(
        (b) =>
          b.isVisible() &&
          (b.text().includes(label) || b.attributes("aria-label") === label),
      );
    expect(button, label).toBeDefined();
    await button!.trigger("click");
    await flushPromises();
  }
  return { view, click, meeting };
}
it("completes a register with exceptions, retains the note and opens individual history", async () => {
  const { view, click } = await setup();
  await click("Take attendance");
  await view.get('[aria-label="One, Apologies"]').trigger("click");
  await view.get('[aria-label="Two, Absent"]').trigger("click");
  await click("Mark remaining");
  await view.get("textarea").setValue("Venue changed");
  await click("Review");
  const changed = vi.fn();
  window.addEventListener("flocki-navigation-count-changed", changed);
  await click("Complete attendance");
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ detail: "attendance" }));
  window.removeEventListener("flocki-navigation-count-changed", changed);
  expect(api.put).toHaveBeenCalledWith(
    "/attendance/12/2026-12-02",
    expect.objectContaining({
      memberIds: [1, 2, 3],
      action: "complete",
      register: expect.objectContaining({
        marks: [3, 2, 1],
        note: "Venue changed",
      }),
    }),
  );
  expect(view.get(".report").text()).toContain("Venue changed");
  expect(view.find("textarea").exists()).toBe(false);
  await click("← Attendance");
  await click("People");
  await click("One");
  expect(view.get("dialog").text()).toContain("Apologies");
  view.unmount();
});

it("shows one set of status labels, keeps resumed rows stable and can undo a bulk mark", async () => {
  const { view, click } = await setup({ draft });
  expect(view.findAll(".spotlight button")).toHaveLength(1);
  expect(view.find('[aria-label="Group"]').exists()).toBe(false);
  await view.get('[aria-label="Meeting status"]').setValue("Complete");
  expect(view.find(".list .item").exists()).toBe(false);
  await view.get('[aria-label="Meeting status"]').setValue("To do");
  await view.get(".list .item").trigger("click");
  await flushPromises();
  expect(view.findAll("[role=columnheader]").map((e) => e.text())).toEqual([
    "Name",
    "Present",
    "Absent",
    "Apologies",
  ]);
  expect(view.findAll("[role=rowheader]")).toHaveLength(2);
  await click("Two, Apologies");
  expect(view.findAll("[role=rowheader]")).toHaveLength(2);
  await click("Mark remaining");
  await click("Undo");
  expect(
    view.get('[aria-label="Two, Apologies"]').attributes("aria-pressed"),
  ).toBe("true");
  expect(
    view.get('[aria-label="Three, Present"]').attributes("aria-pressed"),
  ).toBe("false");
  await click("See all");
  expect(view.findAll("[role=rowheader]")).toHaveLength(3);
  await click("Meeting options");
  expect(view.get("dialog[open]").text()).toContain("Manage helpers");
  view.unmount();
});

it("keeps visitor options out of the register and replaces an anonymous guest without double counting", async () => {
  const { view, click } = await setup({
    draft: { ...draft, marks: [1, 2, 3] },
  });
  await click("Continue attendance");
  expect(view.find("#guest-total").exists()).toBe(false);
  await click("Add attendee");
  await click("Anonymous guests");
  await view.get("#guest-total").setValue(2);
  await view.get("#first-guests").setValue(3);
  expect(view.get("dialog[open] .action").attributes("disabled")).toBeDefined();
  await view.get("#first-guests").setValue(1);
  await click("Save guest count");
  await click("Add attendee");
  await click("Named visitor");
  await view.get("dialog[open] select").setValue("first");
  await view.get('[placeholder="Find or add a visitor"]').setValue("Pat Smith");
  await click("Add visitor");
  await click("Review");
  expect(view.get("dialog[open]").text()).toContain("Pat Smith");
  expect(view.get("dialog[open] .total strong").text()).toBe("3");
  await click("Complete attendance");
  expect(api.put.mock.calls[0]![1].register).toMatchObject({
    anonymous: 1,
    first: 0,
    extra: [{ name: "Pat Smith", first: true }],
  });
  view.unmount();
});

it("preserves edits made while a draft is saving and uses the acknowledged version", async () => {
  const { view, click, meeting } = await setup();
  await click("Take attendance");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let resolve!: (value: unknown) => void;
  api.put.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  await click("One, Present");
  await vi.advanceTimersByTimeAsync(1100);
  expect(view.get(".meeting-head").text()).toContain("Saving");
  await click("Two, Absent");
  await view.get("textarea").setValue("Added during save");
  resolve({ data: { ...meeting, draft, version: 1 } });
  await flushPromises();
  expect(view.get(".meeting-head").text()).toContain("Unsaved changes");
  expect(
    view.get('[aria-label="Two, Absent"]').attributes("aria-pressed"),
  ).toBe("true");
  await click("Mark remaining");
  await click("Review");
  await click("Complete attendance");
  expect(api.put.mock.calls[1]![1]).toMatchObject({
    version: 1,
    register: { marks: [1, 2, 1], note: "Added during save" },
  });
  view.unmount();
});

it("hides management actions for helpers and avoids marking filtered-out names", async () => {
  const { view, click } = await setup({
    manage: false,
    members: Array.from({ length: 16 }, (_, i) => ({
      id: i + 1,
      name: "Member " + i,
    })),
  });
  expect(view.find(".sections").exists()).toBe(false);
  await click("Take attendance");
  expect(view.find('[aria-label="Meeting options"]').exists()).toBe(false);
  await view.get('[aria-label="Find a regular"]').setValue("Member 12");
  expect(view.findAll("[role=rowheader]")).toHaveLength(1);
  expect(view.get(".bulk").text()).not.toContain("Mark remaining");
  view.unmount();
});

it("keeps guest counts inside a headcount-only total and hides named entry", async () => {
  const { view, click } = await setup({
    groupId: undefined,
    groupName: undefined,
    members: [],
    mode: "room",
  });
  await click("Take attendance");
  expect(view.find('[aria-label="Add attendee"]').exists()).toBe(false);
  await view.get("#room-total").setValue(1);
  await click("Count guests");
  await view.get("#guest-total").setValue(2);
  await click("Save guest count");
  await click("Review");
  expect(view.get("dialog[open]").text()).toContain("Check headcount");
  expect(view.get("dialog[open] .total strong").text()).toBe("—");
  await click("Check headcount");
  await view.get("#room-total").setValue(50);
  await click("Review");
  expect(view.get("dialog[open] .total strong").text()).toBe("50");
  await click("Complete attendance");
  expect(api.put.mock.calls[0]![1].register).toMatchObject({
    anonymous: 2,
    room: 50,
    extra: [],
  });
  view.unmount();
});

it("shows a known attendance subtotal rather than null for a legacy combined register", async () => {
  const { view } = await setup({
    mode: "both", published: { ...draft, marks: [1, 2, 1], anonymous: 3, room: null },
  });
  expect(view.text()).toContain("5 recorded · headcount unavailable");
  expect(view.text()).not.toContain("null attended");
  view.unmount();
});
