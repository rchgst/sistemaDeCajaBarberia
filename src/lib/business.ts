export const BUSINESS_TIME_ZONE = "America/Argentina/Buenos_Aires";

export type BusyInterval = { starts_at: string; ends_at: string };
export type WorkInterval = { weekday: number; start_time: string; end_time: string };
export type TimeOffInterval = { date_from: string; date_to: string };
export type SlotBarber = { id: string; display_name: string; schedules: WorkInterval[]; timeOff: TimeOffInterval[] };
export type AvailableSlot = { startsAt: string; endsAt: string; clock: string; barberId: string; barberName: string };

function dateParts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function zonedParts(timestamp: number, timeZone = BUSINESS_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

export function localDateTimeToIso(date: string, time: string, timeZone = BUSINESS_TIME_ZONE) {
  const { year, month, day } = dateParts(date);
  const [hour, minute] = time.split(":").map(Number);
  const nominal = Date.UTC(year, month - 1, day, hour, minute);
  let result = nominal;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = zonedParts(result, timeZone);
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    result = nominal - (represented - result);
  }
  return new Date(result).toISOString();
}

export function businessDayBounds(date: string) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const nextDate = next.toISOString().slice(0, 10);
  return {
    startsAt: localDateTimeToIso(date, "00:00"),
    endsAt: localDateTimeToIso(nextDate, "00:00"),
  };
}

export function getWeekday(date: string) {
  const { year, month, day } = dateParts(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function minutes(value: string) {
  const [hours, mins] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + mins;
}

export function getAvailableSlots(input: {
  date: string;
  durationMinutes: number;
  barbers: SlotBarber[];
  busyByBarber: Record<string, BusyInterval[]>;
  intervalMinutes?: number;
  now?: Date;
}): AvailableSlot[] {
  const { date, durationMinutes, barbers, busyByBarber } = input;
  const intervalMinutes = input.intervalMinutes ?? 15;
  const weekday = getWeekday(date);
  const now = input.now ?? new Date();
  const dayStart = Date.parse(businessDayBounds(date).startsAt);
  const dayEnd = Date.parse(businessDayBounds(date).endsAt);
  const slots: AvailableSlot[] = [];

  for (const barber of barbers) {
    if (barber.timeOff.some((period) => period.date_from <= date && period.date_to >= date)) continue;
    for (const schedule of barber.schedules) {
      if (schedule.weekday !== weekday) continue;
      const start = minutes(schedule.start_time);
      const end = minutes(schedule.end_time);
      for (let clockMinutes = start; clockMinutes + durationMinutes <= end; clockMinutes += intervalMinutes) {
        const hour = String(Math.floor(clockMinutes / 60)).padStart(2, "0");
        const minute = String(clockMinutes % 60).padStart(2, "0");
        const clock = `${hour}:${minute}`;
        const startsAt = localDateTimeToIso(date, clock);
        const endsAt = new Date(Date.parse(startsAt) + durationMinutes * 60_000).toISOString();
        const startMs = Date.parse(startsAt);
        const endMs = Date.parse(endsAt);
        if (startMs <= now.getTime() || startMs < dayStart || endMs > dayEnd) continue;
        const overlaps = (busyByBarber[barber.id] ?? []).some((busy) =>
          Date.parse(busy.starts_at) < endMs && Date.parse(busy.ends_at) > startMs,
        );
        if (!overlaps) slots.push({ startsAt, endsAt, clock, barberId: barber.id, barberName: barber.display_name });
      }
    }
  }
  const uniqueSlots = new Map<string, AvailableSlot>();
  for (const slot of slots) uniqueSlots.set(`${slot.barberId}:${slot.startsAt}`, slot);
  return [...uniqueSlots.values()].sort((a, b) => a.clock.localeCompare(b.clock) || a.barberName.localeCompare(b.barberName));
}

export function chooseAnyBarberSlots(slots: AvailableSlot[]) {
  const bestByClock = new Map<string, AvailableSlot>();
  for (const slot of slots) {
    const current = bestByClock.get(slot.clock);
    if (!current || slot.barberName.localeCompare(current.barberName) < 0) bestByClock.set(slot.clock, slot);
  }
  return [...bestByClock.values()].sort((a, b) => a.clock.localeCompare(b.clock));
}

export function expectedCash(openingFloat: number, cashPayments: number, cashOutflows: number) {
  return roundMoney(openingFloat + cashPayments - cashOutflows);
}

export function calculateCommission(serviceSubtotal: number, commissionPercent: number) {
  return roundMoney(serviceSubtotal * commissionPercent / 100);
}

export function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(value: number | string | null | undefined) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}

export function businessToday(now = new Date()) {
  const parts = zonedParts(now.getTime());
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}
