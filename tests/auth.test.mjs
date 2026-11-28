import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAuth, verifyAccount} from '../lib/firebase-auth.ts';
process.env.FIREBASE_API_KEY = 'test-key';
process.env.NODE_ENV = 'production';
const originalFetch = globalThis.fetch;
const request = (action, fields = {}, cookie = '', origin = 'https://studio.example') => new Request('https://studio.example/api/auth', {method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify({action,...fields})});
const user = {localId:'uid-123',email:'user@example.com'};
const tokenResponse = {idToken:'id-token',refreshToken:'refresh-token',expiresIn:'3600'};
const ok = value => Response.json(value);
const fail = message => Response.json({error:{message}},{status:400});
function mock(handler) {globalThis.fetch = async (url, init) => {assert.equal(init.method,'POST');return handler(String(url),init)};}
test.afterEach(()=>{globalThis.fetch=originalFetch});
test('login verifies account and only returns public identity, sets secure HttpOnly cookies',async()=>{
  mock((url,init)=>{if(url.includes('signInWithPassword')){assert.equal(JSON.parse(init.body).email,user.email);return ok(tokenResponse)}if(url.includes('lookup'))return ok({users:[user]});throw Error('unexpected endpoint')});
  const r=await handleAuth(request('login',{email:user.email,password:'pass1234'}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{user:{uid:user.localId,email:user.email}});const cookies=r.headers.getSetCookie();assert.equal(cookies.length,2);for(const c of cookies)assert.match(c,/HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
});
test('register rejects short password without provider request',async()=>{mock(()=>{throw Error('must not call provider')});const r=await handleAuth(request('register',{email:user.email,password:'123'}));assert.equal(r.status,400)});
test('registration uses Firebase signUp',async()=>{mock(url=>url.includes('signUp')?ok(tokenResponse):ok({users:[user]}));const r=await handleAuth(request('register',{email:user.email,password:'pass1234'}));assert.equal(r.status,200)});
test('foreign origin is rejected',async()=>{mock(()=>{throw Error('must not call provider')});assert.equal((await handleAuth(request('login',{},'','https://foreign.example'))).status,403)});
test('logout expires both cookies',async()=>{const r=await handleAuth(request('logout'));assert.deepEqual(await r.json(),{user:null});assert.equal(r.headers.getSetCookie().filter(s=>s.includes('Max-Age=0')).length,2)});
test('server rejects missing and invalid tokens',async()=>{assert.equal(await verifyAccount(request('session')),null);mock(()=>fail('INVALID_ID_TOKEN'));assert.equal(await verifyAccount(request('session',{},'obsidian_id=fake')),null)});
test('server verifies token using Firebase account lookup',async()=>{mock((url,init)=>{assert.match(url,/accounts:lookup/);assert.equal(JSON.parse(init.body).idToken,'valid');return ok({users:[user]})});assert.deepEqual(await verifyAccount(request('session',{},'obsidian_id=valid')),{uid:user.localId,email:user.email})});
test('refresh renews expired session and returns no tokens in JSON',async()=>{mock((url)=>url.includes('securetoken')?ok({id_token:'fresh',refresh_token:'new-refresh',expires_in:'3600'}):ok({users:[user]}));const r=await handleAuth(request('session',{},'obsidian_refresh=old'));assert.deepEqual(await r.json(),{user:{uid:user.localId,email:user.email}});assert.equal(r.headers.getSetCookie().length,2)});
test('password reset does not disclose whether an account exists',async()=>{mock(()=>fail('EMAIL_NOT_FOUND'));const r=await handleAuth(request('reset',{email:user.email}));assert.equal(r.status,200);assert.match((await r.json()).message,/Если аккаунт существует/)});
test('provider outage is not treated as valid authentication',async()=>{mock(()=>Response.json({}, {status:503}));await assert.rejects(verifyAccount(request('session',{},'obsidian_id=fake')));assert.equal((await handleAuth(request('session',{},'obsidian_id=fake'))).status,503)});
