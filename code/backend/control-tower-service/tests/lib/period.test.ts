/**
 * Unit tests for reading `from` and `to` and splitting a period into weeks in `lib/period.ts`.
 *
 * @module tests/lib/period
 */
import { describe, it, expect, afterEach, jest } from '@jest/globals';
import { parsePeriod, weekStart, weeksOf } from '../../src/lib/period.js';
import { ValidationError } from '../../src/lib/errors.js';

afterEach(() => {
  jest.useRealTimers();
});

describe('weekStart', () => {
  it.each([
    ['a Monday', '2026-11-23T00:00:00Z'],
    ['a Wednesday afternoon', '2026-11-25T15:30:00Z'],
    ['the last minute of Sunday', '2026-11-29T23:59:00Z'],
  ])('puts %s in the week of Monday 23 November, 00:00 UTC', (_, moment) => {
    expect(weekStart(new Date(moment))).toEqual(new Date('2026-11-23T00:00:00Z'));
  });
});

describe('weeksOf', () => {
  it('gives the Monday of every week from the week of from up to the week of to', () => {
    const weeks = weeksOf({ from: new Date('2026-11-18T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') });

    expect(weeks.map((week) => week.toISOString().slice(0, 10))).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });
});

describe('parsePeriod', () => {
  it('US-CT-34 AC1: is the last 12 weeks up to today when nothing is asked for', () => {
    jest.useFakeTimers({ now: new Date('2026-11-26T14:03:00Z') });

    expect(parsePeriod({})).toEqual({ from: new Date('2026-09-07T00:00:00Z'), to: new Date('2026-11-26T00:00:00Z') });
  });

  it('reads from and to from the query string', () => {
    expect(parsePeriod({ from: '2026-11-01', to: '2026-11-30' })).toEqual({
      from: new Date('2026-11-01T00:00:00Z'),
      to: new Date('2026-11-30T00:00:00Z'),
    });
  });

  it.each([
    ['from', { from: '23-11-2026' }],
    ['from', { from: '2026-02-31' }],
    ['to', { to: 'tomorrow' }],
  ])('rejects an invalid %s: %j', (name, query) => {
    expect(() => parsePeriod(query)).toThrow(new ValidationError(`${name} must be a date as YYYY-MM-DD.`));
  });

  it('rejects a from after to', () => {
    expect(() => parsePeriod({ from: '2026-11-30', to: '2026-11-01' })).toThrow(
      new ValidationError('from must be on or before to.'),
    );
  });
});
