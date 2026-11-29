export const BOARD_START_HOUR = 8;
export const BOARD_END_HOUR = 20;
export const BOARD_SNAP_MIN = 15;
export const BOARD_WINDOW_MIN = (BOARD_END_HOUR - BOARD_START_HOUR) * 60;
export const BOARD_HOURS = Array.from(
  { length: BOARD_END_HOUR - BOARD_START_HOUR },
  (_, i) => BOARD_START_HOUR + i,
);

export type BoardBlock = {
  id: string;
  kind: "booking" | "work_order";
  postId: string;
  title: string;
  subtitle: string;
  startsAt: Date;
  durationMin: number;
  status: string;
  href: string;
  clientName: string;
  vehicleInfo: string;
  services: string[];
  workOrderNumber?: number;
  plannedAmountRub?: number;
  /** Booking → Customer (для создания ЗН) */
  customerId?: string | null;
  vehicleId?: string | null;
  workOrderId?: string | null;
  lineItems?: {
    serviceId: string | null;
    name: string;
    priceRub: number;
    durationMin: number;
    quantity: number;
  }[];
};

/** Serializable block for client components */
export type DeskBlock = {
  id: string;
  kind: "booking" | "work_order";
  postId: string;
  title: string;
  subtitle: string;
  startsAt: string;
  durationMin: number;
  status: string;
  clientName: string;
  vehicleInfo: string;
  services: string[];
  workOrderNumber?: number;
  plannedAmountRub?: number;
  customerId?: string | null;
  vehicleId?: string | null;
  workOrderId?: string | null;
  lineItems?: {
    serviceId: string | null;
    name: string;
    priceRub: number;
    durationMin: number;
    quantity: number;
  }[];
};

export function toDeskBlock(block: BoardBlock): DeskBlock {
  return {
    id: block.id,
    kind: block.kind,
    postId: block.postId,
    title: block.title,
    subtitle: block.subtitle,
    startsAt: block.startsAt.toISOString(),
    durationMin: block.durationMin,
    status: block.status,
    clientName: block.clientName,
    vehicleInfo: block.vehicleInfo,
    services: block.services,
    workOrderNumber: block.workOrderNumber,
    plannedAmountRub: block.plannedAmountRub,
    customerId: block.customerId,
    vehicleId: block.vehicleId,
    workOrderId: block.workOrderId,
    lineItems: block.lineItems,
  };
}

export function snapMinutes(value: number) {
  return Math.round(value / BOARD_SNAP_MIN) * BOARD_SNAP_MIN;
}

export function clampBoardMinutes(offsetMin: number, durationMin = 0) {
  const maxStart = BOARD_WINDOW_MIN - Math.max(BOARD_SNAP_MIN, durationMin);
  return Math.max(0, Math.min(maxStart, snapMinutes(offsetMin)));
}

export function offsetMinutesFromDate(startsAt: Date) {
  return (
    startsAt.getHours() * 60 +
    startsAt.getMinutes() -
    BOARD_START_HOUR * 60
  );
}

export function dateFromDayOffset(day: Date, offsetMin: number) {
  const d = new Date(day);
  d.setHours(BOARD_START_HOUR, 0, 0, 0);
  d.setMinutes(d.getMinutes() + offsetMin);
  return d;
}

export function pctFromOffset(offsetMin: number) {
  return (offsetMin / BOARD_WINDOW_MIN) * 100;
}

export function offsetFromPct(pct: number) {
  return (pct / 100) * BOARD_WINDOW_MIN;
}

export function startOfLocalDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfLocalDay(date: Date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function parseBoardDate(value?: string | null) {
  if (!value) return startOfLocalDay(new Date());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return startOfLocalDay(new Date());
  const d = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    0,
    0,
    0,
    0,
  );
  return Number.isNaN(d.getTime()) ? startOfLocalDay(new Date()) : d;
}

export function formatBoardDateParam(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return startOfLocalDay(d);
}

export function atHour(day: Date, hour: number, minute = 0) {
  const d = new Date(day);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/** Position a block inside the day board as % of the working window. */
export function blockLayout(startsAt: Date, durationMin: number) {
  const dayStart = new Date(startsAt);
  dayStart.setHours(BOARD_START_HOUR, 0, 0, 0);
  const windowMin = (BOARD_END_HOUR - BOARD_START_HOUR) * 60;
  const offsetMin =
    (startsAt.getTime() - dayStart.getTime()) / (60 * 1000);
  const left = Math.max(0, Math.min(100, (offsetMin / windowMin) * 100));
  const width = Math.max(
    2.5,
    Math.min(100 - left, (durationMin / windowMin) * 100),
  );
  return { leftPct: left, widthPct: width };
}

export function isSameLocalDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export type BlockLane = {
  lane: number;
  laneCount: number;
};

function blockRange(startsAt: Date | string, durationMin: number) {
  const start = new Date(startsAt).getTime();
  const end = start + Math.max(BOARD_SNAP_MIN, durationMin) * 60_000;
  return { start, end };
}

/**
 * Раскладка пересекающихся плашек по «дорожкам» внутри поста,
 * чтобы записи не накладывались друг на друга.
 */
export function assignOverlapLanes(
  blocks: { id: string; startsAt: Date | string; durationMin: number }[],
): Map<string, BlockLane> {
  const result = new Map<string, BlockLane>();
  if (blocks.length === 0) return result;

  const sorted = [...blocks].sort((a, b) => {
    const aStart = new Date(a.startsAt).getTime();
    const bStart = new Date(b.startsAt).getTime();
    if (aStart !== bStart) return aStart - bStart;
    return b.durationMin - a.durationMin;
  });

  const ranges = new Map(
    sorted.map((b) => [b.id, blockRange(b.startsAt, b.durationMin)] as const),
  );

  // Компоненты связности по пересечению интервалов
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const p = parent.get(id) ?? id;
    if (p !== id) {
      const root = find(p);
      parent.set(id, root);
      return root;
    }
    return id;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const b of sorted) parent.set(b.id, b.id);
  for (let i = 0; i < sorted.length; i++) {
    const a = ranges.get(sorted[i].id)!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = ranges.get(sorted[j].id)!;
      if (a.start < b.end && b.start < a.end) {
        union(sorted[i].id, sorted[j].id);
      }
    }
  }

  const groups = new Map<string, typeof sorted>();
  for (const block of sorted) {
    const root = find(block.id);
    const list = groups.get(root) ?? [];
    list.push(block);
    groups.set(root, list);
  }

  for (const group of groups.values()) {
    type Active = { end: number; lane: number };
    const active: Active[] = [];
    const laneById = new Map<string, number>();
    let maxLane = 0;

    for (const block of group) {
      const { start, end } = ranges.get(block.id)!;
      for (let i = active.length - 1; i >= 0; i--) {
        if (active[i].end <= start) active.splice(i, 1);
      }
      const used = new Set(active.map((a) => a.lane));
      let lane = 0;
      while (used.has(lane)) lane += 1;
      maxLane = Math.max(maxLane, lane);
      laneById.set(block.id, lane);
      active.push({ end, lane });
    }

    const laneCount = maxLane + 1;
    for (const block of group) {
      result.set(block.id, {
        lane: laneById.get(block.id) ?? 0,
        laneCount,
      });
    }
  }

  return result;
}
