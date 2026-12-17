export type Options = {
  flexible: boolean;
  repeat: boolean;
  notifyActor: boolean;
  corrections: boolean;
};
export type Step = {
  owner?: string | null;
  dueDays?: number | null | "";
  id?: number;
  name: string;
  instructions: string;
  audience: string[];
  actions: { enabled: boolean; targets: string[]; kind: string }[];
};
export type Flow = {
  id?: number;
  name: string;
  description: string;
  state: string;
  revision: number;
  locked: boolean;
  count?: number;
  options: Options;
  steps: Step[];
};
export type Card = {
  ownerName?: string | null;
  ownerKey?: string | null;
  assignee?: string | null;
  deadline?: string | null;
  due?: string | null;
  overdue?: boolean;
  id: number;
  person: number;
  flow: number;
  name: string;
  image?: number;
  step: number;
  version: number;
  status: string;
  entered: string;
  ended?: string;
  credits: number[];
};
export function nextStep(f: Flow, c: Card) {
  return f.steps.find((s) => s.id !== c.step && !c.credits.includes(s.id!));
}
export function actionLabel(f: Flow, c: Card) {
  const next = nextStep(f, c);
  return next
    ? "Complete " +
        f.steps.find((s) => s.id === c.step)?.name +
        " and move to " +
        next.name
    : "Complete flow";
}
export function definition(f: Flow) {
  return {
    name: f.name,
    description: f.description,
    revision: f.revision,
    options: f.options,
    steps: f.steps.map(({ id, name, instructions, actions, owner, dueDays }) => ({
      id,
      name,
      instructions,
      owner: owner || null,
      dueDays: dueDays === "" ? null : dueDays ?? null,
      actions,
    })),
  };
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function taskOwner(card: Card, userId?: number) {
  const key = card.ownerKey ?? card.assignee;
  const kind = key?.split(":")[0];
  const name = card.ownerName || "Unavailable";
  if (kind === "group" || kind === "role")
    return { label: "Shared with " + kind + " · " + name, shared: true };
  if (userId && key === "user:" + userId)
    return { label: "Assigned to you", shared: false };
  return {
    label: key || card.ownerName ? "Assigned to " + name : "Unassigned",
    shared: false,
  };
}

export const sharedReminder =
  "Check with the others before starting. Someone may have done this without updating the task.";
