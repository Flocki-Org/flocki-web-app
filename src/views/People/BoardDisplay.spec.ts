// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import PeopleFlows from "./PeopleFlows.vue";
vi.mock("vue-router", () => ({
  useRoute: () => ({
    params: { flowId: "1" },
    query: {},
    fullPath: "/people/flows/1",
  }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}));
vi.mock("@/accessSession", () => ({
  accessIdentity: { value: { user: { id: 3 } } },
  hasPermission: () => true,
}));
vi.mock("@/components/CachedImage.vue", () => ({ default: {} }));
it("remembers compact cards for this board and restores detailed actions", async () => {
  localStorage.clear();
  const flow = {
    id: 1,
    name: "Visitors",
    revision: 1,
    state: "published",
    options: {},
    steps: [{ id: 2, name: "Welcome" }],
  };
  const card = {
    id: 5,
    person: 4,
    name: "Alex Morgan",
    step: 2,
    credits: [],
    entered: new Date().toISOString(),
  };
  const board = {
    revision: 1,
    columns: [{ step: 2, count: 1, cards: [card] }],
  };
  const render = () =>
    mount(PeopleFlows, {
      global: {
        stubs: { RouterLink: { template: "<a><slot/></a>" } },
        provide: {
          axios: {
            get: async (url: string) => ({
              data: url.endsWith("/board") ? board : [flow],
            }),
          },
        },
      },
    });
  const first = render();
    expect(first.classes()).toContain("app-page");
  await flushPromises();
  expect(first.get(".advance").text()).toBe("Complete task");
  await first.get(".modes button").trigger("click");
  first.unmount();
  const restored = render();
  await flushPromises();
  expect(restored.get(".card").text()).toBe("AMAlex Morgan");
  expect(restored.get(".card").attributes("draggable")).toBe("true");
  const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
  restored.get(".identity").element.dispatchEvent(space);
  expect(space.defaultPrevented).toBe(false);
  await restored.get(".modes button:last-child").trigger("click");
  expect(restored.get(".advance").text()).toBe("Complete task");
  restored.unmount();
  localStorage.clear();
});
