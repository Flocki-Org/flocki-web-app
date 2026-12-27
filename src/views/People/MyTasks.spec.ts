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
    .mockResolvedValueOnce({ data: { flows: [{ id: 1, name: "Visitors", steps: [{ id: 3, name: "Phone call" }] }], ministryTasks: [], flowTasks: [{ id: 2, flow: 1, step: 3, name: "Alex", ownerKey: "group:7", ownerName: "Welcome team", due: "2020-01-01", overdue: true }] } });
  const wrapper = mount(PeopleFlows, {
    global: { provide: { axios: { get } }, stubs: { RouterLink: { template: "<a><slot/></a>" } } },
  });
  await flushPromises();
  expect(get).toHaveBeenCalledWith("/my-tasks");
  const task = wrapper.get("article");
  expect(task.text()).toContain("Alex · Phone call");
  expect(task.text()).toContain("Shared with group · Welcome team");
  expect(task.text()).toContain("Overdue");
  expect(task.get("a").text()).toBe("Visitors");
  expect(task.findAll("button").map(button => button.text())).toEqual(["Details & comments"]);
  expect(task.find(".primary").exists()).toBe(false);
  wrapper.unmount();
});

it("combines sources, filters shared work, and refreshes after a ministry move", async () => {
  const task = { id: 7, title: "Replace switch", ministryId: 3, ministry: "Maintenance", column: "Review", due: null }
  const flow = { id: 1, name: "Visitors", steps: [{ id: 3, name: "Call" }] }
  const shared = { id: 7, flow: 1, step: 3, name: "Alex", ownerKey: "group:7", ownerName: "Elders", due: "2020-01-01" }
  const card = { id: 7, columnId: 1, title: task.title, version: 4 }
  let completed = false
  const put = vi.fn(async () => {
    completed = true
    return { data: { ...card, columnId: 2, version: 5 } }
  })
  const get = vi.fn(async (url: string) => {
    if (url === "/my-tasks") return { data: { flows: [flow], flowTasks: [shared], ministryTasks: completed ? [] : [task] } }
    if (url === "/ministry-tasks/3") return { data: {
      ministryId: 3, cards: [card], canMove: true, people: [],
      columns: [{ id: 1, name: "Review" }, { id: 2, name: "Resolved", marksCompleted: true }],
    } }
    return { data: [] }
  })
  const view = mount(PeopleFlows, { global: { provide: { axios: { get, put } }, stubs: { RouterLink: true } } })
  await flushPromises()
  expect(view.findAll(".taskItem")).toHaveLength(2)
  expect(view.text()).not.toContain("Open in Trello")
  expect(view.get(".totals strong").text()).toBe("1")
  await view.get('[aria-label="Assignment"]').setValue("shared")
  expect(view.findAll(".taskItem")).toHaveLength(1)
  expect(view.get(".taskItem").text()).toContain("Elders")
  await view.get('[aria-label="Assignment"]').setValue("")
  await view.get('[aria-label="Board"]').setValue("ministry-3")
  expect(view.findAll(".taskItem")).toHaveLength(1)
  await view.get(".taskItem").trigger("click")
  await flushPromises()
  await view.get("dialog select").setValue("2")
  await flushPromises()
  expect(put).toHaveBeenCalledWith("/ministry-tasks/3/cards/7", { columnId: 2, version: 4 })
  expect(view.findAll(".taskItem")).toHaveLength(0)
  view.unmount()
})

it("shows Trello status on mapped My Tasks rows and leaves local-only tasks unmarked", async () => {
  const mapped = {
    id: 7, title: "Replace switch", ministryId: 3, ministry: "Maintenance", column: "Review", due: null,
    trello: { status: "conflict", url: "https://trello.com/c/cardSwitch" },
  }
  const pending = {
    id: 8, title: "Queue lights", ministryId: 3, ministry: "Maintenance", column: "Review", due: null,
    trello: { status: "pending" },
  }
  const local = { id: 9, title: "Local only", ministryId: 3, ministry: "Maintenance", column: "Waiting", due: null }
  const get = vi.fn(async (url: string) => {
    if (url === "/my-tasks") return { data: { flows: [], flowTasks: [], ministryTasks: [mapped, pending, local] } }
    return { data: [] }
  })
  const view = mount(PeopleFlows, { global: { provide: { axios: { get } }, stubs: { RouterLink: true } } })
  await flushPromises()
  const rows = view.findAll(".taskItem")
  expect(rows).toHaveLength(3)
  const row = (title: string) => rows.find(item => item.text().includes(title))!
  expect(row("Replace switch").text()).toContain("Trello conflict")
  expect(row("Replace switch").get("a.trello-open").attributes("href")).toBe("https://trello.com/c/cardSwitch")
  expect(row("Queue lights").text()).toContain("Trello sync pending")
  expect(row("Queue lights").find("a.trello-open").exists()).toBe(false)
  expect(row("Local only").text()).not.toContain("Trello")
  expect(row("Local only").text()).not.toContain("Open in Trello")
  view.unmount()
})

it("uses calendar dates for all four due groups", async () => {
  const { dueGroup } = await import("../taskSummary")
  expect(["2026-12-20", "2026-12-21", "2026-12-22", null].map(due => dueGroup(due, "2026-12-21")))
    .toEqual(["Overdue", "Due today", "Upcoming", "No due date"])
})

it('combines search with deadline filters and restores all tasks on reset', async () => {
  const get = vi.fn().mockResolvedValue({data:{flows:[],flowTasks:[],ministryTasks:[
    {id:1,title:'Setup',ministryId:1,ministry:'Hospitality',column:'Review',due:'2020-01-01'},
    {id:2,title:'Buy supplies',ministryId:1,ministry:'Hospitality',column:'To do',due:null},
    {id:3,title:'Check sound',ministryId:2,ministry:'Worship',column:'Review',due:null},
  ]}})
  const view = mount(PeopleFlows, { global: { provide: { axios: { get } }, stubs: { RouterLink: true } } })
  await flushPromises()
  await view.get('[aria-label="Search tasks"]').setValue(' HOSPITAlity ')
  expect(view.findAll('article')).toHaveLength(2)
  await view.get('.totals .late').trigger('click')
  expect(view.findAll('article')).toHaveLength(1)
  expect(view.get('article').text()).toContain('Setup')
  await view.get('.filters button').trigger('click')
  expect(view.findAll('article')).toHaveLength(3)
  expect(get).toHaveBeenCalledTimes(1)
  view.unmount()
})
