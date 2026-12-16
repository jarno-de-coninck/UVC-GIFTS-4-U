/**
 * Unit tests for the period the Insights page shows.
 *
 * @module tests/lib/period
 */
import { describe, it, expect } from 'vitest';
import { defaultPeriod, fromDayMonthYear, periodProblem, toDayMonthYear, weeksIn } from '../../src/lib/period.js';

/** Tests for the period shown until the employee chooses one. */
describe('defaultPeriod', () => {
  it('US-CT-34 AC3: is the last 12 weeks, from a Monday up to today', () => {
    // Wednesday 16 December 2026
    expect(defaultPeriod(new Date(2026, 11, 16))).toEqual({ from: '2026-09-28', to: '2026-12-16' });
  });

  it('counts a Sunday in the week that started the Monday before', () => {
    expect(defaultPeriod(new Date(2026, 11, 20))).toEqual({ from: '2026-09-28', to: '2026-12-20' });
  });

  it('starts this week on a Monday', () => {
    expect(defaultPeriod(new Date(2026, 11, 21))).toEqual({ from: '2026-10-05', to: '2026-12-21' });
  });

  it('is a period of 12 weeks, as the API counts them', () => {
    expect(weeksIn(defaultPeriod(new Date(2026, 11, 16)))).toBe(12);
  });
});

/** Tests for counting the weeks of a period as the API does. */
describe('weeksIn', () => {
  it('counts the week of the start and the week of the end, also when they are not Mondays', () => {
    // Sunday 1 November is in the week of 26 October; Tuesday 17 November in the week of 16 November
    expect(weeksIn({ from: '2026-11-01', to: '2026-11-17' })).toBe(4);
  });

  it('counts a single day as one week', () => {
    expect(weeksIn({ from: '2026-11-18', to: '2026-11-18' })).toBe(1);
  });

  it('counts across the change to winter time', () => {
    // Summer time ends on 25 October 2026
    expect(weeksIn({ from: '2026-10-19', to: '2026-11-02' })).toBe(3);
  });
});

/** Tests for the message that says why the API would refuse a period. */
describe('periodProblem', () => {
  it('US-CT-34 AC3: has no problem with a period of 104 weeks, the most the API gives', () => {
    expect(periodProblem({ from: '2024-12-23', to: '2026-12-20' })).toBe('');
  });

  it('asks for a shorter period from 105 weeks', () => {
    expect(periodProblem({ from: '2024-12-16', to: '2026-12-20' })).toBe('Choose a period of at most 104 weeks.');
  });

  it('asks for a start date on or before the end date', () => {
    expect(periodProblem({ from: '2026-12-01', to: '2026-11-30' })).toBe('The start date must be on or before the end date.');
  });

  it('asks for both dates when one is missing or was not a real date', () => {
    expect(periodProblem({ from: '', to: '2026-11-30' })).toBe('Choose a start and an end date as DD-MM-YYYY.');
    expect(periodProblem({ from: '2026-11-01', to: '' })).toBe('Choose a start and an end date as DD-MM-YYYY.');
  });
});

/** Tests for writing and reading a day as DD-MM-YYYY. */
describe('DD-MM-YYYY', () => {
  it('writes YYYY-MM-DD as DD-MM-YYYY', () => {
    expect(toDayMonthYear('2025-12-15')).toBe('15-12-2025');
  });

  it('writes nothing for no day', () => {
    expect(toDayMonthYear('')).toBe('');
  });

  it('reads DD-MM-YYYY as YYYY-MM-DD', () => {
    expect(fromDayMonthYear('15-12-2025')).toBe('2025-12-15');
  });

  it('reads a single digit day and month, and spaces around it', () => {
    expect(fromDayMonthYear(' 1-2-2026 ')).toBe('2026-02-01');
  });

  it.each(['31-02-2026', '15-13-2025', '2025-12-15', '15/12/2025', '15-12-25', ''])('reads %j as no day', (text) => {
    expect(fromDayMonthYear(text)).toBe('');
  });
});
