const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./server');
const { createStore } = require('./store');
const fs = require('node:fs');
const path = require('node:path');

async function withServer(options, run) {
  const store = options.store || createStore(':memory:');
  const server = createApp({ ...options,store }).listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (route,body,token) => {
    const r = await fetch(base+route,{ method: body === undefined ? 'GET':'POST',
      headers: {'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})},
      ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
    return { status:r.status, data:await r.json() };
  };
  try { await run(request,store); }
  finally { await new Promise(resolve => server.close(resolve)); store.close(); }
}
const account = {name:'Research Test',email:'student@example.com',password:'test-password-123'};

test('Accounts reject invalid credentials, protect chat, and revoke logout sessions',async () => {
  await withServer({},async (request,store) => {
    assert.equal((await request('/api/chat',{message:'hello'})).status,401);
    assert.equal((await request('/api/auth/register',{...account,password:'short'})).status,400);
    const registered = await request('/api/auth/register',account);
    assert.equal(registered.status,201);
    assert.equal(registered.data.user.email,account.email);
    const token = registered.data.token;
    assert.equal(token.length,64);
    assert.equal(JSON.stringify(registered.data).includes('password'),false);
    const saved = store.db.prepare('SELECT * FROM users').get();
    assert.notEqual(saved.password_hash,account.password);
    assert.equal((await request('/api/auth/register',account)).status,409);
    assert.equal((await request('/api/auth/login',{email:account.email,password:'wrong'})).status,401);
    assert.equal((await request('/api/auth/login',{email:'missing@example.com',password:account.password})).status,401);
    assert.equal((await request('/api/auth/login',{email:account.email.toUpperCase(),password:account.password})).status,200);
    assert.equal((await request('/api/auth/me',undefined,token)).status,200);
    assert.equal((await request('/api/auth/logout',{},token)).status,200);
    assert.equal((await request('/api/auth/me',undefined,token)).status,401);
    const products = await request('/api/products');
    assert.equal(products.data.products.length,6);
    assert.equal(products.data.products[0].price,299.99);
  });
});
test('Chat validates input and uses shared catalogue; no paid AI requests',async () => {
  const calls=[];
  await withServer({client:{responses:{create:async input => {calls.push(input);return {output_text:'Welcome to Numa'};}}}},async request => {
    const token=(await request('/api/auth/register',account)).data.token;
    for (const body of [{},{message:''},{message:123},{message:'a'.repeat(4001)}]) {
      assert.equal((await request('/api/chat',body,token)).status,400);
    }
    assert.equal(calls.length,0);
    const reply=await request('/api/chat',{message:' Hello '},token);
    assert.equal(reply.status,200); assert.equal(reply.data.reply,'Welcome to Numa');
    assert.equal(reply.data.mode,'live'); assert.equal(calls[0].input,'Hello');
    assert.ok(calls[0].instructions.includes('299.99'));
    assert.ok(reply.data.aiDurationMs >= 0);
  });
});
test('Fixture is explicitly labelled and quota failures are actionable',async () => {
  await withServer({chatMode:'fixture'},async request => {
    const token=(await request('/api/auth/register',account)).data.token;
    const reply=await request('/api/chat',{message:'hello'},token);
    assert.equal(reply.data.mode,'fixture'); assert.equal(reply.data.model,null);
    assert.ok(reply.data.reply.includes('\u00a3299.99'));
    assert.equal(reply.data.aiDurationMs,null);
  });
  await withServer({client:{responses:{create:async () => {throw {status:429,code:'insufficient_quota'};}}}},async request => {
    const token=(await request('/api/auth/register',account)).data.token;
    const reply=await request('/api/chat',{message:'hello'},token);
    assert.equal(reply.status,503); assert.equal(reply.data.code,'AI_QUOTA_EXHAUSTED');
  });
});
test('Accounts persist after reopening the SQLite database',async () => {
  const dir=fs.mkdtempSync(path.join(__dirname,'test-db-'));
  const filename=path.join(dir,'test.sqlite');
  try {
    const first=createStore(filename); await first.register(account.name,account.email,account.password); first.close();
    const second=createStore(filename);
    try { assert.equal((await second.login(account.email,account.password)).email,account.email); }
    finally { second.close(); }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('Exhausted service credit is distinct from temporary rate limiting',async () => {
  await withServer({client:{responses:{create:async () => {throw {status:429,code:'credit_balance_exhausted'};}}}},async request => {
    const token=(await request('/api/auth/register',account)).data.token;
    const reply=await request('/api/chat',{message:'hello'},token);
    assert.equal(reply.status,503);
    assert.equal(reply.data.code,'AI_CREDIT_EXHAUSTED');
    assert.ok(reply.data.error.includes('service credit has run out'));
    assert.equal(reply.data.error.includes('temporarily limited'),false);
  });
});
