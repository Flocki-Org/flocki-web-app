import { mount, flushPromises } from "@vue/test-utils";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import FlowToast from "../FlowToast.vue";
import PeopleFlows from "../PeopleFlows.vue";
import { taskOwner, type Card } from "@/api/peopleFlows";

const route = vi.hoisted(() => ({
  name: "my-tasks",
  params: {} as { flowId?: string },
  query: {},
  fullPath: "/people/my-tasks",
}));
vi.mock("vue-router", () => ({
  useRoute: () => route,
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}));
vi.mock("@/accessSession", () => ({
  accessIdentity: { value: { user: { id: 1 } }, __v_isRef: true },
  hasPermission: (key: string) => key !== "people_flows.manage",
}));
vi.mock("@/imageUtils", () => ({ getPersonImageUrl: () => "" }));
vi.mock("@/components/CachedImage.vue", () => ({
  default: { template: "<img />" },
}));

const card: Card = {
  id: 7,
  flow: 2,
  step: 3,
  person: 5,
  name: "Jo Jones",
  ownerKey: "group:8",
  ownerName: "Care",
  version: 4,
  credits: [],
  entered: "2026-10-01",
  status: "active",
};
const instructions =
  "Phone first.\n" + "Arrange a visit. ".repeat(45) + "Confirm the time.";
const flow = {
  id: 2,
  name: "Follow up",
  revision: 1,
  state: "published",
  options: {},
  steps: [{ id: 3, name: "Call", instructions, audience: [] }],
};
const first = {
  id: 1,
  author: "Ali",
  at: "2026-09-12T08:00:00Z",
  step: "Call",
  body: "Left voicemail",
};
async function render(
  board = false,
  writable = true,
  open = true,
  steps = flow.steps,
) {
  route.name = board ? "people-flows" : "my-tasks";
  route.params = board ? { flowId: "2" } : {};
  const get = vi.fn(async (url: string) => {
    if (url === "/people-flows") return { data: [{ ...flow, steps }] };
    if (url === "/my-tasks") return { data: { flows: [{ ...flow, steps }], flowTasks: [card], ministryTasks: [] } };
    if (url.endsWith("/board"))
      return {
        data: { revision: 1, columns: [{ step: 3, count: 1, cards: [card] }] },
      };
    if (url === "/people-flow-enrolments/7/comments")
      return { data: { version: 4, items: [first], writable, more: false } };
    throw Error(url);
  });
  const post = vi
    .fn()
    .mockResolvedValue({ data: { ...first, id: 2, body: "Visit arranged" } });
  const wrapper = mount(PeopleFlows, {
    global: { provide: { axios: { get, post } }, stubs: { RouterLink: true } },
  });
  await flushPromises();
  if (open)
    await wrapper.get(board ? ".card .identity" : ".taskItem").trigger("click");
  await flushPromises();
  return { wrapper, post };
}

describe("People Flow task details", () => {
  const original = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  beforeEach(() => {
    HTMLDialogElement.prototype.close ??= () => {};
    HTMLDialogElement.prototype.showModal ??= () => {};
  });
  afterEach(() => {
    if (!originalClose)
      Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    if (!original)
      Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    localStorage.clear();
    vi.restoreAllMocks();
  });
  it("auto-dismisses success but leaves warnings visible", async () => {
    vi.useFakeTimers();
    try {
      for (const warning of [true, false]) {
        const wrapper = mount(FlowToast, {
          props: { message: "Saved", warning },
        });
        await vi.advanceTimersByTimeAsync(6100);
        expect(!!wrapper.emitted("dismiss")).toBe(!warning);
        wrapper.unmount();
      }
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps the CTA short and reports the destination only after saving", async () => {
    const next = { ...flow.steps[0], id: 4, name: "Schedule a welcome visit" };
    const { wrapper, post } = await render(false, true, false, [
      ...flow.steps,
      next,
    ]);
    const button = wrapper.get(".taskItem .primary");
    expect(button.text()).toBe("Complete task");
    await button.trigger("click");
    expect(wrapper.get("dialog").text()).toContain(next.name);
    expect(document.querySelector(".flowToast")).toBeNull();
    post.mockResolvedValueOnce({ data: { warning: true } });
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(post).toHaveBeenCalledWith(
      "/people-flow-enrolments/7/transitions",
      expect.objectContaining({ operation: "advance" }),
    );
    const toast = document.querySelector(".flowToast")!;
    expect(toast.textContent).toContain(
      "Jo Jones moved to “Schedule a welcome visit” in Follow up",
    );
    expect(toast.textContent).toContain("No eligible recipient");
    toast.querySelector("button")!.click();
    await flushPromises();
    expect(document.querySelector(".flowToast")).toBeNull();
    wrapper.unmount();
  });
  it("protects drafts and confirms a final task from the open dialog", async () => {
    const { wrapper, post } = await render();
    const complete = wrapper.get("footer button");
    await wrapper.get("textarea").setValue("Unsaved");
    expect(complete.attributes("disabled")).toBeDefined();
    await wrapper.get("textarea").setValue("");
    await complete.trigger("click");
    expect(wrapper.get("dialog .primary").text()).toBe("Complete flow");
    await wrapper.get("dialog[aria-label] form").trigger("submit");
    await flushPromises();
    expect(post).toHaveBeenCalledWith(
      "/people-flow-enrolments/7/transitions",
      expect.objectContaining({ operation: "complete" }),
    );
    expect(document.querySelector(".flowToast")?.textContent).toContain(
      "Flow completed. Follow up for Jo Jones",
    );
    wrapper.unmount();
  });
  it("reports a failed transition without claiming success", async () => {
    const { wrapper, post } = await render(true, true, false);
    post.mockRejectedValueOnce({
      response: { status: 409, data: { detail: "Already moved." } },
    });
    await wrapper.get(".advance").trigger("click");
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(
      document.querySelector(".flowToast [role=alert]")?.textContent,
    ).toContain("Already moved.");
    expect(document.querySelector(".flowToast [role=status]")).toBeNull();
    wrapper.unmount();
  });
  it("keeps the shared-task confirmation separate from opening a card", async () => {
    const { wrapper, post } = await render(true, true, false);
    await wrapper.get(".advance").trigger("click");
    expect(wrapper.get("dialog").text()).toContain("Check with the others");
    expect(wrapper.find("dialog textarea").exists()).toBe(false);
    expect(post).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it("keeps compact drag separate from a tap", async () => {
    const { wrapper, post } = await render(true, true, false);
    await wrapper.get(".modes button").trigger("click");
    await wrapper.get(".card").trigger("dragstart");
    expect(wrapper.find(".destination").exists()).toBe(true);
    expect(wrapper.find("dialog").exists()).toBe(false);
    await wrapper.get(".card").trigger("dragend");
    await wrapper.get(".identity").trigger("click");
    await flushPromises();
    expect(wrapper.get("dialog").text()).toContain("Left voicemail");
    expect(post).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it.each([true, false])(
    "opens the complete shared task and posts newest first (board %s)",
    async (board) => {
      const { wrapper, post } = await render(board);
      const modal = wrapper.get("dialog");
      expect(modal.text()).toContain("Shared with group · Care");
      expect(modal.text()).toContain("Check with the others");
      expect(modal.get(".body").element.textContent).toBe(instructions);
      expect(modal.text()).toContain("Left voicemail");
      expect(post).not.toHaveBeenCalled();
      await modal.get("textarea").setValue(" Visit arranged ");
      await modal.get("form").trigger("submit");
      await flushPromises();
      expect(post).toHaveBeenCalledWith("/people-flow-enrolments/7/comments", {
        version: 4,
        body: "Visit arranged",
      });
      expect(modal.findAll("article .body").map((n) => n.text())).toEqual([
        "Visit arranged",
        "Left voicemail",
      ]);
      wrapper.unmount();
    },
  );
  it("keeps comments read-only for a viewer", async () => {
    const { wrapper } = await render(true, false);
    expect(wrapper.get("dialog").text()).toContain("Left voicemail");
    expect(wrapper.find("dialog textarea").exists()).toBe(false);
    wrapper.unmount();
  });
  it("keeps unsent text when the task changes", async () => {
    const { wrapper, post } = await render();
    post.mockRejectedValueOnce({ response: { status: 409 } });
    await wrapper.get("dialog textarea").setValue("Draft");
    await wrapper.get("dialog form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("dialog [role=alert]").text()).toContain("changed");
    expect(
      wrapper.get<HTMLTextAreaElement>("dialog textarea").element.value,
    ).toBe("Draft");
    wrapper.unmount();
  });
  it("distinguishes direct, other, role and unassigned tasks", () => {
    expect(taskOwner({ ...card, ownerKey: "user:1" }, 1).label).toBe(
      "Assigned to you",
    );
    expect(
      taskOwner({ ...card, ownerKey: "user:2", ownerName: "Pat" }, 1).label,
    ).toBe("Assigned to Pat");
    expect(taskOwner({ ...card, ownerKey: "group:9" }, 1)).toEqual({
      shared: true,
      label: "Shared with group · Care",
    });
    expect(
      taskOwner({ ...card, ownerKey: null, ownerName: null }, 1).label,
    ).toBe("Unassigned");
  });
});
