import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogFacts, emptyCraft, extractLiveDraft, liveEvents, requestSession, startLive } from '../src/services/catalogLive.js';
import { voiceOrigin } from '../src/services/catalogVoiceTab.js';

function callbacks() {
  const state = { words: [], sent: [], facts: {}, costs: {}, completed: 0, errors: 0 };
  const events = liveEvents({
    onWords: w => state.words.push(w), onCaption: () => {},
    onFacts: patch => Object.assign(state.facts, patch),
    onCosts: patch => Object.assign(state.costs, patch),
    onComplete: () => state.completed++,
    send: message => state.sent.push(message), fail: () => state.errors++,
  });
  return { ...events, state };
}

test('Live keeps only artisan speech, merges final chunks and preserves the last words at hangup', () => {
  const { receive, state, flush, getConversation } = callbacks();
  receive({ events: [
    { event_type: 'output.transcript.start', source: 'model', transcript_id: 'a' },
    { event_type: 'output.transcript.delta', transcript_id: 'a', text: 'Tell me about the piece' },
    { event_type: 'output.transcript.start', source: 'user', transcript_id: 'b' },
    { event_type: 'output.interrupted' },
    { event_type: 'output.transcript.delta', transcript_id: 'b', text: 'పట్టు', transcription_type: 'interim' },
    { event_type: 'output.transcript.delta', transcript_id: 'b', text: 'పట్టు ', transcription_type: 'final' },
    { event_type: 'output.transcript.delta', transcript_id: 'b', text: 'చీర', transcription_type: 'final' },
    { event_type: 'output.transcript.stop', transcript_id: 'a' },
    { event_type: 'output.transcript.stop', transcript_id: 'b' },
    { event_type: 'output.transcript.stop', transcript_id: 'b' },
    { event_type: 'output.transcript.start', source: 'user', transcript_id: 'c' },
    { event_type: 'output.transcript.delta', transcript_id: 'c', text: 'Hand woven', transcription_type: 'interim' },
  ] });
  flush();
  flush();
  assert.deepEqual(state.words, ['పట్టు చీర', 'Hand woven']);
  assert.deepEqual(getConversation(), [
    { role: 'model', text: 'Tell me about the piece' },
    { role: 'user', text: 'పట్టు చీర' },
    { role: 'user', text: 'Hand woven' },
  ]);
});

test('Live captures input.transcript events and source attached directly to delta', () => {
  const { receive, state, flush, getConversation } = callbacks();
  receive({ events: [
    { event_type: 'output.transcript.delta', source: 'model', transcript_id: 'm1', text: 'Material entha?', transcription_type: 'final' },
    { event_type: 'output.transcript.stop', transcript_id: 'm1' },
    { event_type: 'input.transcript.delta', text: '100', transcription_type: 'final' },
    { event_type: 'input.transcript.stop' },
  ] });
  flush();
  assert.deepEqual(state.words, ['100']);
  assert.deepEqual(getConversation(), [
    { role: 'model', text: 'Material entha?' },
    { role: 'user', text: '100' },
  ]);
});

test('Only name and materials can be changed by Gemini. A tool cannot publish or set price', () => {
  const { receive, state } = callbacks();
  receive({ event_type: 'function_call', name: 'update_craft', call_id: 'one',
    arguments: { product_name: ' Bowl ', materials: [' clay', 'glaze'], price: 10 } });
  receive({ event_type: 'function_call', name: 'publish', call_id: 'two', arguments: { product_name: 'wrong' } });
  assert.deepEqual(state.facts, { name: 'Bowl', materials: 'clay, glaze' });
  assert.deepEqual(state.costs, {});
  assert.deepEqual(state.sent.map(x => [x.call_id, x.is_error]), [['one', false], ['two', true]]);
  receive({ event_type: 'error' });
  assert.equal(state.errors, 1);
});

test('update_craft accepts string materials, craft_details, JSON-string arguments and output.function_call', () => {
  const { receive, state } = callbacks();
  receive({ event_type: 'output.function_call', name: 'update_craft', call_id: 'three',
    arguments: JSON.stringify({ materials: 'Plastic, Recycled bottle', craft_details: 'Handmade woven basket.' }) });
  assert.deepEqual(state.facts, { materials: 'Plastic, Recycled bottle', notes: 'Handmade woven basket.' });
  assert.deepEqual(state.sent.map(x => [x.call_id, x.is_error]), [['three', false]]);
  receive({ event_type: 'function_call', name: 'update_craft', call_id: 'four',
    args: { product_name: 'Basket', materials: ['  ', 'Plastic'] } });
  assert.deepEqual(state.facts, { name: 'Basket', materials: 'Plastic', notes: 'Handmade woven basket.' });
  assert.deepEqual(state.sent.map(x => [x.call_id, x.is_error]), [['three', false], ['four', false]]);
});

test('update_craft fills non-negative rupee costs and finish_interview triggers draft generation', () => {
  const { receive, state } = callbacks();
  receive({ event_type: 'function_call', name: 'update_craft', call_id: 'c1',
    arguments: { material_cost: 450, labour_cost: '₹400', packaging_cost: '60', other_cost: -5, selling_price: '1,200' } });
  assert.deepEqual(state.costs, { material: '450', labour: '400', packaging: '60', selling_price: '1200' });
  assert.deepEqual(state.sent[0].result.saved_fields, ['material', 'labour', 'packaging', 'selling_price']);
  receive({ event_type: 'function_call', name: 'finish_interview', call_id: 'done1', arguments: {} });
  assert.equal(state.completed, 1);
  assert.deepEqual(state.sent.map(x => [x.call_id, x.is_error]), [['c1', false], ['done1', false]]);
});

test('parseAmount handles rupee labels, emits enriched function_result, fires onTurn, and defers finish_interview in same frame', () => {
  const turns = [];
  const sent = [];
  let completed = 0;
  let craft = { name: '', materials: '', notes: '' };
  let costs = {};
  const events = liveEvents({
    onWords: w => { craft = { ...craft, notes: [craft.notes, w].filter(Boolean).join('\n') }; },
    onCaption: () => {},
    onFacts: patch => { craft = { ...craft, ...patch }; },
    onCosts: patch => { costs = { ...costs, ...patch }; },
    onTurn: (convo, source, text) => turns.push({ len: convo.length, source, text }),
    onComplete: () => { completed++; },
    getState: () => ({ craft, costs }),
    send: msg => sent.push(msg),
    fail: () => { throw new Error('unexpected fail'); },
  });
  events.receive({ events: [
    { event_type: 'input.transcript.delta', text: 'material 200 rupees', transcription_type: 'final' },
    { event_type: 'input.transcript.stop' },
    { event_type: 'function_call', name: 'update_craft', call_id: 'b1', arguments: { material_cost: 'Rs. 200', labour_cost: '150/-', packaging_cost: '80 rupees', other_cost: '200 to 300' } },
    { event_type: 'function_call', name: 'finish_interview', call_id: 'f1', arguments: {} },
    { event_type: 'function_call', name: 'update_craft', call_id: 'b2', arguments: { product_name: 'Pot' } },
  ] });
  assert.deepEqual(costs, { material: '200', labour: '150', packaging: '80' });
  assert.equal(craft.name, 'Pot');
  assert.equal(completed, 1);
  assert.deepEqual(turns, [{ len: 1, source: 'user', text: 'material 200 rupees' }]);
  assert.equal(sent[0].result.updated, true);
  assert.deepEqual(sent[0].result.saved_fields, ['material', 'labour', 'packaging']);
  assert.deepEqual(sent[0].result.current_costs, { material: '200', labour: '150', packaging: '80' });
  assert.deepEqual(sent[2].result.current_craft.name, 'Pot');

  events.receive({ event_type: 'function_call', name: 'update_craft', call_id: 'bad1', arguments: { other_cost: 'abc' } });
  assert.equal(sent[3].is_error, true);
  assert.equal(typeof sent[3].result.error, 'string');
});

test('liveEvents separates user and model without transcript_id, handles uppercase source, delta text, wrapped function_call, and reports getDebug', () => {
  const words = [];
  const facts = {};
  const sent = [];
  const events = liveEvents({
    onWords: w => words.push(w),
    onCaption: () => {},
    onFacts: patch => Object.assign(facts, patch),
    send: msg => sent.push(msg),
    fail: () => { throw new Error('unexpected fail'); },
  });
  events.receive({ events: [
    { event_type: 'output.transcript.start', source: 'MODEL' },
    { event_type: 'output.transcript.delta', source: 'MODEL', delta: 'Cheppandi?' },
    { event_type: 'output.transcript.delta', source: 'USER', delta: 'Flower basket', transcription_type: 'final' },
    { event_type: 'output.transcript.stop' },
    { event_type: 'function_call', function_call: { id: 'w1', name: 'update_craft', arguments: { product_name: 'Flower basket' } } },
  ] });
  assert.deepEqual(words, ['Flower basket']);
  assert.deepEqual(facts, { name: 'Flower basket' });
  assert.deepEqual(sent[0].call_id, 'w1');
  const dbg = events.getDebug();
  assert.equal(dbg.eventCount, 5);
  assert.equal(dbg.userTurns, 1);
  assert.equal(dbg.modelTurns, 1);
  assert.equal(dbg.toolCalls, 1);
  assert.equal(dbg.lastTool, 'update_craft:name');
  assert.deepEqual(dbg.sources, ['model', 'user']);

  events.receive([{ hello: 'world' }, { event_type: 'output.transcript.delta', source: 'user', text: 'clay' }]);
  const dbg2 = events.getDebug();
  assert.equal(dbg2.firstKeys, 'hello');
  assert.equal(dbg2.msgCount, 7);
});

test('Photo-only drafts stay empty and reviewed facts reach the existing catalog schema', () => {
  assert.deepEqual(catalogFacts(emptyCraft), { artisan_facts: null, voice_description: '' });
  const { artisan_facts, voice_description } = catalogFacts({ name: 'Cup', materials: ' clay, slip , ', notes: '  Wheel thrown  ' }, 'Pottery');
  assert.equal(voice_description, 'Wheel thrown');
  assert.deepEqual(artisan_facts, { product_name: 'Cup', materials: ['clay', 'slip'], craft_type: 'Pottery', special_characteristics: 'Wheel thrown' });
});

test('Only an S3 website can open voice on its own bucket HTTPS origin', () => {
  for (const sep of ['.', '-']) {
    assert.equal(voiceOrigin('http://crafts.s3-website' + sep + 'ap-south-1.amazonaws.com'),
      'https://crafts.s3.ap-south-1.amazonaws.com');
  }
  for (const host of ['http://foo.test', 'http://a.s3-website.eu-west-1.amazonaws.com.evil.test', 'http://foo.test@a.s3-website.eu-west-1.amazonaws.com']) {
    assert.equal(voiceOrigin(host), null);
  }
});

test('A session request only sends the chosen language and the studio credential', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => key === 'artisan_ai_studio_token' ? 'studio' : 'other',
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/ai/live-session');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.get('Authorization'), 'Bearer studio');
    assert.deepEqual(JSON.parse(options.body), { language: 'te' });
    return Response.json({ interaction_id: 'id' });
  });
  assert.deepEqual(await requestSession('te'), { interaction_id: 'id' });
});

test('extractLiveDraft sends transcript, notes and existing fields with studio token', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => key === 'artisan_ai_studio_token' ? 'studio' : 'other',
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/ai/extract-live-draft');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.get('Authorization'), 'Bearer studio');
    assert.deepEqual(JSON.parse(options.body), {
      language: 'te',
      transcript: [{ role: 'user', text: 'plastic tho basket chesa' }],
      notes: 'plastic tho basket chesa',
      existing_craft: { name: '', materials: '', notes: 'plastic tho basket chesa' },
      existing_costs: { selling_price: '410' },
    });
    return Response.json({ product_name: 'Flower Basket', materials: ['Plastic'], craft_details: 'Handmade plastic flower basket.', costs: { selling_price: 410 } });
  });
  const res = await extractLiveDraft({
    language: 'te',
    transcript: [{ role: 'user', text: 'plastic tho basket chesa' }],
    notes: 'plastic tho basket chesa',
    craft: { name: '', materials: '', notes: 'plastic tho basket chesa' },
    costs: { selling_price: '410' },
  });
  assert.equal(res.product_name, 'Flower Basket');
  assert.deepEqual(res.materials, ['Plastic']);
});

test('Cancel while waiting for microphone access releases a late stream without opening a session', async t => {
  let grant, stops = 0, sessions = 0, ended = 0;
  const mediaDevices = { getUserMedia: () => new Promise(resolve => { grant = resolve; }) };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: mediaDevices });
  t.after(() => { delete navigator.mediaDevices; });
  const live = startLive({
    audio: { pause() {} }, getSession: () => { sessions++; }, onEnd: () => { ended++; },
  });
  live.stop();
  live.stop();
  grant({ getTracks: () => [{ stop: () => stops++ }] });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([stops, sessions, ended], [1, 0, 1]);
});
