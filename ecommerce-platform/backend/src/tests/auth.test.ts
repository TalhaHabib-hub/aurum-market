import { describe, it, expect } from 'vitest';
import { api, auth, login, useDb } from './helpers.js';
import { User } from '../models/index.js';
useDb();

describe('authentication', () => {
  it('registers, hashes the password and never returns it', async () => {
    const r = await api().post('/api/auth/register').send({ name: 'New User', email: 'new@test.dev', password: 'Passw0rd!x' });
    expect(r.status).toBe(201); expect(r.body.accessToken).toBeTruthy(); expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|Passw0rd/);
    const u = await User.findOne({ email: 'new@test.dev' }).select('+passwordHash').lean(); expect(u!.passwordHash).toMatch(/^\$2[aby]\$/);
  });
  it('rejects weak passwords and duplicate emails', async () => {
    expect((await api().post('/api/auth/register').send({ name: 'X Y', email: 'weak@test.dev', password: 'short' })).status).toBe(400);
    expect((await api().post('/api/auth/register').send({ name: 'Dup', email: 'new@test.dev', password: 'Passw0rd!x' })).status).toBe(409);
  });
  it('rejects wrong credentials with a generic message', async () => {
    const r = await api().post('/api/auth/login').send({ email: 'customer@demo.test', password: 'wrong-password' });
    expect(r.status).toBe(401); expect(r.body.error.message).toBe('Invalid email or password');
    expect((await api().post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'whatever1' })).body.error.message).toBe('Invalid email or password');
  });
  it('locks an account after repeated failures', async () => {
    await api().post('/api/auth/register').send({ name: 'Lock Me', email: 'lock@test.dev', password: 'Passw0rd!x' });
    for (let i = 0; i < 5; i++) await api().post('/api/auth/login').send({ email: 'lock@test.dev', password: 'bad-password1' });
    const r = await api().post('/api/auth/login').send({ email: 'lock@test.dev', password: 'Passw0rd!x' });
    expect(r.status).toBe(423);
  });
  it('protects /me and accepts a valid token', async () => {
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api().get('/api/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
    const { token } = await login('customer@demo.test'); const r = await api().get('/api/auth/me').set(auth(token));
    expect(r.status).toBe(200); expect(r.body.user.role).toBe('customer');
  });
  it('sets an httpOnly refresh cookie and rotates it; reuse revokes the family', async () => {
    const { cookies } = await login('customer@demo.test');
    const c = cookies.find((x) => x.startsWith('rt='))!; expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/SameSite=Lax/i);
    const r1 = await api().post('/api/auth/refresh').set('Cookie', [c.split(';')[0]]); expect(r1.status).toBe(200); expect(r1.body.accessToken).toBeTruthy();
    const c2 = (r1.headers['set-cookie'] as unknown as string[]).find((x) => x.startsWith('rt='))!.split(';')[0]; expect(c2).not.toBe(c.split(';')[0]);
    // replaying the old token = theft signal
    const replay = await api().post('/api/auth/refresh').set('Cookie', [c.split(';')[0]]); expect(replay.status).toBe(401);
    // and the newer token from the same family is now revoked too
    const after = await api().post('/api/auth/refresh').set('Cookie', [c2]); expect(after.status).toBe(401);
  });
  it('logout revokes the refresh token', async () => {
    const { cookies } = await login('customer@demo.test'); const c = cookies.find((x) => x.startsWith('rt='))!.split(';')[0];
    await api().post('/api/auth/logout').set('Cookie', [c]);
    expect((await api().post('/api/auth/refresh').set('Cookie', [c])).status).toBe(401);
  });
  it('suspended users cannot use existing tokens', async () => {
    const reg = await api().post('/api/auth/register').send({ name: 'Sus Pend', email: 'sus@test.dev', password: 'Passw0rd!x' });
    const token = reg.body.accessToken as string; await User.updateOne({ email: 'sus@test.dev' }, { status: 'suspended' });
    expect((await api().get('/api/auth/me').set(auth(token))).status).toBe(401);
  });
  it('password reset flow works and invalidates the old password', async () => {
    const { outbox } = await import('../services/email.service.js'); outbox.length = 0;
    await api().post('/api/auth/register').send({ name: 'Reset Me', email: 'reset@test.dev', password: 'Passw0rd!x' }); outbox.length = 0;
    await api().post('/api/auth/forgot-password').send({ email: 'reset@test.dev' });
    const token = /token=([a-f0-9]+)/.exec(outbox.at(-1)!.text)![1];
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'NewPassw0rd!' })).status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email: 'reset@test.dev', password: 'Passw0rd!x' })).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ email: 'reset@test.dev', password: 'NewPassw0rd!' })).status).toBe(200);
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'Another1Pass' })).status).toBeGreaterThanOrEqual(400);
  });
});
