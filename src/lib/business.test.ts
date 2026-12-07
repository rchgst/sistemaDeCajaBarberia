import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateCommission,
  chooseAnyBarberSlots,
  expectedCash,
  getAvailableSlots,
  localDateTimeToIso,
  roundMoney,
} from "./business";

const barber = {
  id: "barber-a",
  display_name: "A",
  schedules: [{ weekday: 1, start_time: "09:00:00", end_time: "10:00:00" }],
  timeOff: [],
};

describe("cálculos de negocio", () => {
  it("calcula horarios con zona Buenos Aires, duración y turnos ocupados", () => {
    const slots = getAvailableSlots({
      date: "2027-01-04", // Monday
      durationMinutes: 30,
      barbers: [barber],
      busyByBarber: { "barber-a": [{ starts_at: "2027-01-04T12:00:00.000Z", ends_at: "2027-01-04T12:30:00.000Z" }] },
      now: new Date("2027-01-01T12:00:00.000Z"),
    });
    assert.equal(localDateTimeToIso("2027-01-04", "09:00"), "2027-01-04T12:00:00.000Z");
    assert.deepEqual(slots.map((slot) => slot.clock), ["09:30"]);
  });

  it("no ofrece horarios durante licencias ni fuera de jornada", () => {
    const slots = getAvailableSlots({
      date: "2027-01-04",
      durationMinutes: 45,
      barbers: [{ ...barber, timeOff: [{ date_from: "2027-01-04", date_to: "2027-01-05" }] }],
      busyByBarber: {},
      now: new Date("2027-01-01T12:00:00.000Z"),
    });
    assert.equal(slots.length, 0);
  });

  it("elige una sola opción de barbero para cada horario cuando se pide cualquiera", () => {
    const slots = getAvailableSlots({
      date: "2027-01-04", durationMinutes: 30,
      barbers: [barber, { ...barber, id: "barber-b", display_name: "B" }],
      busyByBarber: {}, now: new Date("2027-01-01T12:00:00.000Z"),
    });
    assert.deepEqual(chooseAnyBarberSlots(slots).map((slot) => slot.clock), ["09:00", "09:15", "09:30"]);
    assert.ok(chooseAnyBarberSlots(slots).every((slot) => slot.barberId === "barber-a"));
  });

  it("calcula arqueo y comisión con dos decimales", () => {
    assert.equal(expectedCash(1000, 2500.5, 400), 3100.5);
    assert.equal(calculateCommission(12500, 40), 5000);
    assert.equal(roundMoney(1.005), 1.01);
  });
});
