// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { reactive } from "vue";
import { describe, it, expect, vi } from "vitest";
import FlowEditor from "./FlowEditor.vue";
import type { Flow } from "@/api/peopleFlows";
vi.mock("vue-router", () => ({
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}));

function editor(locked = false) {
  const draft = reactive<Flow>({
    name: "Classes",
    description: "",
    locked,
    state: "draft",
    revision: 1,
    options: {
      repeat: true,
      corrections: true,
      flexible: false,
      notifyActor: false,
    },
    steps: ["Introduction", "Discussion"].map((name) => ({
      name,
      instructions: "",
      actions: [],
      audience: [],
    })),
  });
  const wrapper = mount(FlowEditor, {
    props: {
      draft,
      busy: false,
      targets: [
        { key: "group:2", name: "Welcome elders", available: true },
        { key: "role:1", name: "Elder", available: true },
      ],
    },
  });
  const click = (label: string) =>
    wrapper
      .findAll("button")
      .find((b) => b.text().trim() === label)!
      .trigger("click");
  return { wrapper, draft, click };
}
describe("Flow editor", () => {
  it("excludes security roles from task assignment even with old directory data", () => {
    const { wrapper } = editor();
    expect(wrapper.find('option[value="role:1"]').exists()).toBe(false);
    expect(wrapper.find('option[value="group:2"]').exists()).toBe(true);
  });
  it("keeps the selected step, instructions and recipients together when reordered", async () => {
    const { wrapper, draft, click } = editor();
    await wrapper.get("textarea").setValue("Arrive early");
    await click("Add notification");
    await wrapper.get("input[type=search]").setValue("elder");
    expect(wrapper.findAll(".results label")).toHaveLength(1);
    await wrapper.get(".results input").setValue(true);
    await click("Done");
    await wrapper.get('[aria-label="Move down"]').trigger("click");
    expect(draft.steps[1].instructions).toBe("Arrive early");
    expect(draft.steps[1].actions[0].targets).toEqual(["group:2"]);
    expect(wrapper.get("[aria-current]").text()).toContain("Introduction");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toHaveLength(1);
  });
  it("opens the invalid step instead of submitting a notification without recipients", async () => {
    const { wrapper, click } = editor();
    await click("Add notification");
    await wrapper.get("select").setValue("1");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.get("[role=alert]").text()).toContain("Introduction");
    expect(wrapper.find(".picker").exists()).toBe(true);
    expect(wrapper.emitted("save")).toBeUndefined();
  });
  it("protects enrolled flows while allowing instructions and notification changes", async () => {
    const { wrapper } = editor(true);
    expect(wrapper.find('[aria-label="Move up"]').exists()).toBe(false);
    expect(wrapper.get(".stage input").attributes("disabled")).toBeDefined();
    expect(wrapper.get("textarea").attributes("disabled")).toBeUndefined();
    expect(
      wrapper.get('[aria-label="Allow steps to be completed in any order"]').attributes("disabled"),
    ).toBeDefined();
    expect(
      wrapper.get('[aria-label="Notify the operator"]').attributes("disabled"),
    ).toBeUndefined();
  });
});
