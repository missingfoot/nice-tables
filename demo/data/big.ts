// A large made-up dataset: referrals-like rows in any number, for the benchmark and the fake server
import type { Row } from '../../src/index';
import { day, random, today } from './shared';

export const bigStatuses = ['Unassigned', 'Unprocessed', 'In progress', 'Awaiting reply', 'Booked'];
export const bigUrgencies = ['Critical', 'High', 'Standard'];
export const bigPractices = ['Oak Street Medical', 'Suburban Family Practice', 'Midtown Family Medicine', 'Beaches Health Team', 'Riverside Clinic', 'Hillside Surgery', 'Harbour Health', 'Northgate Practice'];
export const bigDoctors = ['Dr Kim', 'Dr Morrison', 'Dr Patel', 'Dr Thompson', 'Dr Rodriguez', 'Dr Chen', 'Dr Okafor', 'Dr Lind'];

export function bigRows(n: number, seed = 11): Row[] {
  const r = random(seed);
  const first = ['Lauren', 'Carolyn', 'Audrey', 'Janet', 'Amber', 'Victoria', 'Karen', 'Betty', 'Erin', 'Grace', 'Zoe', 'Paisley', 'Brittany', 'Bella', 'Frances', 'Monica', 'Mia', 'Diana', 'Riley', 'Hannah', 'Layla', 'Sarah', 'Ella', 'Maya', 'Omar', 'Theo', 'Isaac', 'Felix'];
  const last = ['King', 'Tanaka', 'Davis', 'Patel', 'Lopez', 'Brown', 'Henderson', 'Evans', 'Ross', 'Parker', 'Campbell', 'Thomas', 'Jones', 'Powell', 'Reed', 'Gonzalez', 'Mitchell', 'Rogers', 'Cox', 'Perez', 'Ahmed', 'Novak'];
  return Array.from({ length: n }, (_, i) => {
    const u = r.next();
    return {
      id: i + 1,
      name: `${r.pick(first)} ${r.pick(last)}`,
      urgency: u < 0.12 ? 'Critical' : u < 0.32 ? 'High' : 'Standard',
      received: today - Math.floor(r.next() * 400) * day,
      status: r.pick(bigStatuses),
      practice: r.pick(bigPractices),
      doctor: r.pick(bigDoctors),
    };
  });
}
