const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('./store');
const { commerce } = require('./commerce');
const { createApp } = require('./server');

test('Catalogue supplies complete model details and consistent variant snapshots', async () => {
  const store = createStore(':memory:');
  try {
    const products = store.products();
    assert.equal(products.length,6);
    for (const product of products) {
      assert.ok(product.name.length>10);
      assert.ok(product.description.length>100);
      assert.ok(Object.keys(product.specifications).length>=6);
      assert.ok(product.sku && product.variant && product.imageKey);
      assert.match(product.priceNote,/demo/i);
      assert.match(product.imageNote,/illustrative/i);
      assert.ok(!product.description.includes('Discover our'));
    }
    const laptop = products.find(p => p.id===2);
    assert.equal(laptop.name,'ASUS Vivobook 15 X1504VA');
    assert.equal(laptop.specifications.Memory,'16GB DDR4');
    assert.equal(laptop.price,699.99);
    const user = await store.register('Catalogue Test','catalogue@example.test','Catalogue123');
    const data = commerce(store);
    const cart = data.saveCart(user.id,[{productId:2,quantity:1}],0);
    const order = data.collection(user.id,'catalogue-order-001',cart.items,cart.revision);
    assert.equal(order.items[0].name,laptop.name);
    assert.equal(order.items[0].variant,laptop.variant);
    assert.equal(order.items[0].sku,laptop.sku);
  } finally { store.close(); }
});

test('Migration preserves old order names, saved carts and custom prices across restarts', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'numa-catalogue-'));
  const filename = path.join(folder,'store.sqlite');
  let store = createStore(filename);
  const user = await store.register('Migration Test','migration@example.test','Migration123');
  let data = commerce(store);
  data.saveCart(user.id,[{productId:1,quantity:1}],0);
  store.db.prepare("UPDATE products SET name='Smartphone' WHERE id=1").run();
  const old = store.placeOrder(user.id,'old-order-001',[{productId:1,quantity:1}]);
  store.db.prepare('UPDATE products SET price_pence=24999 WHERE id=1').run();
  store.db.prepare('DELETE FROM catalogue_migrations').run();
  store.close();
  try {
    store = createStore(filename); data = commerce(store);
    const product = store.products()[0];
    assert.equal(product.name,'Samsung Galaxy A55 5G');
    assert.equal(product.price,249.99);
    const stored = data.order(data.getOrder(user.id,old.id));
    assert.equal(stored.total,299.99);
    assert.equal(stored.items[0].name,'Smartphone');
    assert.equal(stored.items[0].unitPrice,null);
    assert.deepEqual(data.cart(user.id).items,[{productId:1,quantity:1}]);
    store.db.prepare("UPDATE products SET description='Store edited description' WHERE id=1").run();
    store.close();store = createStore(filename);
    assert.equal(store.products()[0].description,'Store edited description');
    assert.equal(store.products()[1].specifications.Memory,'16GB DDR4');
  } finally { store.close();fs.rmSync(folder,{recursive:true,force:true}); }
});

test('Assistant resolves generic and compact model queries without mixing phone and headphones', async () => {
  const store = createStore(':memory:');
  const user = await store.register('Assistant Test','assistant-specs@example.test','Assistant123');
  const token = store.session(user).token;
  const server = createApp({store,chatMode:'catalogue'}).listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  const base = 'http://127.0.0.1:'+server.address().port;
  async function ask(message) {
    const response = await fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({message})});
    assert.equal(response.status,200);return (await response.json()).reply;
  }
  try {
    assert.match(await ask('What is the smartphone price?'),/Samsung Galaxy A55 5G.*299.99/);
    const laptop = await ask('Tell me asusvivobook RAM and storage details');
    assert.match(laptop,/16GB DDR4/);assert.match(laptop,/512GB/);
    const audio = await ask('What is the headphones battery life?');
    assert.match(audio,/WH-CH720N/);assert.match(audio,/35 hours/);assert.ok(!audio.includes('Galaxy A55'));
    assert.match(await ask('Is the ASUS laptop in stock?'),/not tracked/);
  } finally { await new Promise(resolve => server.close(resolve));store.close(); }
});
