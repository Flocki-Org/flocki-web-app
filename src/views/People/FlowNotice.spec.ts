import { mount, flushPromises } from "@vue/test-utils";
import { it, expect, vi } from "vitest";
import { reactive } from "vue";
import FlowNotice from "./FlowNotice.vue";

const route = reactive({ params: { entryId: "12" } });
vi.mock("vue-router", () => ({ useRoute: () => route }));

it("shows only the delivered step and clears it when the next notice is unavailable", async () => {
  const get = vi.fn().mockResolvedValueOnce({ data: {
    person: "Alex", step: "Call", flow: "Visitors", instructions: "Arrange a visit", due: "2026-12-19",
  }}).mockRejectedValueOnce(new Error("Unavailable"));
  const wrapper = mount(FlowNotice, { global: { provide: { axios: { get } } } });
  await flushPromises();
  expect(get).toHaveBeenCalledWith("/people-flow-notices/12", expect.anything());
  expect(wrapper.text()).toContain("Alex");
  expect(wrapper.text()).toContain("Arrange a visit");
  expect(wrapper.find("a, button").exists()).toBe(false);
  route.params.entryId = "13";
  await flushPromises();
  expect(wrapper.text()).toContain("unavailable");
  expect(wrapper.text()).not.toContain("Alex");
  wrapper.unmount();
});
