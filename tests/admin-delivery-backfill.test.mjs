// 后台「内容 → 商品」的交付文件核验（回填）：只对待核验的已发布商品显示，点一次只发一次，成功后标签消失。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const section = (start, end) => { const a = source.indexOf(start), b = source.indexOf(end, a + start.length); assert(a >= 0 && b > a, `缺少实际代码 ${start}`); return source.slice(a, b); };
const esc = x => String(x ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const prod = (id, delivery, status = 'on_sale') => ({id, title: '商品' + id, price: 100, salesCount: 0, status, delivery, seller: {id: 's', name: '卖家'}, createdAt: '2026-12-01T00:00:00.000Z'});

function harness(rows, {perm = true} = {}){
  const requests = [], toasts = [], errors = [];
  let release;
  const ctx = vm.createContext({
    Map, Set, JSON, Promise, Date, encodeURIComponent,
    CUR: {key: 'admin|content'}, UI: {adf: {ct: 'prod', cs: 'all'}}, LADM: {content: rows, ctk: 'prod', ctq: 'status=all', busy: {}, reads: {}, errors: {}},
    API: {on: () => true}, STAFF: {epoch: 1, req(method, path){ requests.push([method, path]); return new Promise((ok, no) => { release = {ok, no}; }); }},
    ADMV: {content: () => 'prototype'}, ACTIONS: {},
    staffCan: p => perm && p === 'products.review', staffSession(){ const e = ctx.STAFF.epoch; return () => ctx.STAFF.epoch === e; },
    admGuard: () => true, toast: (...v) => toasts.push(v), apiFail: e => errors.push(e), rerender(){ ctx.renders++; }, renders: 0,
    esc, apiUser: u => u, uav: () => '', yuan2: x => String(x), f2y: x => x / 100, fmtDay: () => '12-01', fq: () => '',
    stTag: (t, c) => `<tag ${c}>${t}</tag>`, adH: (a, b, c) => `<h2>${a}</h2>${c}`, adQ: () => '', adSeg: () => '', ladmWait: () => 'wait',
    adminContentQuery: () => 'status=all', adminLoadContent: () => {}, rsnSheet: () => {}, adminContentChanged: () => {},
  });
  vm.runInContext(section('{ const ct0 = ADMV.content;', 'const CONTENT_WRITES=new Set();'), ctx);
  vm.runInContext(section('const CONTENT_WRITES=new Set();', 'ACTIONS.lct = b =>'), ctx);
  const button = id => ({dataset: {id}, disabled: false, textContent: '核验文件'});
  return {ctx, requests, toasts, errors, button, view: () => ctx.ADMV.content(), release: () => release};
}

test('只有待核验的已发布商品出现标签、按钮和顶部提示', () => {
  const h = harness([prod('a', 'unverified'), prod('b', 'verified'), prod('c', null, 'review')]);
  const html = h.view();
  assert.equal((html.match(/data-act="lct-bf"/g) || []).length, 1);
  assert.match(html, /data-act="lct-bf" data-id="a"/);
  assert.match(html, /文件待核验/);
  assert.match(html, /有 1 个已发布商品的交付文件还没核验/);
});

test('全部已核验或旧后端没有 delivery 字段时不显示任何核验内容', () => {
  const html = harness([prod('b', 'verified'), {...prod('d'), delivery: undefined}]).view();
  assert.doesNotMatch(html, /lct-bf|文件待核验|还没核验/);
});

test('没有商品审核权限看不到核验按钮', () => {
  const html = harness([prod('a', 'unverified')], {perm: false}).view();
  assert.doesNotMatch(html, /data-act="lct-bf"/);
});

test('点核验只发一次请求，进行中显示核验中，成功后行变为已核验', async () => {
  const rows = [prod('a', 'unverified')], h = harness(rows), b = h.button('a');
  const first = h.ctx.ACTIONS['lct-bf'](b), second = h.ctx.ACTIONS['lct-bf'](h.button('a'));
  await second;
  assert.deepEqual(h.requests, [['POST', '/admin/products/a/delivery/backfill']]);
  assert.equal(b.disabled, true);
  assert.equal(b.textContent, '核验中…');
  assert.match(h.view(), /disabled aria-busy="true">核验中…/);
  h.release().ok({versionId: 'fv1', sha256: 'x', fileSize: 1});
  await first;
  assert.equal(rows[0].delivery, 'verified');
  assert.equal(h.toasts.length, 1);
  assert.doesNotMatch(h.view(), /lct-bf|文件待核验/);
});

test('失败时提示后端原因、行保持待核验并可重试', async () => {
  const rows = [prod('a', 'unverified')], h = harness(rows);
  const run = h.ctx.ACTIONS['lct-bf'](h.button('a'));
  h.release().no({code: 'verified_delivery_required', message: '尚未启用严格交付候选模式'});
  await run;
  assert.equal(h.errors[0].code, 'verified_delivery_required');
  assert.equal(rows[0].delivery, 'unverified');
  assert.match(h.view(), /data-act="lct-bf" data-id="a" >核验文件/);
});

test('后台会话切换后迟到的成功结果不改行、不提示', async () => {
  const rows = [prod('a', 'unverified')], h = harness(rows);
  const run = h.ctx.ACTIONS['lct-bf'](h.button('a'));
  h.ctx.STAFF.epoch = 2;
  h.release().ok({versionId: 'fv1', sha256: 'x', fileSize: 1});
  await run;
  assert.equal(rows[0].delivery, 'unverified');
  assert.equal(h.toasts.length, 0);
});
