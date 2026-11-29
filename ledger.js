'use strict';

/* 报价台账：读本机 localStorage 里的 SKU 记录 */

const KEYS = {
  records: 'temu_appeal_records_v1',
  load: 'temu_load_record_v1',
  draft: 'temu_appeal_draft_v1',
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const n = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const fmt = (v) => (Number.isFinite(v) ? v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');
const money = (v) => (Number.isFinite(v) ? '¥' + fmt(v) : '—');
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const REASON_SHORT = {
  diff: '非同款',
  cost: '成本上涨',
  craft: '工艺升级',
  bundle: '组合装',
  package: '包装升级',
};

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('is-on'), 3200);
}

function readRecords() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.records) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) { return []; }
}

function writeRecords(list) {
  try {
    localStorage.setItem(KEYS.records, JSON.stringify(list));
    return true;
  } catch (e) {
    toast('本机存储写入失败，可能是浏览器隐私模式');
    return false;
  }
}

function dateText(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------- 建议 ---------- */
function adviceFor(r) {
  const history = Array.isArray(r.history) ? r.history : [];
  const attempts = history.length || r.attempts || 1;
  if (r.result === '已通过') {
    return `${money(n(r.declared))} 这一档已通过，同系列 SKU 可以拿它当报价锚点。`;
  }
  if (r.result === '已放弃') {
    return '已放弃的 SKU 留档，别再花时间重复申诉；把精力放到还有差异可讲的款上。';
  }
  if (r.result === '被驳回') {
    if (attempts >= 3) return `已报 ${attempts} 次。先停下：把最便宜的竞品买回来量材质和克重，再决定是申诉还是换品。`;
    if (n(r.evidenceCount) < 5) return `材料只勾了 ${n(r.evidenceCount)}/8。先把采购单、实拍和竞品链接补齐，再换一个理由试。`;
    return '下一轮换证据类型：补材质检测或克重照片，别再用同一批竞品链接。';
  }
  // 待提交
  if (n(r.evidenceCount) < 5) return `材料 ${n(r.evidenceCount)}/8，还没到能提交的状态，先补采购单和实拍。`;
  if (n(r.diffCount) < 2) return '实质差异不足 2 项，「非同款」很容易被驳回，先把差异写具体。';
  return '材料基本齐了，可以提交。提交后把买手原话记回来。';
}

/* ---------- 渲染 ---------- */
function render() {
  const records = readRecords().slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const total = records.length;
  const pending = records.filter((r) => r.result === '待提交').length;
  const passed = records.filter((r) => r.result === '已通过').length;
  const rejected = records.filter((r) => r.result === '被驳回').length;

  $('#statTotal').textContent = total;
  $('#statPending').textContent = pending;
  $('#statPassed').textContent = passed;
  $('#statRejected').textContent = rejected;

  const tableWrap = $('.table-scroll');
  const empty = $('#emptyState');
  if (total === 0) {
    tableWrap.hidden = true;
    empty.hidden = false;
    return;
  }
  tableWrap.hidden = false;
  empty.hidden = true;

  const tagClass = {
    '已通过': 'tag-ok',
    '被驳回': 'tag-danger',
    '待提交': 'tag-plain',
    '已放弃': 'tag-plain',
  };

  $('#ledgerBody').innerHTML = records.map((r) => {
    const be = Number.isFinite(n(r.breakEven)) && n(r.breakEven) > 0 ? n(r.breakEven) : null;
    const gap = be ? n(r.system) - be : null;
    const gapText = gap === null ? '—' : (gap < 0 ? '−' + money(-gap) : '+' + money(gap));
    const gapClass = gap !== null && gap < 0 ? 'loss' : (gap !== null ? 'gain' : '');
    const feedback = r.feedback ? `<div class="feedback-text">“${esc(r.feedback)}”</div>` : '';
    const attempts = Array.isArray(r.history) && r.history.length ? r.history.length : (r.attempts || 1);
    return `<tr>
      <td>
        <div class="sku-name">${esc(r.name || '未命名商品')}</div>
        <div class="sku-id">${esc(r.sku || '—')} · 第 ${attempts} 次报价</div>
      </td>
      <td class="n">${money(n(r.declared))}</td>
      <td class="n">${money(n(r.system))}</td>
      <td class="n">${be ? money(be) : '—'}</td>
      <td class="n ${gapClass}">${gapText}</td>
      <td style="white-space:nowrap">${esc(REASON_SHORT[r.reason] || '未填')}</td>
      <td><span class="tag ${tagClass[r.result] || 'tag-plain'}">${esc(r.result || '待提交')}</span></td>
      <td>
        ${feedback}
        <div class="advice">${esc(adviceFor(r))}</div>
      </td>
      <td>
        <div class="row-actions">
          <button class="btn btn-sm btn-ghost" data-load="${esc(r.sku)}">载入</button>
          <button class="btn btn-sm" data-result="${esc(r.sku)}">记结果</button>
          <button class="btn btn-sm btn-ghost" data-del="${esc(r.sku)}" aria-label="删除 ${esc(r.name || r.sku)}">删除</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

/* ---------- 演示数据 ---------- */
const DAY = 86400000;

function demoRecords() {
  const now = Date.now();
  return [
    {
      sku: 'TEMU-KT-0142',
      name: '不锈钢沥水收纳篮',
      category: '厨房小件',
      purchase: 6, packaging: 0.5, freight: 1.2, commission: 0, returnRate: 3, margin: 12,
      declared: 8, system: 4.5, breakEven: 7.94, target: 9.06,
      myMaterial: '304 不锈钢（0.6mm 板厚）',
      mySpec: '32×22×12cm / 容量 6.5L',
      myCount: '3 件套（篮体、接水盘、隔板）',
      myCraft: 'R 角打磨、电解除油，通过 24 小时盐雾测试',
      competitors: [
        { link: 'https://detail.1688.com/offer/6825104731.html', price: 3.2, material: '201 不锈钢（0.4mm 板厚）', spec: '28×18×10cm / 容量 5L', count: '单件，不含接水盘' },
      ],
      reason: 'diff',
      extraNote: '篮体加厚并附接水盘，供应商 9 月对 304 卷料调价。',
      evidence: { po: true, invoice: true, product: true, package: true, material: true, links: true, freight: false, history: false },
      evidenceCount: 6,
      diffCount: 3,
      result: '被驳回',
      feedback: '同款最低价 4.2，请按此价供货或下架',
      updatedAt: now - 2 * DAY,
      createdAt: now - 9 * DAY,
      attempts: 3,
      history: [
        { at: now - 9 * DAY, declared: 8, system: 4.2, reason: 'diff' },
        { at: now - 5 * DAY, declared: 7.5, system: 4.5, reason: 'diff' },
        { at: now - 2 * DAY, declared: 8, system: 4.5, reason: 'diff' },
      ],
    },
    {
      sku: 'TEMU-3C-0917',
      name: '半入耳式蓝牙耳机（白牌）',
      category: '数码配件',
      purchase: 15, packaging: 1.2, freight: 1.8, commission: 0, returnRate: 5, margin: 15,
      declared: 22, system: 16, breakEven: 18.95, target: 22.5,
      myMaterial: 'ABS＋PC 外壳，13mm 动圈单元',
      mySpec: '单耳 4.2g，综合续航 24 小时',
      myCount: '耳机 ×2、充电仓、Type-C 线',
      myCraft: '蓝牙 5.4、双麦 ENC 降噪，通过 1m 跌落测试',
      competitors: [
        { link: 'https://detail.1688.com/offer/7100293845.html', price: 14.5, material: 'ABS 外壳，10mm 动圈', spec: '单耳 4.0g，综合续航 18 小时', count: '耳机 ×2、充电仓' },
      ],
      reason: 'craft',
      extraNote: '本款用蓝牙 5.4 芯片和双麦降噪，外壳独立开模。',
      evidence: { po: true, invoice: true, product: true, package: true, material: true, links: true, freight: true, history: true },
      evidenceCount: 8,
      diffCount: 2,
      result: '已通过',
      feedback: '按 21 元核价，下批按这个口径报',
      updatedAt: now - 6 * DAY,
      createdAt: now - 14 * DAY,
      attempts: 1,
      history: [{ at: now - 6 * DAY, declared: 22, system: 16, reason: 'craft' }],
    },
  ];
}

/* ---------- 交互 ---------- */
let dialogSku = null;

function openResultDialog(sku) {
  const rec = readRecords().find((r) => r.sku === sku);
  if (!rec) return;
  dialogSku = sku;
  $('#resultSku').textContent = `${rec.name || '未命名商品'} · ${rec.sku}`;
  $('#resultSelect').value = rec.result || '待提交';
  $('#resultFeedback').value = rec.feedback || '';
  const dlg = $('#resultDialog');
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
}

function closeDialog() {
  const dlg = $('#resultDialog');
  if (typeof dlg.close === 'function') dlg.close();
  else dlg.removeAttribute('open');
  dialogSku = null;
}

function bind() {
  document.addEventListener('click', (e) => {
    const loadBtn = e.target.closest('[data-load]');
    if (loadBtn) {
      const rec = readRecords().find((r) => r.sku === loadBtn.dataset.load);
      if (!rec) return;
      try {
        localStorage.setItem(KEYS.load, JSON.stringify(rec));
        location.href = 'index.html';
      } catch (err) { toast('读取失败，请重试'); }
      return;
    }
    const resultBtn = e.target.closest('[data-result]');
    if (resultBtn) { openResultDialog(resultBtn.dataset.result); return; }
    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      const sku = delBtn.dataset.del;
      const rec = readRecords().find((r) => r.sku === sku);
      if (!rec) return;
      if (!window.confirm(`删除「${rec.name || sku}」的台账记录？删除后不能恢复。`)) return;
      writeRecords(readRecords().filter((r) => r.sku !== sku));
      render();
      toast('记录已删除');
    }
  });

  $('#btnDialogClose').addEventListener('click', closeDialog);
  $('#btnDialogCancel').addEventListener('click', closeDialog);

  $('#btnDialogSave').addEventListener('click', () => {
    if (!dialogSku) return;
    const records = readRecords();
    const idx = records.findIndex((r) => r.sku === dialogSku);
    if (idx < 0) { closeDialog(); return; }
    records[idx] = {
      ...records[idx],
      result: $('#resultSelect').value,
      feedback: $('#resultFeedback').value.trim(),
      updatedAt: Date.now(),
    };
    if (writeRecords(records)) {
      closeDialog();
      render();
      toast('结果已记录');
    }
  });

  const seed = () => {
    const existing = readRecords();
    const add = demoRecords().filter((d) => !existing.some((r) => r.sku === d.sku));
    if (!add.length) { toast('演示记录已经在台账里了'); return; }
    writeRecords([...existing, ...add]);
    render();
    toast('已载入 2 条演示记录');
  };

  $('#btnDemoRecords').addEventListener('click', seed);
  $('#btnDemoEmpty').addEventListener('click', seed);
}

function init() {
  bind();
  render();
}

document.addEventListener('DOMContentLoaded', init);
