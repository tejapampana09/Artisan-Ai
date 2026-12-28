import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_WEBRTC_HTML,
  chunkBase64,
  createLiveEventParser,
  explainLiveFailure,
  parseLiveAmount,
  serializeBridgeMessage,
} from '../src/services/catalogLiveProtocol.ts';

test('parseLiveAmount handles rupee labels and rejects negatives or ranges', () => {
  assert.equal(parseLiveAmount(200), '200');
  assert.equal(parseLiveAmount('Rs. 1,250.50'), '1250.5');
  assert.equal(parseLiveAmount('₹400'), '400');
  assert.equal(parseLiveAmount('150/-'), '150');
  assert.equal(parseLiveAmount('80 rupees'), '80');
  assert.equal(parseLiveAmount(-5), null);
  assert.equal(parseLiveAmount('200 to 300'), null);
  assert.equal(parseLiveAmount('abc'), null);
});

test('createLiveEventParser extracts transcripts, wrapped tool calls, costs, and defers finish_interview', () => {
  const words = [];
  const turns = [];
  const sent = [];
  const facts = {};
  const costs = {};
  let completed = 0;
  let failed = 0;

  const parser = createLiveEventParser({
    onWords: w => words.push(w),
    onCaption: () => {},
    onFacts: patch => Object.assign(facts, patch),
    onCosts: patch => Object.assign(costs, patch),
    onTurn: (convo, source, text) => turns.push({ len: convo.length, source, text }),
    onComplete: () => { completed++; },
    getState: () => ({
      craft: { name: facts.name || '', materials: facts.materials || '', notes: words.join('\n') },
      costs: { material: costs.material || '', labour: costs.labour || '', packaging: '', other: '', selling_price: costs.selling_price || '' },
    }),
    send: msg => sent.push(msg),
    fail: () => { failed++; },
  });

  parser.receive({
    events: [
      { event_type: 'output.transcript.start', source: 'MODEL' },
      { event_type: 'output.transcript.delta', source: 'MODEL', delta: 'Tell me about your craft.' },
      { event_type: 'output.transcript.delta', source: 'USER', delta: 'Plastic flower basket', transcription_type: 'final' },
      { event_type: 'output.transcript.stop' },
      {
        event_type: 'function_call',
        function_call: {
          id: 't1',
          name: 'update_craft',
          arguments: JSON.stringify({
            product_name: 'Flower Basket',
            materials: ['Plastic', 'Wire'],
            material_cost: 'Rs. 100',
            labour_cost: '200/-',
            other_cost: -10,
            selling_price: '₹450',
          }),
        },
      },
      { event_type: 'function_call', name: 'finish_interview', call_id: 'f1', arguments: {} },
    ],
  });

  assert.deepEqual(words, ['Plastic flower basket']);
  assert.deepEqual(facts, { name: 'Flower Basket', materials: 'Plastic, Wire' });
  assert.deepEqual(costs, { material: '100', labour: '200', selling_price: '450' });
  assert.equal(completed, 1);
  assert.equal(failed, 0);
  assert.equal(turns.length, 2);
  assert.equal(sent[0].is_error, false);
  assert.deepEqual(sent[0].result.saved_fields, ['name', 'materials', 'material', 'labour', 'selling_price']);
  assert.equal(sent[1].name, 'finish_interview');

  parser.receive([{ event_type: 'interaction.canceled' }]);
  assert.equal(failed, 1);
});

test('LIVE_WEBRTC_HTML supports chunked photos, mic constraint fallback, disconnect grace, and never embeds tokens', () => {
  assert.ok(LIVE_WEBRTC_HTML.includes("addEventListener('datachannel'"));
  assert.ok(LIVE_WEBRTC_HTML.includes("createDataChannel('events')"));
  assert.ok(LIVE_WEBRTC_HTML.includes('PIC_CHUNK'));
  assert.ok(LIVE_WEBRTC_HTML.includes('getUserMedia({ audio: true })'));
  assert.ok(LIVE_WEBRTC_HTML.includes('disconnectTimer'));
  assert.ok(LIVE_WEBRTC_HTML.includes('interaction.complete'));
  assert.ok(!LIVE_WEBRTC_HTML.includes('x-goog-api-key'));
  assert.ok(!LIVE_WEBRTC_HTML.includes('auth_token'));
  assert.ok(explainLiveFailure({ code: 'permission_blocked' }).toLowerCase().includes('settings'));
  assert.ok(explainLiveFailure({ name: 'NotAllowedError' }).toLowerCase().includes('microphone'));
});

test('chunkBase64 and serializeBridgeMessage handle large payloads and line separators safely', () => {
  assert.deepEqual(chunkBase64('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(chunkBase64('', 4), []);
  const script = serializeBridgeMessage({ type: 'INIT', text: 'a\u2028b\u2029c' });
  assert.ok(script.endsWith('; true;'));
  assert.ok(!script.includes('\u2028'));
  assert.ok(!script.includes('\u2029'));
});
