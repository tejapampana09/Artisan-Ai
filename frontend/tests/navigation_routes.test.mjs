import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveRouteMode, workspace, studioTab } from '../src/utils/routes.js';

test('public product links open the marketplace and admin has a login URL', () => {
  assert.equal(resolveRouteMode('#craft-27'), 'BUY');
  assert.equal(resolveRouteMode('#craft-map'), 'CRAFT_MAP');
  assert.equal(resolveRouteMode('/admin'), 'ADMIN');
  assert.equal(workspace('ADMIN','BUYER'),'BUY');
  assert.equal(workspace('BUY','ARTISAN'),'SELL');
  assert.equal(workspace('ORDERS','BUYER'),'ORDERS');
  assert.equal(workspace('PROFILE',null),'HOME');
});

test('recognised seller sections survive a refresh', () => {
  assert.equal(studioTab('#studio/channels'),'CHANNELS');
  assert.equal(resolveRouteMode('#studio/profile'),'SELL');
  assert.equal(studioTab('#studio/other'),'DASHBOARD');
  assert.equal(studioTab('#studio/orders'),'ORDERS');
});

test('resolveRouteMode maps legal and support hash routes accurately', () => {
  assert.equal(resolveRouteMode('#terms'), 'TERMS');
  assert.equal(resolveRouteMode('#privacy'), 'PRIVACY');
  assert.equal(resolveRouteMode('#refund-cancellation'), 'REFUND');
  assert.equal(resolveRouteMode('#contact'), 'CONTACT');
  assert.equal(resolveRouteMode('#support'), 'CONTACT');
});

test('resolveRouteMode maps seller onboarding route accurately', () => {
  assert.equal(resolveRouteMode('#become-artisan'), 'BECOME_ARTISAN');
  assert.equal(resolveRouteMode('/seller-onboarding'), 'BECOME_ARTISAN');
  assert.equal(resolveRouteMode('#artisan-guide'), 'BECOME_ARTISAN');
});

test('resolveRouteMode defaults gracefully to HOME for unknown routes', () => {
  assert.equal(resolveRouteMode(''), 'HOME');
  assert.equal(resolveRouteMode('#unknown-path'), 'HOME');
});
