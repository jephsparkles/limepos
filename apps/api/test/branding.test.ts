import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { MemoryRepo } from '../src/repo/memory';
import { devVerifier } from '../src/auth';

const T = (uid: string, role: string) => `Bearer dev:${uid}:${uid}:${role}:tiles`;
const owner = T('o1', 'owner'), mgr = T('m1', 'manager');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let app: ReturnType<typeof createApp>;
const put = (who: string, body: object) => request(app).put('/business').set('Authorization', who).send(body);
const get = () => request(app).get('/business').set('Authorization', owner);
beforeEach(() => { app = createApp(new MemoryRepo(), devVerifier); });

describe('business branding', () => {
  it('saves a logo and colour and returns them', async () => {
    const r = await put(owner, { name: 'Tile Hub', type: 'showroom', logo: PNG, brandColor: '#1769E0' }); expect(r.status).toBe(200);
    const b = (await get()).body.business; expect(b.logo).toBe(PNG); expect(b.brandColor).toBe('#1769E0');
  });
  it('keeps them when other settings are saved without them', async () => {
    await put(owner, { name: 'Tile Hub', type: 'showroom', logo: PNG, brandColor: '#1769E0' });
    await put(owner, { name: 'Tile Hub 2', type: 'showroom' }); const b = (await get()).body.business; expect(b.name).toBe('Tile Hub 2'); expect(b.logo).toBe(PNG); expect(b.brandColor).toBe('#1769E0');
  });
  it('an empty value removes them', async () => {
    await put(owner, { name: 'Tile Hub', type: 'showroom', logo: PNG, brandColor: '#1769E0' });
    await put(owner, { name: 'Tile Hub', type: 'showroom', logo: '', brandColor: '' }); const b = (await get()).body.business; expect(b.logo).toBeUndefined(); expect(b.brandColor).toBeUndefined();
  });
  it('refuses anything that is not a small image or a six-digit colour', async () => {
    expect((await put(owner, { name: 'X Co', type: 'shop', logo: 'data:text/html;base64,PHNjcmlwdD4=' })).status).toBe(400);
    expect((await put(owner, { name: 'X Co', type: 'shop', logo: 'https://evil.example/x.png' })).status).toBe(400);
    expect((await put(owner, { name: 'X Co', type: 'shop', logo: 'data:image/png;base64,' + 'A'.repeat(150_000) })).status).toBe(400);
    expect((await put(owner, { name: 'X Co', type: 'shop', brandColor: 'red' })).status).toBe(400);
    expect((await put(owner, { name: 'X Co', type: 'shop', brandColor: '#12' })).status).toBe(400);
  });
  it('only the owner can change branding', async () => { expect((await put(mgr, { name: 'Tile Hub', type: 'showroom', brandColor: '#1769E0' })).status).toBe(403); });
});
