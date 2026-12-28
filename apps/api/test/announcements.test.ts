import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';
const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const boss = T('platform', 'owner'), owner = T('o1', 'owner');
let app: ReturnType<typeof createApp>; let clock = new Date('2026-12-28T10:00:00Z');
const call = (m: 'get' | 'post' | 'put' | 'delete', path: string, who: string, body?: object) => { const r = request(app)[m](path).set('Authorization', who); return body ? r.send(body) : r; };
beforeEach(() => { app = createApp(new MemoryRepo(), devVerifier, { platformAdmins: ['platform@dev.local'], now: () => clock }); });

describe('platform announcements', () => {
  it('only a platform admin can write; everyone signed in can read the live ones', async () => {
    expect((await call('post', '/platform/announcements', owner, { kind: 'feature', title: 'New stock report' })).status).toBe(403);
    expect((await call('get', '/platform/me', owner)).body).toEqual({ admin: false }); expect((await call('get', '/platform/me', boss)).body).toEqual({ admin: true });
    const a = await call('post', '/platform/announcements', boss, { kind: 'feature', title: 'New stock report', body: 'See what is moving.', linkUrl: 'https://limepos.net/news' }); expect(a.status).toBe(201);
    const list = (await call('get', '/announcements', owner)).body; expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ title: 'New stock report', linkLabel: 'Learn more' });
  });
  it('maintenance comes first, and notices outside their dates or switched off are hidden', async () => {
    await call('post', '/platform/announcements', boss, { kind: 'offer', title: 'Offer' });
    await call('post', '/platform/announcements', boss, { kind: 'maintenance', title: 'Down Sunday 2am' });
    await call('post', '/platform/announcements', boss, { kind: 'notice', title: 'Old', endsAt: '2026-12-01T00:00:00Z' });
    await call('post', '/platform/announcements', boss, { kind: 'notice', title: 'Off', active: false });
    await call('post', '/platform/announcements', boss, { kind: 'notice', title: 'Later', startsAt: '2027-01-01T00:00:00Z' });
    expect((await call('get', '/announcements', owner)).body.map((x: any) => x.title)).toEqual(['Down Sunday 2am', 'Offer']);
    expect((await call('get', '/platform/announcements', boss)).body).toHaveLength(5);
  });
  it('edits, deletes, and rejects non-https links', async () => {
    const a = (await call('post', '/platform/announcements', boss, { kind: 'notice', title: 'Hi' })).body;
    expect((await call('put', `/platform/announcements/${a.id}`, boss, { kind: 'notice', title: 'Hello' })).body.title).toBe('Hello');
    expect((await call('post', '/platform/announcements', boss, { kind: 'offer', title: 'x', linkUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await call('delete', `/platform/announcements/${a.id}`, boss)).status).toBe(200); expect((await call('get', '/announcements', owner)).body).toHaveLength(0);
  });
});
