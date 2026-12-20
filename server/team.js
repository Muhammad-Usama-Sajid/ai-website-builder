import path from 'node:path';
import { listJobs, saveJob } from './store.js';
import { DATA, HttpError, newId, readJson, writeJson } from './util.js';

const TEAM_FILE = path.join(DATA, 'team.json');
const NOTES_FILE = path.join(DATA, 'notifications.json');
const KEEP = 300;

let members = readJson(TEAM_FILE, []);
let notifications = readJson(NOTES_FILE, []);

export const listMembers = () => members;

export function addMember({ name, email, role }) {
  const clean = {
    id: newId(),
    name: String(name ?? '').trim().slice(0, 60),
    email: String(email ?? '').trim().slice(0, 120),
    role: String(role ?? '').trim().slice(0, 40),
  };
  if (!clean.name) throw new HttpError(400, 'A team member needs a name');
  if (clean.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) throw new HttpError(400, 'That email address does not look right');
  if (members.some((m) => m.name.toLowerCase() === clean.name.toLowerCase())) throw new HttpError(409, 'There is already a team member with that name');
  if (members.length >= 50) throw new HttpError(409, 'The team list is full');
  members = [...members, clean];
  writeJson(TEAM_FILE, members);
  return clean;
}

/** Remove a member and take them off every card they were assigned to. */
export function removeMember(id) {
  if (!members.some((m) => m.id === id)) throw new HttpError(404, 'Team member not found');
  members = members.filter((m) => m.id !== id);
  writeJson(TEAM_FILE, members);
  for (const job of listJobs()) {
    if (job.assignees?.includes(id)) {
      job.assignees = job.assignees.filter((other) => other !== id);
      saveJob(job);
    }
  }
}

/** Replace who a card is assigned to, announcing only the people newly added. */
export function setAssignees(job, ids) {
  if (!Array.isArray(ids) || ids.some((id) => !members.some((m) => m.id === id))) throw new HttpError(400, 'Unknown team member');
  const next = members.filter((m) => ids.includes(m.id));
  const added = next.filter((m) => !job.assignees.includes(m.id));
  job.assignees = next.map((m) => m.id);
  for (const member of added) notify('assigned', job, `Assigned to ${member.name}`);
}

/** Record something that happened to a card, for the board's notification list. */
export function notify(kind, job, text, extra = {}) {
  notifications.push({ id: newId(), at: new Date().toISOString(), kind, jobId: job.id, title: job.brief.businessName, text, ...extra });
  if (notifications.length > KEEP) notifications = notifications.slice(-KEEP);
  writeJson(NOTES_FILE, notifications);
}

/** Newest first. With `since`, only those after that moment. With `jobId`, one card's whole history. */
export function listNotifications(since, jobId, jobIds = null) {
  if (jobId) return notifications.filter((n) => n.jobId === jobId).reverse();
  // A whole board's activity: everything about the cards on it.
  if (jobIds) return notifications.filter((n) => jobIds.has(n.jobId)).slice(-200).reverse();
  const list = since ? notifications.filter((n) => n.at > since) : notifications;
  return list.slice(-60).reverse();
}
