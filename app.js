'use strict';

/* ============================================================
   核价申诉台 · 申诉工作台
   数据只存在浏览器 localStorage，不上传服务器。
   ============================================================ */

const KEYS = {
  draft: 'temu_appeal_draft_v1',
  records: 'temu_appeal_records_v1',
  load: 'temu_load_record_v1',
};

const REASONS = {
  diff: '非同款（材质、规格、套装件数存在实质差异）',
  cost: '成本上涨（原材料、头程或汇率上涨）',
  craft: '工艺升级（功能与质检标准高于比对商品）',
  bundle: '组合装（件数多于比对商品）',
  package: '包装升级（礼盒、加固或独立包装）',
};

const EVIDENCE = [
  { id: 'po', label: '采购单 / 供应商报价单（含日期）' },
  { id: 'invoice', label: '采购发票或对公转账记录' },
  { id: 'product', label: '产品实拍（正面、侧面、细节）' },
  { id: 'package', label: '包装实拍（含唛头、装箱单）' },
  { id: 'material', label: '材质或克重证明（检测报告、标签）' },
  { id: 'links', label: '竞品链接 3 条以上（可正常打开）' },
  { id: 'freight', label: '头程物流账单或报价' },
  { id: 'history', label: '历史成交 / 报价记录截图' },
];

const SAMPLE_A = {
  name: '不锈钢沥水收纳篮',
  sku: 'TEMU-KT-0142',
  category: '厨房小件',
  purchase: 6, packaging: 0.5, freight: 1.2, commission: 0, returnRate: 3, margin: 12,
  declared: 8, system: 4.5,
  myMaterial: '304 不锈钢（0.6mm 板厚）',
  mySpec: '32×22×12cm / 容量 6.5L',
  myCount: '3 件套（篮体、接水盘、隔板）',
  myCraft: 'R 角打磨、电解除油，通过 24 小时盐雾测试',
  competitors: [
    { link: 'https://detail.1688.com/offer/6825104731.html', price: 3.2, material: '201 不锈钢（0.4mm 板厚）', spec: '28×18×10cm / 容量 5L', count: '单件，不含接水盘' },
    { link: 'https://item.taobao.com/item.htm?id=725104839201', price: 5.8, material: '304 不锈钢（0.5mm 板厚）', spec: '30×20×11cm / 容量 5.8L', count: '两件套（含沥水篮、接水盘）' },
    { link: '', price: null, material: '', spec: '', count: '' },
  ],
  reason: 'diff',
  extraNote: '本款为今年新款，篮体加厚并附接水盘；供应商 9 月对 304 卷料调价，同规格采购价由 5.4 元涨至 6.0 元，调价函已附。',
  evidence: { po: true, invoice: true, product: true, package: true, material: true, links: true, freight: false, history: false },
};

const SAMPLE_B = {
  name: '半入耳式蓝牙耳机（白牌）',
  sku: 'TEMU-3C-0917',
  category: '数码配件',
  purchase: 15, packaging: 1.2, freight: 1.8, commission: 0, returnRate: 5, margin: 15,
  declared: 22, system: 16,
  myMaterial: 'ABS＋PC 外壳，13mm 动圈单元',
  mySpec: '单耳 4.2g，综合续航 24 小时（含充电仓）',
  myCount: '耳机 ×2、充电仓、Type-C 线',
  myCraft: '蓝牙 5.4、双麦 ENC 降噪，通过 1m 跌落测试',
  competitors: [
    { link: 'https://detail.1688.com/offer/7100293845.html', price: 14.5, material: 'ABS 外壳，10mm 动圈', spec: '单耳 4.0g，综合续航 18 小时', count: '耳机 ×2、充电仓' },
    { link: 'https://item.taobao.com/item.htm?id=6982011735', price: 19.9, material: 'ABS＋PC 外壳，13mm 动圈', spec: '单耳 4.2g，综合续航 20 小时', count: '耳机 ×2、充电仓、数据线' },
    { link: '', price: null, material: '', spec: '', count: '' },
  ],
  reason: 'diff',
  extraNote: '被驳回 3 次，系统只按最低价的同外观款比价；本款用的是蓝牙 5.4 芯片和双麦降噪，外壳模具也是独立开模。检测报告编号已附在材料里。',
  evidence: { po: true, invoice: false, product: true, package: false, material: true, links: true, freight: false, history: false },
};

/* ---------- 工具 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const n = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const fmt = (v) => {
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const money = (v) => (Number.isFinite(v) ? '¥' + fmt(v) : '—');
const pct = (v) => (Number.isFinite(v) ? `${Number(v.toFixed(2))}%` : '—');
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const titleCaseKey = (k) => k.charAt(0).toUpperCase() + k.slice(1);

/**
 * 比较两个字段值是否指向同一件事。
 * 全角/半角、空格、顿号写法不同不算差异；一边只是把另一边写得更细（多 6 个字以内，
 * 如「13mm 动圈」vs「13mm 动圈单元」）也不算。多出的是实打实的一件东西（如多一根线）才算。
 * 这是启发式：结果只用于给出建议，最终由卖家在导出前自己核一遍。
 */
const normValue = (value) => String(value || '')
  .toLowerCase()
  .replace(/[＋+]/g, '+')
  .replace(/[（(]/g, '(')
  .replace(/[）)]/g, ')')
  .replace(/[、，,;；/\s]/g, '')
  .replace(/[×x*]/g, 'x');

function sameValue(left, right) {
  const a = normValue(left);
  const b = normValue(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b)) return a.length - b.length <= 6;
  if (b.includes(a)) return b.length - a.length <= 6;
  return false;
}

function nowStamp() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function toast(msg, href, linkLabel) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (href ? `<a href="${esc(href)}">${esc(linkLabel || '查看')}</a>` : '');
  el.classList.add('is-on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('is-on'), 3600);
}

/* ---------- 状态 ---------- */
const COMP_KEYS = ['link', 'price', 'material', 'spec', 'count'];
const NUM_FIELDS = ['purchase', 'packaging', 'freight', 'commission', 'returnRate', 'margin', 'declared', 'system'];
const TEXT_FIELDS = ['name', 'sku', 'category', 'myMaterial', 'mySpec', 'myCount', 'myCraft', 'extraNote'];

let state = emptyState();

function emptyState() {
  return {
    cleared: true,
    name: '', sku: '', category: '厨房小件',
    purchase: null, packaging: null, freight: null, commission: null,
    returnRate: null, margin: null, declared: null, system: null,
    myMaterial: '', mySpec: '', myCount: '', myCraft: '',
    competitors: [0, 1, 2].map(() => ({ link: '', price: null, material: '', spec: '', count: '' })),
    reason: 'diff', extraNote: '',
    evidence: Object.fromEntries(EVIDENCE.map((e) => [e.id, false])),
  };
}

function readForm() {
  TEXT_FIELDS.forEach((f) => { state[f] = $('#' + f).value.trim(); });
  NUM_FIELDS.forEach((f) => {
    const raw = $('#' + f).value;
    state[f] = raw === '' ? null : Number(raw);
  });
  state.competitors = [1, 2, 3].map((i) => ({
    link: $('#c' + i + 'link').value.trim(),
    price: $('#c' + i + 'price').value === '' ? null : Number($('#c' + i + 'price').value),
    material: $('#c' + i + 'material').value.trim(),
    spec: $('#c' + i + 'spec').value.trim(),
    count: $('#c' + i + 'count').value.trim(),
  }));
  const checked = $('input[name="reason"]:checked');
  state.reason = checked ? checked.value : 'diff';
  state.evidence = Object.fromEntries(EVIDENCE.map((e) => [e.id, $('#ev-' + e.id).checked]));
}

function writeForm(s) {
  TEXT_FIELDS.forEach((f) => { $('#' + f).value = s[f] == null ? '' : s[f]; });
  NUM_FIELDS.forEach((f) => { $('#' + f).value = s[f] == null ? '' : s[f]; });
  [1, 2, 3].forEach((i) => {
    const c = s.competitors[i - 1] || {};
    COMP_KEYS.forEach((k) => {
      $('#c' + i + k).value = c[k] == null ? '' : c[k];
    });
  });
  $$('input[name="reason"]').forEach((el) => { el.checked = el.value === s.reason; });
  EVIDENCE.forEach((e) => { $('#ev-' + e.id).checked = Boolean(s.evidence && s.evidence[e.id]); });
}

/* ---------- 计算 ---------- */
const DIMS = [
  ['material', '材质'],
  ['spec', '规格尺寸'],
  ['count', '套装件数'],
];

function calc(s) {
  const direct = n(s.purchase) + n(s.packaging) + n(s.freight);
  const rate = clamp((n(s.commission) + n(s.returnRate)) / 100, 0, 0.95);
  const base = 1 - rate;
  const marginRate = clamp(n(s.margin) / 100, 0, 0.9);
  const breakEven = base > 0.02 ? direct / base : NaN;
  const target = base - marginRate > 0.02 ? direct / (base - marginRate) : NaN;

  const declared = n(s.declared);
  const system = n(s.system);
  const profitDeclared = declared > 0 ? declared * base - direct : NaN;
  const marginDeclared = declared > 0 ? (profitDeclared / declared) * 100 : NaN;
  const profitSystem = system > 0 ? system * base - direct : NaN;
  const marginSystem = system > 0 ? (profitSystem / system) * 100 : NaN;

  const comps = s.competitors
    .map((c, i) => ({ ...c, id: i + 1 }))
    .filter((c) => c.link || c.material || c.spec || c.count || n(c.price) > 0);

  const diffDims = DIMS.map(([key, label]) => {
    const my = String(s['my' + titleCaseKey(key)] || '').trim();
    const cells = comps.map((c) => ({ id: c.id, value: String(c[key] || '').trim() }));
    const different = my !== '' && cells.some((cell) => cell.value !== '' && !sameValue(my, cell.value));
    return { key, label, my, different, cells };
  });
  const diffCount = diffDims.filter((d) => d.different).length;

  const checked = EVIDENCE.filter((e) => s.evidence && s.evidence[e.id]);
  const missing = EVIDENCE.filter((e) => !(s.evidence && s.evidence[e.id]));

  return {
    direct, rate, base, breakEven, target,
    declared, system,
    profitDeclared, marginDeclared, profitSystem, marginSystem,
    comps, diffDims, diffCount,
    diffLabels: diffDims.filter((d) => d.different).map((d) => d.label),
    checked, missing,
    completeness: checked.length / EVIDENCE.length,
  };
}

function recommendReason(s, c) {
  if (c.diffCount >= 2) return 'diff';
  if (parseCount(s.myCount) >= 2) return 'bundle';
  if (s.myCraft) return 'craft';
  if (c.comps.length) return 'diff';
  return 'cost';
}

function parseCount(str) {
  const m = String(str || '').match(/\d+/);
  return m ? Number(m[0]) : 0;
}

function isEmpty(s) {
  return !(n(s.declared) > 0) && !(n(s.system) > 0) && !(n(s.purchase) > 0);
}

/* ---------- 结论判断 ---------- */
function verdictOf(s, c) {
  if (!(c.declared > 0) || !(c.system > 0)) {
    return {
      level: 'empty', tag: '等待数据', tagClass: 'tag-plain',
      title: '填入申报价和系统建议价，马上知道这一单值不值得申诉',
      sub: '工具会把采购、包装、头程、扣点和退货损耗折算成保本价，再对比系统给的价格。低于保本价就是亏本供货，这是二次核价最硬的一条理由。',
    };
  }
  if (!Number.isFinite(c.breakEven)) {
    return {
      level: 'danger', tag: '先修成本', tagClass: 'tag-danger',
      title: '扣点和退货损耗加起来超过 100%，成本算不出来',
      sub: '先把扣点或退货损耗调到合理值，再看结论。',
    };
  }
  if (c.system < c.breakEven - 0.005) {
    const loss = -c.profitSystem;
    const gap = c.breakEven - c.system;
    const declaredLine = c.declared < c.breakEven
      ? `你的申报价 ${money(c.declared)} 本身也已经低于保本价，先改申报价再申诉。`
      : `你的申报价 ${money(c.declared)} 单件净利只有 ${money(c.profitDeclared)}，能下调的空间几乎没有。`;
    return {
      level: 'danger', tag: '建议申诉 · 成本倒挂', tagClass: 'tag-danger',
      title: `系统建议价 ${money(c.system)}，比保本价低 ${money(gap)}`,
      sub: `按这个价供货每件亏 ${money(loss)}（未计人工和仓储）。${declaredLine}`,
    };
  }
  if (c.declared > c.system + 0.005) {
    const cut = c.declared - c.system;
    const cutPct = (cut / c.declared) * 100;
    return {
      level: 'warn', tag: '可申诉 · 利润被压', tagClass: 'tag-warn',
      title: `系统建议价 ${money(c.system)}，把你申报的 ${money(c.declared)} 压掉 ${money(cut)}`,
      sub: `压价幅度 ${pct(cutPct)}。按系统价还能保本，剩 ${money(c.profitSystem)}／件，净利率 ${pct(c.marginSystem)}，低于你设的 ${fmt(n(s.margin))}%。申诉重点不是亏本，是利润被压到目标线下。`,
    };
  }
  return {
    level: 'ok', tag: '不必申诉', tagClass: 'tag-ok',
    title: `系统建议价 ${money(c.system)} 已覆盖成本和目标利润`,
    sub: `保本价 ${money(c.breakEven)}，目标价 ${money(c.target)}。这一单可以不申诉，把精力放在被压价的 SKU 上。`,
  };
}

/* ---------- 渲染：结论与区间 ---------- */
function renderVerdict(s, c) {
  const v = verdictOf(s, c);
  const box = $('#verdict');
  box.className = 'verdict is-' + v.level;
  $('#verdictTitle').textContent = v.title;
  $('#verdictSub').textContent = v.sub;
  const tag = $('#verdictTag');
  tag.className = 'tag ' + v.tagClass;
  tag.textContent = v.tag;
  $('#verdictMetaText').textContent = isEmpty(s)
    ? '填写左侧成本卡，右侧申诉包会同步生成'
    : [s.name || '未命名商品', s.sku || '未填 SKU', s.category].filter(Boolean).join(' · ');

  const hasCost = c.direct > 0;
  $('#statBreakEven').textContent = hasCost && Number.isFinite(c.breakEven) ? money(c.breakEven) : '—';
  $('#statTarget').textContent = hasCost && Number.isFinite(c.target) ? money(c.target) : '—';
  $('#statSystem').textContent = c.system > 0 ? money(c.system) : '—';

  const gapWrap = $('#statGapWrap');
  if (!(c.system > 0) || !Number.isFinite(c.profitSystem)) {
    gapWrap.className = '';
    $('#statGapLabel').textContent = '按系统价单件亏损';
    $('#statGap').textContent = '—';
  } else if (c.profitSystem < 0) {
    gapWrap.className = 'is-danger';
    $('#statGapLabel').textContent = '按系统价单件亏损';
    $('#statGap').textContent = '−' + money(-c.profitSystem);
  } else {
    gapWrap.className = 'is-ok';
    $('#statGapLabel').textContent = '按系统价单件净利';
    $('#statGap').textContent = '+' + money(c.profitSystem);
  }
  renderRange(s, c);
  renderFormula(s, c);
}

function renderRange(s, c) {
  const values = [c.system, c.declared, c.breakEven, c.target].filter((v) => v > 0 && Number.isFinite(v));
  const pins = [
    { id: '#pinSystem', v: c.system, label: '系统建议价', key: 'danger' },
    { id: '#pinDeclared', v: c.declared, label: '我的申报价', key: 'primary' },
    { id: '#pinBreakEven', v: c.breakEven, label: '保本价', key: 'accent' },
    { id: '#pinTarget', v: c.target, label: '目标价', key: 'muted' },
  ];

  if (values.length === 0) {
    pins.forEach((p) => { $(p.id).style.display = 'none'; });
    ['#segLoss', '#segOk', '#segHigh'].forEach((id) => { $(id).style.width = '0'; });
    $('#rangeKeys').innerHTML = '';
    $('#rangeNote').textContent = '填完成本卡，这里会标出系统价、你的申报价和保本价的位置。';
    return;
  }

  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.2 || Math.max(hi * 0.2, 1);
  lo = Math.max(0, lo - pad);
  hi = hi + pad;
  const rangePct = (v) => clamp(((v - lo) / (hi - lo)) * 100, 0, 100);

  const bePct = rangePct(c.breakEven);
  const targetPct = Number.isFinite(c.target) ? rangePct(c.target) : 100;
  $('#segLoss').style.left = '0%';
  $('#segLoss').style.width = bePct + '%';
  $('#segOk').style.left = bePct + '%';
  $('#segOk').style.width = Math.max(0, targetPct - bePct) + '%';
  $('#segHigh').style.left = targetPct + '%';
  $('#segHigh').style.width = Math.max(0, 100 - targetPct) + '%';

  pins.forEach((p) => {
    const el = $(p.id);
    if (!(p.v > 0) || !Number.isFinite(p.v)) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.left = rangePct(p.v) + '%';
    el.title = `${p.label} ${money(p.v)}`;
  });

  $('#rangeKeys').innerHTML = pins
    .filter((p) => p.v > 0 && Number.isFinite(p.v))
    .map((p) => `<span class="k-${p.key}"><i></i>${p.label} <b>${money(p.v)}</b></span>`)
    .join('');

  const bits = [];
  if (c.system > 0 && Number.isFinite(c.breakEven)) {
    bits.push(c.system < c.breakEven
      ? `系统价距保本价还差 <strong>${money(c.breakEven - c.system)}</strong>`
      : `系统价高出保本价 <strong>${money(c.system - c.breakEven)}</strong>`);
  }
  if (c.declared > 0 && Number.isFinite(c.profitDeclared)) {
    bits.push(`按申报价 ${money(c.declared)} 单件净利 <strong>${money(c.profitDeclared)}</strong>（净利率 ${pct(c.marginDeclared)}）`);
  }
  if (Number.isFinite(c.target)) {
    bits.push(`要让净利率到 ${fmt(n(s.margin))}%，申报价需要 <strong>${money(c.target)}</strong>`);
  }
  $('#rangeNote').innerHTML = bits.join('；') + '。';
}

function renderFormula(s, c) {
  if (!(c.direct > 0)) {
    $('#formula').textContent = '保本价 = 单件直接成本 ÷（1 − 扣点 − 退货损耗率）。申报上限再加回你的目标净利率。';
    return;
  }
  const dom = `（1 − ${fmt(n(s.commission))}% − ${fmt(n(s.returnRate))}%）`;
  $('#formula').innerHTML =
    `保本价 = 直接成本 <strong>${money(c.direct)}</strong> ÷ ${dom} = <strong>${money(c.breakEven)}</strong>` +
    (Number.isFinite(c.target) ? `；目标价 = ÷（1 − ${fmt(n(s.commission))}% − ${fmt(n(s.returnRate))}% − ${fmt(n(s.margin))}%）= <strong>${money(c.target)}</strong>` : '');
}

/* ---------- 渲染：差异摘要 / 差异表 ---------- */
function renderDiff(s, c) {
  const box = $('#diffSummary');
  if (c.comps.length === 0) {
    box.className = 'diff-summary is-empty';
    box.textContent = '还没有可对比的竞品。至少录入 1 条链接和材质，差异表才会生成。';
  } else {
    box.className = 'diff-summary';
    const labels = c.diffLabels;
    box.innerHTML = `已录入 <strong>${c.comps.length}</strong> 个比对商品` +
      (labels.length
        ? `，识别出 <strong>${labels.length}</strong> 项实质差异：${labels.map(esc).join('、')}（自动比对，提交前自己再核一遍）`
        : '，但材质、规格、件数还没有可对比的差异，非同款理由会站不住') +
      (c.checked.some((e) => e.id === 'links') ? '' : '。竞品链接还没勾进材料清单。');
  }

  [1, 2, 3].forEach((i) => {
    const comp = s.competitors[i - 1];
    const note = $('#comp' + i + 'Note');
    const filled = comp && (comp.link || comp.material || comp.spec || comp.count || n(comp.price) > 0);
    if (!filled) {
      note.textContent = i === 1 ? '未填写' : '选填';
      return;
    }
    const bits = [];
    if (n(comp.price) > 0) bits.push(money(comp.price));
    if (comp.material) bits.push(comp.material);
    note.textContent = bits.join(' · ') || '已填写';
  });

  const pane = $('#diffTablePane');
  if (c.comps.length === 0) {
    pane.innerHTML = `<div class="empty-state" style="padding:28px 8px">
      <h3>还没有比对商品</h3>
      <p>在左侧「非同款对比」里填入竞品链接、材质、规格和件数，这里会生成可直接贴进申诉的差异表。</p>
    </div>`;
    return;
  }
  const cols = c.comps.length;
  let head = '<tr><th>对比项</th><th>本商品</th>';
  c.comps.forEach((comp) => {
    head += `<th>竞品 ${comp.id}${comp.link ? `<br><a href="${esc(comp.link)}" target="_blank" rel="noopener noreferrer" style="font-size:10.5px;font-weight:400">打开链接 ↗</a>` : ''}</th>`;
  });
  head += '</tr>';

  let rows = `<tr><th>售价</th><td class="num">${c.declared > 0 ? money(c.declared) : '—'}</td>`;
  c.comps.forEach((comp) => {
    rows += `<td class="num">${n(comp.price) > 0 ? money(comp.price) : '<span class="muted">—</span>'}</td>`;
  });
  rows += '</tr>';

  c.diffDims.forEach((d) => {
    rows += `<tr><th>${d.label}</th><td>${d.my || '<span class="muted">未填</span>'}</td>`;
    c.comps.forEach((comp, idx) => {
      const cell = d.cells[idx];
      const val = cell.value;
      const isDiff = d.different && val !== '' && d.my && !sameValue(d.my, val);
      rows += `<td class="${isDiff ? 'is-diff' : ''} ${val ? '' : 'empty-cell'}">${val ? esc(val) : '—'}</td>`;
    });
    rows += '</tr>';
  });

  pane.innerHTML = `<div class="diff-table-wrap"><table class="diff-table">
    <thead>${head}</thead><tbody>${rows}</tbody></table></div>
    <p class="muted" style="font-size:11.5px;margin-top:10px;line-height:1.7">
      黄色底纹是可量化的差异。${cols < 3 ? '再补 1–2 条链接会更稳：后台通常按最低价的同款比价，多条链接能证明定价区间。' : '链接必须能被买手打开，失效链接会被直接驳回。'}
    </p>`;
}

/* ---------- 渲染：材料清单 ---------- */
function buildEvidenceInputs() {
  const list = $('#evidenceList');
  if (!list || list.children.length) return;
  list.innerHTML = EVIDENCE.map((e) => `
    <label class="evidence-item">
      <input type="checkbox" id="ev-${e.id}">
      <i class="ev-box" aria-hidden="true"></i>
      <span>${esc(e.label)}</span>
    </label>`).join('');
}

function renderEvidence(s) {
  const checkedCount = EVIDENCE.filter((e) => s.evidence[e.id]).length;
  $('#evCount').textContent = `${checkedCount} / ${EVIDENCE.length}`;
  $('#evBar').style.width = (checkedCount / EVIDENCE.length) * 100 + '%';

  const pane = $('#evidencePane');
  pane.innerHTML = EVIDENCE.map((e) => {
    const ok = Boolean(s.evidence[e.id]);
    return `<li class="${ok ? 'ok' : 'miss'}">
      <span class="mark" aria-hidden="true">${ok ? '✓' : '·'}</span>
      <span>${esc(e.label)}${ok ? '' : '<span class="muted">（待补）</span>'}</span>
    </li>`;
  }).join('');
}

/* ---------- 申诉文本模型 ---------- */
function docModel(s, c) {
  const attempt = nextAttempt(s.sku);
  const sections = [];

  sections.push({
    h: '一、核价信息',
    blocks: [{
      t: 'kv',
      rows: [
        ['商品名称', s.name || '—'],
        ['SKU / 类目', `${s.sku || '—'} / ${s.category || '—'}`],
        ['本次申报价', money(c.declared) + '／件'],
        ['系统建议价', money(c.system) + '／件'],
        ['申诉理由', REASONS[s.reason] || REASONS.diff],
      ],
    }],
  });

  // 成本
  const costRows = [
    ['采购价', fmt(n(s.purchase)), '含税到厂'],
    ['包装耗材', fmt(n(s.packaging)), '袋、盒、标签'],
    ['头程物流', fmt(n(s.freight)), '整批运费按件分摊'],
    ['单件直接成本', fmt(c.direct), '采购＋包装＋头程'],
    ['平台扣点', fmt((c.declared * n(s.commission)) / 100), `${pct(n(s.commission))} · 按申报价`],
    ['退货损耗', fmt((c.declared * n(s.returnRate)) / 100), `${pct(n(s.returnRate))} · 按申报价`],
    ['保本价', fmt(c.breakEven), '不低于此价才不亏'],
    ['目标价', fmt(c.target), `含 ${fmt(n(s.margin))}% 净利`],
  ];
  const costBlocks = [{ t: 'table', head: ['项目', '元/件', '说明'], rows: costRows }];
  costBlocks.push({ t: 'p', text: `按本次申报价 ${money(c.declared)} 计算，单件净利 ${money(c.profitDeclared)}，净利率 ${pct(c.marginDeclared)}（未计仓储、人工与广告）。` });
  if (c.system > 0) {
    if (c.profitSystem < 0) {
      costBlocks.push({ t: 'p', text: `按系统建议价 ${money(c.system)} 计算，单件亏损 ${money(-c.profitSystem)}，比保本价低 ${money(c.breakEven - c.system)}，无法按该价格供货。` });
    } else {
      costBlocks.push({ t: 'p', text: `按系统建议价 ${money(c.system)} 计算，单件净利 ${money(c.profitSystem)}，净利率 ${pct(c.marginSystem)}，低于目标净利率 ${fmt(n(s.margin))}%。` });
    }
  }
  sections.push({ h: '二、成本构成', blocks: costBlocks });

  // 理由
  const reasonBlocks = [];
  const reasonTitle = {
    diff: '三、非同款说明',
    cost: '三、成本上涨说明',
    craft: '三、工艺与质检说明',
    bundle: '三、组合装说明',
    package: '三、包装说明',
  }[s.reason] || '三、理由说明';

  if (s.reason === 'diff') {
    const items = [];
    c.diffDims.forEach((d) => {
      if (!d.different || !d.my) return;
      const parts = [];
      c.comps.forEach((comp, idx) => {
        const v = d.cells[idx].value;
        if (!v) return;
        parts.push(`比对商品 ${comp.id}（${n(comp.price) > 0 ? money(comp.price) : '链接见材料'}）为 ${v}`);
      });
      if (parts.length) items.push(`${d.label}：本商品为 ${d.my}；${parts.join('；')}。`);
    });
    if (items.length) {
      reasonBlocks.push({ t: 'p', text: '经比对，本商品与系统用于比价的商品在以下维度存在实质差异，不能按同款最低价核价：' });
      reasonBlocks.push({ t: 'ol', items });
    } else {
      reasonBlocks.push({ t: 'p', text: '本商品在材质、工艺与包装上高于系统比对商品，具体差异与成本影响见补充说明及所附材料。请按材料中的实际规格复核。' });
    }
    if (s.myCraft) {
      reasonBlocks.push({ t: 'p', text: `工艺与质检：${s.myCraft}。` });
    }
    if (!s.myCraft && !items.length && !s.extraNote) {
      reasonBlocks.push({ t: 'p', text: '（该理由目前缺少具体差异描述，建议补充材质、规格、件数或工艺说明后再提交。）' });
    }
  } else if (s.reason === 'cost') {
    reasonBlocks.push({ t: 'p', text: `本商品的采购与头程成本已发生变化：采购价 ${money(n(s.purchase))}／件，包装耗材 ${money(n(s.packaging))}／件，头程物流 ${money(n(s.freight))}／件，单件直接成本 ${money(c.direct)}。` });
    if (s.extraNote) reasonBlocks.push({ t: 'p', text: s.extraNote });
    reasonBlocks.push({ t: 'p', text: '上述成本按当前实际采购与物流口径核算，调价函、采购单与物流账单已列入材料清单，可随时核验。' });
  } else if (s.reason === 'craft') {
    reasonBlocks.push({ t: 'p', text: `本商品的工艺与质检标准为：${s.myCraft || '见补充说明'}。与系统比对商品相比，本商品在用料与检测项上有额外投入。` });
    const comp = c.comps[0];
    if (comp) {
      reasonBlocks.push({ t: 'p', text: `比对商品 ${comp.id} 的材质为 ${comp.material || '未标注'}，本商品为 ${s.myMaterial || '见补充说明'}。` });
    }
    if (s.extraNote) reasonBlocks.push({ t: 'p', text: s.extraNote });
  } else if (s.reason === 'bundle') {
    const count = parseCount(s.myCount) || 1;
    reasonBlocks.push({ t: 'p', text: `本商品为 ${s.myCount || count + ' 件套'}，比对商品为 ${c.comps[0] && c.comps[0].count ? c.comps[0].count : '单件'}。按本次申报价 ${money(c.declared)} 折算，套装内单件价格约 ${money(c.declared / count)}。` });
    if (s.extraNote) reasonBlocks.push({ t: 'p', text: s.extraNote });
  } else {
    reasonBlocks.push({ t: 'p', text: `本商品包装耗材为 ${money(n(s.packaging))}／件，采用独立包装，含内衬、标签与外箱加固。比对商品多为简易包装，包装与人工成本低于本商品。` });
    if (s.extraNote) reasonBlocks.push({ t: 'p', text: s.extraNote });
  }
  sections.push({ h: reasonTitle, blocks: reasonBlocks });

  // 诉求
  const askBlocks = [{ t: 'p', text: `申请按本次申报价 ${money(c.declared)}／件核价。` }];
  if (c.diffCount > 0) {
    askBlocks.push({ t: 'p', text: `本商品与比对商品存在 ${c.diffCount} 项实质差异（${c.diffLabels.join('、')}），差异与成本构成均有对应材料。` });
  }
  if (c.checked.length >= 3) {
    askBlocks.push({ t: 'p', text: `已备材料 ${c.checked.length} 项，包括${c.checked.slice(0, 3).map((e) => e.label.split('（')[0]).join('、')}等，可随时补充提供。` });
  } else {
    askBlocks.push({ t: 'p', text: '相关采购、实拍与竞品材料正在整理，将按平台要求一并提供。' });
  }
  sections.push({ h: '四、诉求', blocks: askBlocks });

  // 材料清单（只列已备）
  if (c.checked.length) {
    sections.push({
      h: '五、材料清单',
      blocks: [{ t: 'ol', items: c.checked.map((e) => e.label) }],
    });
  }

  return {
    title: 'TEMU 二次核价申诉说明',
    meta: `商品：${s.name || '—'}　SKU：${s.sku || '—'}　类目：${s.category || '—'}`,
    subMeta: `申诉材料 v${attempt} · 生成于 ${nowStamp()}`,
    sections,
    footer: '以上信息与材料由卖家提供，真实可核。本说明不包含对审核结果的承诺。',
  };
}

function nextAttempt(sku) {
  if (!sku) return 1;
  const records = loadRecords();
  const rec = records.find((r) => r.sku === sku);
  if (!rec) return 1;
  const history = Array.isArray(rec.history) ? rec.history.length : 0;
  return Math.max(1, history + 1);
}

/* ---------- 渲染：申诉正文 ---------- */
function renderAppeal(s, c) {
  if (isEmpty(s)) {
    $('#appealDoc').innerHTML = `<div class="preview-empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h4"/></svg>
      <h3>填完成本卡，申诉包自动生成</h3>
      <p>正文会按你选的申诉理由，把成本构成、非同款差异和材料清单串成一份可以直接提交的说明。</p>
      <ul>
        <li>保本价和可申报区间</li>
        <li>三档成本构成明细</li>
        <li>可复制的申诉正文与差异表</li>
      </ul>
    </div>`;
    renderHints(s, c);
    return;
  }
  const model = docModel(s, c);
  const html = [`<div class="doc-title">${esc(model.title)}<span>${esc(model.subMeta)}</span></div>`];
  model.sections.forEach((sec) => {
    html.push(`<h4>${esc(sec.h)}</h4>`);
    sec.blocks.forEach((b) => {
      if (b.t === 'kv') {
        b.rows.forEach(([k, v]) => {
          html.push(`<div class="kv"><b>${esc(k)}</b><span>${esc(v)}</span></div>`);
        });
      } else if (b.t === 'p') {
        html.push(`<p>${esc(b.text)}</p>`);
      } else if (b.t === 'ol') {
        html.push('<ol>' + b.items.map((it) => `<li>${esc(it)}</li>`).join('') + '</ol>');
      } else if (b.t === 'table') {
        html.push('<table><thead><tr>' + b.head.map((h) => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>' +
          b.rows.map((r) => '<tr>' + r.map((cell, i) => `<td class="${i === 1 ? 'num' : ''}">${esc(cell)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>');
      }
    });
  });
  $('#appealDoc').innerHTML = html.join('');
  renderHints(s, c);
}

function renderHints(s, c) {
  const box = $('#appealHint');
  if (!box) return;
  if (isEmpty(s)) { box.innerHTML = ''; box.hidden = true; return; }
  const hints = [];
  const reasons = recommendReason(s, c);
  if (c.comps.length && c.diffCount >= 2 && s.reason !== 'diff') {
    hints.push(`你录入了 ${c.diffCount} 项实质差异（${c.diffLabels.join('、')}），选「非同款」比现在的理由更站得住。`);
  }
  if (s.reason === 'diff' && c.diffCount === 0 && c.comps.length) {
    hints.push('没有识别到材质、规格或件数差异，选「非同款」容易被直接驳回。先把差异写具体，或换理由。');
  }
  if ((s.reason === 'cost' || s.reason === 'craft' || s.reason === 'package') && !s.extraNote) {
    hints.push('补充说明还是空的。买手只看成本数字很难判断，写上调价依据或具体检测项。');
  }
  if (c.missing.length > 0 && c.checked.length < 6) {
    hints.push(`还有 ${c.missing.length} 项材料没勾选：${c.missing.slice(0, 3).map((e) => e.label.split('（')[0]).join('、')}…补齐再导出更稳。`);
  }
  if (c.system > 0 && c.system >= c.breakEven && s.reason === 'diff') {
    hints.push('系统价没有低于保本价，用「非同款」申诉收益有限；这类单子更适合谈利润空间，而不是喊亏本。');
  }

  if (!hints.length) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = hints.slice(0, 2).map((h) => `<div class="hint-strip">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><circle cx="12" cy="12" r="9"/></svg>
      <span>${esc(h)}</span>
    </div>`).join('') +
    (reasons === 'diff' && s.reason !== 'diff' ? `<button class="hint-action" data-use-reason="diff">改用「非同款」</button>` : '');
}

/* ---------- 渲染：组合装 ---------- */
function renderBundle(s, c) {
  const body = $('#bundleBody');
  if (!(n(s.purchase) > 0) || !Number.isFinite(c.breakEven)) {
    body.innerHTML = `<tr><td colspan="5" class="muted" style="padding:12px 0">填入采购价和包装后，这里会算出 1／2／3 件装的价格结构。</td></tr>`;
    return;
  }
  const rows = [1, 2, 3].map((qty) => {
    const pkg = n(s.packaging) * (1 + 0.6 * (qty - 1));
    const frt = n(s.freight) * (1 + 0.85 * (qty - 1));
    const cost = n(s.purchase) * qty + pkg + frt;
    const be = cost / c.base;
    const recommend = c.base - n(s.margin) / 100 > 0.02 ? cost / (c.base - n(s.margin) / 100) : NaN;
    return { qty, cost, be, per: be / qty, recommend };
  });
  const bestPer = Math.min(...rows.map((r) => r.per));
  body.innerHTML = rows.map((r) => `<tr class="${r.per === bestPer && rows.length > 1 ? 'is-best' : ''}">
    <td>${r.qty === 1 ? '单件' : r.qty + ' 件装'}</td>
    <td>${money(r.cost)}</td>
    <td>${money(r.be)}</td>
    <td>${money(r.per)}</td>
    <td>${money(r.recommend)}</td>
  </tr>`).join('');
}

/* ---------- 纯文本版（复制 / txt） ---------- */
function docText(model) {
  const out = [model.title, model.meta, model.subMeta, ''];
  model.sections.forEach((sec) => {
    out.push(sec.h);
    sec.blocks.forEach((b) => {
      if (b.t === 'kv') b.rows.forEach(([k, v]) => out.push(`${k}：${v}`));
      if (b.t === 'p') out.push(b.text);
      if (b.t === 'ol') b.items.forEach((it, i) => out.push(`${i + 1}. ${it}`));
      if (b.t === 'table') {
        b.rows.forEach((r) => out.push(`${r[0]}：${r[1]} 元/件${r[2] ? '（' + r[2] + '）' : ''}`));
      }
    });
    out.push('');
  });
  out.push(model.footer, '');
  return out.join('\n');
}

/* ---------- 打印 ---------- */
function buildPrintSheet() {
  const c = calc(state);
  const model = docModel(state, c);
  const html = [
    `<h1>${esc(model.title)}</h1>`,
    `<div class="ps-meta"><span>${esc(model.meta)}</span><span>${esc(model.subMeta)}</span></div>`,
  ];
  model.sections.forEach((sec) => {
    html.push(`<h2>${esc(sec.h)}</h2>`);
    sec.blocks.forEach((b) => {
      if (b.t === 'kv') {
        html.push('<dl class="ps-kv">' + b.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') + '</dl>');
      } else if (b.t === 'p') {
        html.push(`<p>${esc(b.text)}</p>`);
      } else if (b.t === 'ol') {
        html.push('<ol>' + b.items.map((it) => `<li>${esc(it)}</li>`).join('') + '</ol>');
      } else if (b.t === 'table') {
        html.push('<table><thead><tr>' + b.head.map((h) => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>' +
          b.rows.map((r) => '<tr>' + r.map((cell, i) => `<td class="${i === 1 ? 'num' : ''}">${esc(cell)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>');
      }
    });
  });
  html.push(`<div class="ps-foot"><span>${esc(model.footer)}</span><span>核价申诉台 · ${esc(nowStamp())}</span></div>`);
  $('#printSheet').innerHTML = html.join('');
  return model;
}

/* ---------- 长图 ---------- */
function wrapText(ctx, text, maxW) {
  const out = [];
  String(text == null ? '' : text).split('\n').forEach((par) => {
    let line = '';
    for (const ch of par) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = ch; }
      else line = test;
    }
    out.push(line);
  });
  return out;
}

function buildImageLayout(model, s, c) {
  const W = 900;
  const PAD = 56;
  const CONTENT = W - PAD * 2;
  const measure = document.createElement('canvas').getContext('2d');
  const cmds = [];
  const FONT = '"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
  let y = 0;

  // 顶部色块
  cmds.push({ t: 'rect', x: 0, y: 0, w: W, h: 176, fill: '#0F172A' });
  cmds.push({ t: 'text', x: PAD, y: 40, text: 'TEMU 二次核价申诉说明', font: `600 14px ${FONT}`, fill: '#93A4C0' });
  cmds.push({ t: 'text', x: PAD, y: 66, text: s.name || '未命名商品', font: `700 30px ${FONT}`, fill: '#FFFFFF' });
  cmds.push({ t: 'text', x: PAD, y: 112, text: `${s.sku || '未填 SKU'} · ${s.category} · 材料 v${model.attempt || 1}`, font: `400 15px ${FONT}`, fill: '#C2CEE0' });
  cmds.push({ t: 'text', x: W - PAD, y: 112, text: `申报 ${money(c.declared)} / 系统 ${money(c.system)}`, font: `600 15px ${FONT}`, fill: '#FFFFFF', align: 'right' });

  // 结论条
  y = 176;
  const v = verdictOf(s, c);
  cmds.push({ t: 'rect', x: 0, y, w: W, h: 52, fill: v.level === 'danger' ? '#FEF3F2' : v.level === 'warn' ? '#FFF8EC' : '#E9F8F1' });
  measure.font = `600 16px ${FONT}`;
  const vText = wrapText(measure, v.title, CONTENT)[0];
  cmds.push({ t: 'text', x: PAD, y: y + 16, text: vText, font: `600 16px ${FONT}`, fill: '#0F172A' });
  y += 52 + 36;

  model.sections.forEach((sec) => {
    cmds.push({ t: 'rect', x: PAD, y: y + 3, w: 4, h: 22, fill: '#2457F5' });
    cmds.push({ t: 'text', x: PAD + 14, y, text: sec.h, font: `700 21px ${FONT}`, fill: '#0F172A' });
    y += 38;

    sec.blocks.forEach((b) => {
      if (b.t === 'kv') {
        b.rows.forEach(([k, val]) => {
          cmds.push({ t: 'text', x: PAD, y, text: k, font: `400 15px ${FONT}`, fill: '#55657D' });
          measure.font = `400 15px ${FONT}`;
          const valLines = wrapText(measure, val, CONTENT - 120);
          cmds.push({ t: 'text', x: PAD + 120, y, text: valLines[0], font: `400 15px ${FONT}`, fill: '#0F172A' });
          y += 27;
        });
        y += 8;
      } else if (b.t === 'p') {
        measure.font = `400 16px ${FONT}`;
        const lines = wrapText(measure, b.text, CONTENT);
        lines.forEach((ln) => {
          cmds.push({ t: 'text', x: PAD, y, text: ln, font: `400 16px ${FONT}`, fill: '#334155' });
          y += 28;
        });
        y += 4;
      } else if (b.t === 'ol') {
        b.items.forEach((it, i) => {
          measure.font = `400 15px ${FONT}`;
          const lines = wrapText(measure, it, CONTENT - 30);
          cmds.push({ t: 'text', x: PAD, y, text: `${i + 1}.`, font: `400 15px ${FONT}`, fill: '#6B7A90' });
          lines.forEach((ln) => {
            cmds.push({ t: 'text', x: PAD + 30, y, text: ln, font: `400 15px ${FONT}`, fill: '#334155' });
            y += 26;
          });
        });
        y += 6;
      } else if (b.t === 'table') {
        const colW = [CONTENT * 0.42, CONTENT * 0.22, CONTENT * 0.36];
        const rowPad = 11;
        const tableX = PAD;
        const rows = [b.head, ...b.rows];
        cmds.push({ t: 'rect', x: tableX, y, w: CONTENT, h: 40, fill: '#F1F5F9' });
        rows.forEach((row, ri) => {
          measure.font = ri === 0 ? `600 14px ${FONT}` : `400 14px ${FONT}`;
          const cells = row.map((cell, ci) => wrapText(measure, cell, colW[ci] - 20));
          const h = Math.max(...cells.map((cc) => cc.length)) * 22 + rowPad * 2;
          if (ri > 0) cmds.push({ t: 'line', x1: tableX, y1: y, x2: tableX + CONTENT, y2: y, stroke: '#E2E8F0' });
          let cx = tableX;
          cells.forEach((cc, ci) => {
            cc.forEach((ln, li) => {
              cmds.push({
                t: 'text', x: cx + 10, y: y + rowPad + li * 22, text: ln,
                font: ri === 0 ? `600 14px ${FONT}` : `400 14px ${FONT}`,
                fill: ri === 0 ? '#475569' : (ci === 1 ? '#0F172A' : '#334155'),
                align: ci === 1 && ri > 0 ? 'right' : 'left',
                boxW: colW[ci] - 20,
              });
            });
            cx += colW[ci];
          });
          y += h;
        });
        y += 12;
      }
    });
    y += 18;
  });

  y += 14;
  cmds.push({ t: 'line', x1: PAD, y1: y, x2: W - PAD, y2: y, stroke: '#E2E8F0' });
  y += 16;
  measure.font = `400 13px ${FONT}`;
  wrapText(measure, model.footer, CONTENT).forEach((ln) => {
    cmds.push({ t: 'text', x: PAD, y, text: ln, font: `400 13px ${FONT}`, fill: '#6B7A90' });
    y += 22;
  });
  cmds.push({ t: 'text', x: PAD, y: y + 4, text: `核价申诉台 · ${nowStamp()}`, font: `400 13px ${FONT}`, fill: '#6B7A90' });
  y += 44;

  return { cmds, height: y };
}

async function exportPng() {
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* ignore */ } }
  const c = calc(state);
  const model = docModel(state, c);
  model.attempt = nextAttempt(state.sku);
  const { cmds, height } = buildImageLayout(model, state, c);
  const W = 900;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = Math.ceil(height) * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, height);
  cmds.forEach((cmd) => {
    if (cmd.t === 'rect') {
      ctx.fillStyle = cmd.fill;
      ctx.fillRect(cmd.x, cmd.y, cmd.w, cmd.h);
    } else if (cmd.t === 'line') {
      ctx.strokeStyle = cmd.stroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cmd.x1, cmd.y1);
      ctx.lineTo(cmd.x2, cmd.y2);
      ctx.stroke();
    } else if (cmd.t === 'text') {
      ctx.font = cmd.font;
      ctx.fillStyle = cmd.fill;
      ctx.textAlign = cmd.align || 'left';
      if (cmd.align === 'right' && cmd.boxW) {
        ctx.fillText(cmd.text, cmd.x + cmd.boxW, cmd.y);
      } else if (cmd.align === 'right') {
        ctx.fillText(cmd.text, cmd.x, cmd.y);
      } else {
        ctx.fillText(cmd.text, cmd.x + 2, cmd.y);
      }
    }
  });
  const filename = `核价申诉包-${(state.sku || '未命名').replace(/[^\w\u4e00-\u9fa5-]/g, '_')}.png`;
  canvas.toBlob((blob) => {
    if (!blob) { toast('长图生成失败，可以改用导出 PDF'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('长图已生成，尺寸 1800px 宽，可直接发群或贴进申诉附件');
  }, 'image/png');
}

/* ---------- 台账 ---------- */
let recordsCache = null;
function loadRecords() {
  if (recordsCache) return recordsCache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.records) || '[]');
    recordsCache = Array.isArray(raw) ? raw : [];
  } catch (e) { recordsCache = []; }
  return recordsCache;
}

function saveToLedger() {
  const s = state;
  if (!s.sku) {
    toast('先填 SKU 编号，台账按 SKU 归集');
    $('#sku').focus();
    return;
  }
  const c = calc(s);
  const records = loadRecords();
  const idx = records.findIndex((r) => r.sku === s.sku);
  const entry = {
    ...s,
    id: s.sku,
    breakEven: Number.isFinite(c.breakEven) ? c.breakEven : null,
    target: Number.isFinite(c.target) ? c.target : null,
    diffCount: c.diffCount,
    evidenceCount: c.checked.length,
    updatedAt: Date.now(),
  };
  if (idx >= 0) {
    const old = records[idx];
    entry.result = old.result || '待提交';
    entry.feedback = old.feedback || '';
    entry.createdAt = old.createdAt;
    entry.attempts = (old.attempts || 1) + 1;
    entry.history = [...(old.history || []), { at: Date.now(), declared: s.declared, system: s.system, reason: s.reason }];
    records[idx] = entry;
  } else {
    entry.result = '待提交';
    entry.feedback = '';
    entry.createdAt = Date.now();
    entry.attempts = 1;
    entry.history = [{ at: Date.now(), declared: s.declared, system: s.system, reason: s.reason }];
    records.push(entry);
  }
  try {
    localStorage.setItem(KEYS.records, JSON.stringify(records));
    recordsCache = records;
    toast(`已存入报价台账 · 共 ${records.length} 个 SKU`, 'ledger.html', '查看台账');
  } catch (e) {
    toast('本机存储写入失败，可能是浏览器隐私模式');
  }
}

/* ---------- 事件 ---------- */
function rerender() {
  const c = calc(state);
  renderVerdict(state, c);
  renderDiff(state, c);
  renderEvidence(state);
  renderAppeal(state, c);
  renderBundle(state, c);
  updateReasonTags(state, c);
  persist();
}

let persistTimer = null;
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try { localStorage.setItem(KEYS.draft, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }, 200);
}

function updateReasonTags(s, c) {
  const rec = recommendReason(s, c);
  $$('.reason').forEach((label) => {
    const input = label.querySelector('input');
    const tag = label.querySelector('.reason-tag');
    if (!tag) return;
    const on = input.value === rec;
    tag.hidden = !on;
  });
}

function bind() {
  const onInput = (e) => {
    if (e.target.matches('input, textarea, select')) {
      readForm();
      rerender();
    }
  };
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);

  $('#btnDemo').addEventListener('click', () => {
    const next = state.sku === SAMPLE_B.sku ? SAMPLE_A : SAMPLE_B;
    loadSample(next);
    toast(`已载入示例：${next.name}`);
  });

  $('#btnReset').addEventListener('click', () => {
    if (!window.confirm('清空当前草稿？台账里已保存的记录不会删除。')) return;
    state = emptyState();
    writeForm(state);
    rerender();
    toast('草稿已清空');
  });

  $('#btnCopy').addEventListener('click', async () => {
    const text = docText(docModel(state, calc(state)));
    try {
      await navigator.clipboard.writeText(text);
      toast('申诉正文已复制，可直接贴进后台说明框');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('申诉正文已复制'); } catch (err) { toast('复制失败，请手动选择文本'); }
      ta.remove();
    }
  });

  $('#btnTxt').addEventListener('click', () => {
    const text = docText(docModel(state, calc(state)));
    const blob = new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `核价申诉包-${(state.sku || '未命名').replace(/[^\w\u4e00-\u9fa5-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('申诉正文已导出为 txt');
  });

  $('#btnPrint').addEventListener('click', () => {
    buildPrintSheet();
    setTimeout(() => window.print(), 60);
  });

  $('#btnPng').addEventListener('click', () => { exportPng(); });

  $('#btnSave').addEventListener('click', saveToLedger);

  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      ['appeal', 'diff', 'evidence'].forEach((key) => {
        const pane = $('#pane' + titleCaseKey(key));
        if (pane) pane.hidden = key !== tab.dataset.pane;
      });
    });
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-use-reason]');
    if (btn) {
      const val = btn.dataset.useReason;
      const input = $(`input[name="reason"][value="${val}"]`);
      if (input) { input.checked = true; readForm(); rerender(); toast('已改用「非同款」理由'); }
    }
  });

  window.addEventListener('beforeprint', buildPrintSheet);
}

function loadSample(sample) {
  state = JSON.parse(JSON.stringify(sample));
  state.evidence = { ...emptyState().evidence, ...sample.evidence };
  writeForm(state);
  rerender();
}

/* ---------- 初始化 ---------- */
function init() {
  buildEvidenceInputs();
  // 从台账「载入」
  try {
    const pending = localStorage.getItem(KEYS.load);
    if (pending) {
      localStorage.removeItem(KEYS.load);
      const rec = JSON.parse(pending);
      if (rec && rec.sku) {
        state = { ...emptyState(), ...rec };
        state.competitors = (rec.competitors || []).length
          ? [0, 1, 2].map((i) => ({ ...{ link: '', price: null, material: '', spec: '', count: '' }, ...(rec.competitors[i] || {}) }))
          : emptyState().competitors;
        state.evidence = { ...emptyState().evidence, ...(rec.evidence || {}) };
        writeForm(state);
        rerender();
        toast(`已从台账载入 ${rec.name || rec.sku}`);
        previewInit();
        return;
      }
    }
  } catch (e) { /* ignore */ }

  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(KEYS.draft) || 'null'); } catch (e) { draft = null; }
  if (draft && (draft.cleared || draft.name)) {
    state = { ...emptyState(), ...draft };
    state.competitors = [0, 1, 2].map((i) => ({ ...{ link: '', price: null, material: '', spec: '', count: '' }, ...((draft.competitors || [])[i] || {}) }));
    state.evidence = { ...emptyState().evidence, ...(draft.evidence || {}) };
  } else {
    state = JSON.parse(JSON.stringify(SAMPLE_A));
    state.evidence = { ...emptyState().evidence, ...SAMPLE_A.evidence };
  }
  writeForm(state);
  rerender();
  previewInit();
}

function previewInit() {
  // 提示条容器
  const pane = $('#paneAppeal');
  if (pane && !$('#appealHint')) {
    const box = document.createElement('div');
    box.id = 'appealHint';
    box.className = 'hint-stack';
    pane.insertBefore(box, pane.firstChild);
  }
  renderHints(state, calc(state));
}

document.addEventListener('DOMContentLoaded', () => { bind(); init(); });
