/**
 * Unit tests for reading `from` and `to` and splitting a period into weeks in `lib/period.ts`.
 *
 * @module tests/lib/period
 */
import { describe, it, expect, afterEach, jest } from '@jest/globals';
import { localDay, parsePeriod, weekStart, weeksOf } from '../../src/lib/period.js';
import { ValidationError } from '../../src/lib/errors.js';

afterEach(() => {
  jest.useRealTimers();
});

describe('localDay', () => {
  it.each([
    ['a winter evening stays on its day', '2026-11-23T22:59:59Z', '2026-11-23'],
    ['Sunday 23:30 UTC in winter is Monday 00:30 in Amsterdam', '2026-11-22T23:30:00Z', '2026-11-23'],
    ['Sunday 22:30 UTC in summer is Monday 00:30 in Amsterdam', '2026-07-05T22:30:00Z', '2026-07-06'],
    ['Sunday 21:59 UTC in summer is still Sunday in Amsterdam', '2026-07-05T21:59:00Z', '2026-07-05'],
  ])('%s', (_, moment, day) => {
    expect(localDay(new Date(moment))).toEqual(new Date(`${day}T00:00:00Z`));
  });
});

describe('weekStart', () => {
  it.each([
    ['a Monday', '2026-11-23'],
    ['a Wednesday', '2026-11-25'],
    ['a Sunday', '2026-11-29'],
  ])('puts %s in the week of Monday 23 November', (_, day) => {
    expect(weekStart(new Date(`${day}T00:00:00Z`))).toEqual(new Date('2026-11-23T00:00:00Z'));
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

  it('US-CT-34 AC1: starts a new week when it is Monday in Amsterdam, even if it is still Sunday in UTC', () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T23:30:00Z') });

    expect(parsePeriod({})).toEqual({ from: new Date('2026-09-14T00:00:00Z'), to: new Date('2026-11-30T00:00:00Z') });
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

  it.each([
    ['a from after to', { from: '2026-11-30', to: '2026-11-01' }],
    ['a from in the future without a to', { from: '2026-12-01' }],
  ])('rejects %s', (_, query) => {
    jest.useFakeTimers({ now: new Date('2026-11-26T14:03:00Z') });

    expect(() => parsePeriod(query)).toThrow(new ValidationError('from must be on or before to (today when not given).'));
  });

  it('accepts a period of 104 weeks', () => {
    expect(() => parsePeriod({ from: '2024-12-02', to: '2026-11-29' })).not.toThrow();
  });

  it.each([
    ['one week more than 104', { from: '2024-11-25', to: '2026-11-29' }],
    ['a typo in the year', { from: '0026-11-23', to: '2026-11-29' }],
  ])('rejects a period longer than 104 weeks: %s', (_, query) => {
    expect(() => parsePeriod(query)).toThrow(new ValidationError('The period can be at most 104 weeks.'));
  });
});
