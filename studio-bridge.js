'use strict';

/* ============================================================
   studio-bridge.js — temu 与「创业工场·统一身份」的对接层
   1) 台账写入时自动推到云端（登录后）
   2) 登录后把云端台账合并回本机
   3) 给导出 / 保存动作打点（匿名也统计）
   产品本身逻辑一行没改，全部走 localStorage / 按钮钩子。
   ============================================================ */

(function () {
  var K_RECORDS = 'temu_appeal_records_v1';
  var pending = null;
  var timer = null;
  var pushing = false;

  function list(v) {
    try { return JSON.parse(v || '[]') || []; } catch (e) { return []; }
  }
  function count() {
    try { return list(localStorage.getItem(K_RECORDS)).length; } catch (e) { return 0; }
  }

  var seen = count();
  var nativeSet = localStorage.setItem.bind(localStorage);

  function schedule(listValue) {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (!window.Studio || !Studio.user) return;
      pushing = true;
      Studio.kv.set('records', listValue).catch(function () {}).then(function () { pushing = false; });
    }, 1400);
  }

  // 拦截台账写入：打点 + 推送
  localStorage.setItem = function (key, value) {
    nativeSet(key, value);
    if (key !== K_RECORDS) return;
    var rows = list(value);
    if (rows.length > seen && window.Studio) {
      var last = rows[rows.length - 1] || {};
      Studio.track('ledger_saved', { total: rows.length, sku: last.sku, declared: last.declared });
    }
    seen = rows.length;
    schedule(value);
  };

  // 合并云端与本机台账
  function merge(local, cloud) {
    var map = {};
    var order = [];
    (local || []).forEach(function (r) {
      if (!r || !r.id) return;
      map[r.id] = r;
      order.push(r.id);
    });
    (cloud || []).forEach(function (r) {
      if (!r || !r.id) return;
      if (!map[r.id]) { map[r.id] = r; order.push(r.id); return; }
      if ((r.updatedAt || 0) > (map[r.id].updatedAt || 0)) map[r.id] = r;
    });
    return order.map(function (id) { return map[id]; });
  }

  function syncDown() {
    if (!window.Studio || !Studio.user) return;
    Studio.kv.get('records').then(function (raw) {
      if (!raw) { schedule(localStorage.getItem(K_RECORDS) || '[]'); return; }
      var cloud = typeof raw === 'string' ? list(raw) : raw;
      var local = list(localStorage.getItem(K_RECORDS));
      if (!cloud.length) { schedule(localStorage.getItem(K_RECORDS) || '[]'); return; }
      var merged = merge(local, cloud);
      nativeSet(K_RECORDS, JSON.stringify(merged));
      seen = merged.length;
      if (merged.length > local.length) {
        if (typeof window.toast === 'function') window.toast('已合并云端台账 · 共 ' + merged.length + ' 个 SKU');
        if (typeof window.render === 'function') window.render();
      }
      if (merged.length > cloud.length) schedule(localStorage.getItem(K_RECORDS));
    }).catch(function () {});
  }

  // 导出动作打点
  function hook(id, format) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', function () {
      var skuEl = document.getElementById('sku');
      if (window.Studio) Studio.track('appeal_exported', { format: format, sku: (skuEl && skuEl.value) || '' });
    }, true);
  }

  function boot() {
    hook('btnPrint', 'print');
    hook('btnPng', 'png');
    hook('btnTxt', 'txt');
    hook('btnCopy', 'text');
    var el = document.getElementById('btnSave');
    if (el) el.addEventListener('click', function () {
      if (window.Studio) Studio.track('ledger_save_click', {});
    }, true);
    if (!window.Studio) return;
    Studio.on('auth', function (u) { if (u) syncDown(); });
    if (Studio.user) syncDown();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
