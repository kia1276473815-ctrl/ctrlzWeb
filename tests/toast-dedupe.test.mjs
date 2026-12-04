// 提示条去重：同一句还在屏幕上时不叠加，只重新计时；带撤销的照常各自一条。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = source.indexOf('function toast('), b = source.indexOf('let _sheetClean', a);
assert(a >= 0 && b > a, '缺少 toast 函数');

function realm(){
  const timers = new Map(), sounds = [], pops = []; let id = 0;
  const box = {children: [], appendChild(el){ el.isConnected = true; this.children.push(el); }};
  const make = () => ({dataset: {}, style: {}, isConnected: false, set innerHTML(v){ this.html = v; }, remove(){ this.isConnected = false; box.children.splice(box.children.indexOf(this), 1); }, addEventListener(){}});
  const ctx = vm.createContext({
    document: {createElement: make}, $: s => s === '#toasts' ? box : {addEventListener(){}}, IC: {check: 'c', x: 'x'},
    sfx: s => sounds.push(s), clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)), isMob: () => false,
    fxPop: el => pops.push(el), setTimeout: fn => { timers.set(++id, fn); return id; }, clearTimeout: t => timers.delete(t), String,
  });
  vm.runInContext(source.slice(a, b), ctx);
  return {ctx, box, timers, sounds, pops, flush(){ const fns = [...timers.values()]; timers.clear(); fns.forEach(f => f()); }};
}

test('同一句提示在屏幕上时只保留一条，并重新计时、只响一次', () => {
  const h = realm();
  const first = h.ctx.toast('连不上服务器，检查一下网络', 'orange', 'x');
  for (let i = 0; i < 5; i++) assert.equal(h.ctx.toast('连不上服务器，检查一下网络', 'orange', 'x'), first);
  assert.equal(h.box.children.length, 1);
  assert.equal(h.sounds.length, 1);
  assert.equal(h.pops.length, 5);
  assert.equal(h.timers.size, 1, '旧计时器被替换，不会提前消失');
});

test('文字、颜色不同或带撤销的提示照常各自显示', () => {
  const h = realm();
  h.ctx.toast('已保存');
  h.ctx.toast('已保存', 'orange', 'x');
  h.ctx.toast('别的提示');
  h.ctx.toast('评论已删除', 'green', 'check', {undo(){}});
  h.ctx.toast('评论已删除', 'green', 'check', {undo(){}});
  assert.equal(h.box.children.length, 5);
});

test('上一条开始淡出后，同一句会重新显示一条新的', () => {
  const h = realm();
  const first = h.ctx.toast('连不上服务器，检查一下网络', 'orange', 'x');
  h.flush();
  assert.equal(first.dataset.out, 1);
  const second = h.ctx.toast('连不上服务器，检查一下网络', 'orange', 'x');
  assert.notEqual(second, first);
});
