// 只许公司账号开店（2026-12-04 用户定）：后端 /me/seller.canOpen=false 时，三个开店入口都只说「暂不开放」，不再要邀请码。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const section = (start, end) => { const a = source.indexOf(start), b = source.indexOf(end, a + start.length); assert(a >= 0 && b > a, `缺少实际代码 ${start}`); return source.slice(a, b); };

function realm({apiOn = true, seller = false, canOpen} = {}){
  const sheets = [];
  const ctx = vm.createContext({
    API: {on: () => apiOn}, STATE: {seller}, LSHOP: {seller: canOpen === undefined ? null : {canOpen}}, PLAT: 0.1, IC: {arrow: "→"},
    agreeBox: () => '<agree>', sheet: html => sheets.push(html), $: () => null, sheets,
  });
  vm.runInContext(section('/* 只许公司账号开店', 'ACTIONS.sell =') + ';globalThis.out={onboarding,inviteSheet,shopClosed};', ctx);
  return ctx;
}

test('后端说不能开店：开店页、开店弹窗都只说暂不开放，没有邀请码输入框', () => {
  const c = realm({canOpen: false});
  assert.equal(c.out.shopClosed(), true);
  const page = c.out.onboarding();
  assert.match(page, /暂不开放/); assert.match(page, /只开放 CTRL Z 官方账号开店/);
  assert.doesNotMatch(page, /id="inv"|inv-check|平台只收/);
  c.out.inviteSheet('seller-upload');
  assert.match(c.sheets[0], /开店暂不开放/);
  assert.doesNotMatch(c.sheets[0], /id="inv"|apply-open/);
});

test('能开店、还没读到状态、已经是卖家、原型模式：都照常', () => {
  for (const opts of [{canOpen: true}, {}, {canOpen: false, seller: true}, {canOpen: false, apiOn: false}]){
    const c = realm(opts);
    assert.equal(c.out.shopClosed(), false, JSON.stringify(opts));
    assert.match(c.out.onboarding(), /id="inv"/, JSON.stringify(opts));
  }
});

test('发布面板的商品页也按同一个判断显示暂不开放', () => {
  const draw = section('function drawCompose(){', '    return; }');
  assert.match(draw, /: shopClosed\(\) \? `<div class="cp-inv">[^`]*开店暂不开放[^`]*SHOP_CLOSED_MSG/);
});
