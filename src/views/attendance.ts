export interface Entry {
  name: string;
  personId?: number;
  visitorId?: number;
  first?: boolean;
}
export interface Member {
  id: number;
  name: string;
  personId?: number;
}
export interface Register {
  marks: number[];
  extra: Entry[];
  anonymous: number;
  first: number;
  room: number | null;
  note: string;
}
export interface Meeting {
  key: string;
  title: string;
  date: string;
  time: string;
  mode: string;
  version: number;
  manage: boolean;
  members: Member[] | null;
  visitors?: Member[];
  helpers: number[];
  helperNames?: Member[];
  groupId?: number;
  groupName?: string;
  draft?: Register;
  published?: Register;
  convert?: boolean;
}
export function totals(r: Register, mode: string) {
  const count = (n: number) => r.marks.filter((x) => x === n).length;
  const known = r.extra.filter((e) => e.personId).length;
  const present = count(1),
    minimum = present + r.extra.length + r.anonymous;
  const room = ["both", "room"].includes(mode);
  const roomValid=!room || (Number.isInteger(r.room) && r.room!=null && r.room>=minimum && r.room<=999999)
  return {
    roomValid,
    present,
    absent: count(2),
    apologies: count(3),
    unmarked: count(0),
    known,
    named: r.extra.length - known,
    first: r.first + r.extra.filter((e) => e.first).length,
    total: room ? (roomValid ? r.room : null) : minimum,
    minimum,
    valid:
      !count(0) &&
      r.first <= r.anonymous &&
      roomValid,
  };
}
export function remaining(marks: number[]) {
  return marks.map((n) => n || 1);
}
export function streak(rows: Meeting[], id: number) {
  let count = 0;
  for (const row of rows) {
    const index = row.members?.findIndex((m) => m.id === id) ?? -1;
    if (index < 0 || row.published?.marks[index] !== 2) break;
    count++;
  }
  return count;
}
export const labels = ["Unmarked", "Present", "Absent", "Apologies"];
export function attendanceRate(meetings: Meeting[]) {
  const expected = meetings.reduce(
    (sum, m) => sum + (m.members?.length || 0),
    0,
  );
  const present = meetings.reduce(
    (sum, m) => sum + (m.published?.marks.filter((x) => x === 1).length || 0),
    0,
  );
  return {
    expected,
    present,
    rate: expected ? Math.round((present * 100) / expected) + "%" : "—",
  };
}

// A combined register may have historic named counts but no valid room total.
// Do not display "null attended" or imply the known minimum is the full total.
export function attendanceTotalLabel(register: Register, mode: string) {
  const stats = totals(register, mode);
  return stats.total === null
    ? `${stats.minimum} recorded · headcount unavailable`
    : `${stats.total} attended`;
}

export const attendanceOutstanding = (meeting: Meeting) =>
  meeting.mode !== "off" && (!meeting.published || !!meeting.draft);
