import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import PeopleFlows from "./PeopleFlows.vue";

vi.mock("vue-router", () => ({
  useRoute: () => ({ name: "my-tasks", params: {}, query: {}, fullPath: "/people/my-tasks" }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}));
vi.mock("@/accessSession", () => ({
  accessIdentity: { value: undefined },
  hasPermission: (key: string) => key.endsWith(".view"),
}));

it("shows the assigned step and deadline without granting permission to move it", async () => {
  const get = vi.fn()
    .mockResolvedValueOnce({ data: [{ id: 1, name: "Visitors", steps: [{ id: 3, name: "Phone call" }] }] })
    .mockResolvedValueOnce({ data: [{ id: 2, flow: 1, step: 3, name: "Alex", ownerKey: "group:7", ownerName: "Welcome team", due: "2020-01-01", overdue: true }] });
  const wrapper = mount(PeopleFlows, {
    global: { provide: { axios: { get } }, stubs: { RouterLink: { template: "<a><slot/></a>" } } },
  });
  await flushPromises();
  expect(get).toHaveBeenCalledWith("/people-flows/my-tasks");
  const task = wrapper.get("article");
  expect(task.text()).toContain("Alex · Phone call");
  expect(task.text()).toContain("Shared with group · Welcome team");
  expect(task.text()).toContain("Overdue");
  expect(task.text()).toContain("Visitors · Open board");
  expect(task.findAll("button").map(button => button.text())).toEqual(["Open task & comments"]);
  expect(task.find(".primary").exists()).toBe(false);
  wrapper.unmount();
});
