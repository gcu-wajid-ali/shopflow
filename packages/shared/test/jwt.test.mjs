import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  extractBearerToken,
  signToken,
  verifyToken,
} from '../dist/index.js';
import {
  loginBodySchema,
  registerBodySchema,
  productCreateSchema,
} from '../dist/index.js';

const secret = 'test-secret-for-shopflow-unit-tests';
const payload = {
  sub: '11111111-1111-4111-8111-111111111111',
  email: 'demo@shopflow.local',
};

test('signToken round-trips through verifyToken', () => {
  const token = signToken(secret, payload, '1h');
  const decoded = verifyToken(secret, token);
  assert.equal(decoded.sub, payload.sub);
  assert.equal(decoded.email, payload.email);
});

test('verifyToken rejects a tampered token', () => {
  const token = signToken(secret, payload, '1h');
  assert.throws(() => verifyToken(secret, `${token}x`));
});

test('extractBearerToken reads Authorization headers', () => {
  assert.equal(extractBearerToken('Bearer abc.def'), 'abc.def');
  assert.equal(extractBearerToken('bearer abc'), null);
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Bearer '), null);
});

test('registerBodySchema requires a password of at least 8 characters', () => {
  assert.equal(
    registerBodySchema.safeParse({ email: 'a@b.co', password: 'short' }).success,
    false,
  );
  assert.equal(
    registerBodySchema.safeParse({
      email: 'a@b.co',
      password: 'longenough',
      fullName: 'Demo',
    }).success,
    true,
  );
});

test('loginBodySchema rejects an empty password', () => {
  assert.equal(
    loginBodySchema.safeParse({ email: 'a@b.co', password: '' }).success,
    false,
  );
});

test('productCreateSchema requires a positive price in pence', () => {
  assert.equal(
    productCreateSchema.safeParse({ name: 'Mug', pricePence: 0 }).success,
    false,
  );
  const parsed = productCreateSchema.parse({ name: 'Mug', pricePence: 1299 });
  assert.equal(parsed.stock, 0);
});
