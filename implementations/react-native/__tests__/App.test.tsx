import React from 'react';
import { Text, TextInput } from 'react-native';
import Renderer, { act, ReactTestRenderer } from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-safe-area-context', () => ({
  ...require('react-native-safe-area-context/jest/mock').default,
  SafeAreaView: require('react-native').View,
}));
const catalogue = require('../../../backend/catalogue.json').map((p: any) => ({...p,price:p.pricePence/100}));
let tree: ReactTestRenderer;
const fetchMock = jest.fn();
let savedCart = {revision:0,items:[] as {productId:number;quantity:number}[]};
beforeEach(() => {
  globalThis.fetch = fetchMock;
  fetchMock.mockReset();
  savedCart = {revision:0,items:[]};
  fetchMock.mockImplementation(async (url: string, options: {body?:string}) => {
    let data: object = {token:'test-session'};
    if (url.endsWith('/api/products')) data = {products:catalogue};
    if (url.endsWith('/api/chat')) data = {reply:'Control reply',mode:'fixture'};
    if (url.endsWith('/api/payments/config')) data = {enabled:false,mode:'unconfigured'};
    if (url.endsWith('/api/orders')) data = {orders:[{id:7,total:299.99,status:'confirmed',payment:'Pay on collection',paymentMethod:'collection',createdAt:'2026-11-24',items:[{name:'Smartphone',quantity:1}]}]};
    if (url.endsWith('/api/cart')) {
      if (options.body) {
        const body = JSON.parse(options.body);
        savedCart = {revision:savedCart.revision+1,items:body.items};
      }
      data = {cart:savedCart};
    }
    return {ok:true,json:async () => data};
  });
});
afterEach(async () => {
  if (tree) {
    await act(async () => tree.unmount());
  }
});
function button(label: string) {
  return tree.root.findByProps({ label });
}
async function press(label: string) {
  await act(async () => button(label).props.onPress());
}
async function type(label: string, value: string) {
  await act(async () =>
    tree.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === label)!
      .props.onChangeText(value),
  );
}
async function login() {
  await act(async () => {
    tree = Renderer.create(<App />);
  });
  await type('Email address', 'student@example.com');
  await type('Password', 'test-password');
  await press('Login');
}
test('Empty login is rejected without contacting the server', async () => {
  await act(async () => {
    tree = Renderer.create(<App />);
  });
  await press('Login');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(
    tree.root
      .findAllByType(Text)
      .some(t => t.props.children === 'Please fill in all fields'),
  ).toBe(true);
});
test('Login loads catalogue and a product can be added to cart', async () => {
  await login();
  await press('View Samsung Galaxy A55 5G');
  await press('Add to Cart');
  await press('Back to shop');
  await press('Cart');
  const total = tree.root
    .findAllByType(Text)
    .find(
      t => Array.isArray(t.props.children) && t.props.children.join('').startsWith('Total:'),
    );
  expect(total?.props.children.join('')).toBe('Total: £299.99');
  expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe(
    'Bearer test-session',
  );
});
test('Fixture replies are visibly labelled as not real AI', async () => {
  await login();
  await press('AI assistant');
  await type('Chat message', 'Hello');
  await press('Send');
  expect(
    tree.root
      .findAllByType(Text)
      .some(
        t => t.props.children === '[TEST MODE - not real AI] Control reply',
      ),
  ).toBe(true);
});


test('Card payments stay disabled without configuration and orders can be reopened', async () => {
  await login();
  await press('View Samsung Galaxy A55 5G');
  await press('Add to Cart');
  await press('Back to shop');
  await press('Cart');
  expect(button('Pay by card').props.disabled).toBe(true);
  expect(savedCart.items).toEqual([{productId:1,quantity:1}]);
  await press('My orders');
  expect(tree.root.findAllByType(Text).some(t => Array.isArray(t.props.children) && t.props.children.includes('Pay on collection'))).toBe(true);
});


test('Compact brand search opens the complete laptop specification', async () => {
  await login();
  await type('Search products','asusvivobook');
  await press('View ASUS Vivobook 15 X1504VA');
  expect(tree.root.findAllByType(Text).some(t => typeof t.props.children === 'string' && t.props.children.includes('Memory: 16GB DDR4'))).toBe(true);
  expect(button('Add to Cart')).toBeDefined();
});
