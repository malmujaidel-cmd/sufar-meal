import { test } from "node:test";
import assert from "node:assert/strict";
import { ramadanDay, riyadhDate } from "../src/server/day";

// First of Ramadan 1448 assumed 2027-02-08 for the tests; boundary at noon Riyadh (09:00 UTC).
const START = "2027-02-08";
const at = (iso: string) => new Date(iso);

test("day 1 starts at the boundary hour of the first day", () => {
  assert.deepEqual(ramadanDay(at("2027-02-08T08:59:00Z"), START, 30, 12), { day: null, model: null });
  assert.deepEqual(ramadanDay(at("2027-02-08T09:00:00Z"), START, 30, 12), { day: 1, model: 1 });
});

test("a scan after midnight or at suhoor counts for the previous day's iftar", () => {
  // 02:00 Riyadh on 9 Feb = 23:00 UTC on 8 Feb → still day 1.
  assert.equal(ramadanDay(at("2027-02-08T23:00:00Z"), START, 30, 12).day, 1);
  // 11:59 Riyadh on 9 Feb → day 1; 12:00 → day 2.
  assert.equal(ramadanDay(at("2027-02-09T08:59:00Z"), START, 30, 12).day, 1);
  assert.equal(ramadanDay(at("2027-02-09T09:00:00Z"), START, 30, 12).day, 2);
});

test("models rotate every three days: 1,1,1,2,2,2,3,3,3,1…", () => {
  const models = Array.from({ length: 12 }, (_, i) => ramadanDay(new Date(Date.parse("2027-02-08T12:00:00Z") + i * 86_400_000), START, 30, 12).model);
  assert.deepEqual(models, [1, 1, 1, 2, 2, 2, 3, 3, 3, 1, 1, 1]);
});

test("rotation length is a setting", () => {
  const m = (d: number) => ramadanDay(new Date(Date.parse("2027-02-08T12:00:00Z") + (d - 1) * 86_400_000), START, 30, 12, 1).model;
  assert.deepEqual([m(1), m(2), m(3), m(4)], [1, 2, 3, 1]);
});

test("after the last day and without a start date there is no meal of the day", () => {
  assert.equal(ramadanDay(at("2027-03-10T09:00:00Z"), START, 30, 12).day, null);
  assert.equal(ramadanDay(at("2027-03-09T09:00:00Z"), START, 30, 12).day, 30);
  assert.equal(ramadanDay(at("2027-03-09T09:00:00Z"), START, 29, 12).day, null);
  assert.equal(ramadanDay(at("2027-02-10T09:00:00Z"), null, 30, 12).day, null);
});

test("riyadhDate uses UTC+3", () => {
  assert.equal(riyadhDate(at("2027-02-08T21:30:00Z")), "2027-02-09");
  assert.equal(riyadhDate(at("2027-02-08T20:59:00Z")), "2027-02-08");
});
