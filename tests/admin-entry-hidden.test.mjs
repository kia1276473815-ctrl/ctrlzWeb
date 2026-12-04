// 普通用户的网页不露后台入口：只有服务器 /config.adminEntry 为 true（SSH 隧道 / 白名单内）才显示后台登录。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const section = (start, end) => { const a = source.indexOf(start), b = source.indexOf(end, a + start.length); assert(a >= 0 && b > a, `缺少实际代码 ${start}`); return source.slice(a, b); };

function realm(cfg, apiOn = true){
  const ctx = vm.createContext({
    API: {on: () => apiOn}, LIVE: {cfg}, UI: {}, ROUTES: {},
    admOn: () => false, admAllowed: () => true, protoOn: () => false,
    gate: (t, sub, btn) => `<gate>${t}|${btn}</gate>`, missing: (t) => `<missing>${t}</missing>`,
  });
  vm.runInContext(section('/* 普通用户的网页永远不露后台入口', '  const me = admMe()') + '};', ctx);   // 只取到登录门槛为止，补上函数结尾
  return ctx;
}

test('公网（服务器说不能进后台）：#admin 是不存在的页面，没有任何登录按钮', () => {
  const html = realm({adminEntry: false}).ROUTES.admin();
  assert.match(html, /<missing>页面不存在/);
  assert.doesNotMatch(html, /adm-login|后台登录|管理/);
});

test('隧道里（服务器说能进后台）：照常显示后台登录', () => {
  assert.match(realm({adminEntry: true}).ROUTES.admin(), /<gate>管理\|.*data-act="adm-login"/);
});

test('配置还没读到时只给空白占位，不闪 404 也不露入口', () => {
  for (const v of [undefined, null]){
    const html = realm({adminEntry: v}).ROUTES.admin();
    assert.doesNotMatch(html, /missing|adm-login|管理/);
  }
});

test('原型演示模式（没连后端）不受影响', () => {
  assert.match(realm({}, false).ROUTES.admin(), /<gate>管理/);
});

test('读配置：旧后端没有这个字段或读取失败，一律当作不能进后台', () => {
  const body = section('async function liveCfg(){', 'ACTIONS[\'trade-retry\']');
  assert.match(body, /LIVE\.cfg\.adminEntry=null;/);
  assert.match(body, /adminEntry:cfg\?\.adminEntry === true/);
  assert.match(body, /TRADE\.status='failed'; LIVE\.cfg\.adminEntry=false;/);
});

test('侧边菜单的「进入后台」和两个登录入口都先看 admEntry()', () => {
  assert.match(source, /LIVE\.staffEmail && admEntry\(\) \? `<button class="drw-sw" data-act="adm-login">/);
  assert.match(source, /ACTIONS\['adm-login'\] = async \(\) => \{\n    if \(API\.on\(\) && !admEntry\(\)\) return;/);
  assert.match(source, /function admLoginSheet\(\)\{ if \(API\.on\(\) && !admEntry\(\)\) return;/);
});
