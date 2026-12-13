/* ================================================================
   send.js ― 送信テンプレートを作るページ（4つ目のタブ）
   ----------------------------------------------------------------
   疾患を選び、軸をポチポチ選び、説明を書くと、TEMPLATE.md の形の文章ができる。
   それをコピーして Claude とのチャットに貼ると、Claude が js/ のファイルに反映する。

   ・疾患と軸は data.js と diseases フォルダから読むので、データを変えれば自動で増える
   ・書きかけの内容は、このブラウザに一時保存される（送ったら「すべて消す」で消す）
   ・送る文章の1行目に「書き方：…」（そのまま / 整える / 整えて補う）が入る
   ・app.js のあとに読み込む（DIS・AX・CATS・GENRES・DETAIL_LIST・esc などを使う）
   ================================================================ */

const SEND_KEY = "pivot-send-draft";

// 書く欄の一覧：決め手・検査と、data.js の DETAILS の項目
function sendFields() {
  return [
    { id: "k", n: "決め手", label: "決め手", h: "問診・身体所見の決め手（1行）" },
    { id: "x", n: "検査", label: "検査", h: "診断の決め手になる検査（1行）" },
    ...DETAIL_LIST.map(f => ({
      id: f.id, n: f.n, h: f.h,
      label: f.n.replace("・コンサルト", "").replace(/^(エコー|CT)所見$/, "$1")   // テンプレートでの項目名
    }))
  ];
}
// 疾患の今の内容
function currentText(d, id) {
  if (!d) return "";
  if (id === "k" || id === "x") return d[id] || "";
  return d.d && d.d[id] ? String(d.d[id]) : "";
}

/* ---- 入力中の状態（ブラウザに一時保存） ---- */
function emptyDraft() {
  return {
    id: "",                                   // 疾患ID。"__new" は新しい疾患
    nw: { n: "", l: "", g: "", t: 2 },        // 新しい疾患の情報
    add: [], del: [],                         // 軸に追加・軸から外す
    txt: {}, mode: {},                        // 各欄の文章と、追記 / 置き換え / 削除
    ax: { n: "", c: "", q: "", w: "", on: true }, // 新しい軸
    queue: []                                 // 送信リストに入れた文章
  };
}
let draft = emptyDraft();
try { const s = JSON.parse(localStorage.getItem(SEND_KEY) || "null"); if (s) draft = Object.assign(emptyDraft(), s); } catch (e) { /* 保存できない環境でも動く */ }
const saveDraft = () => { try { localStorage.setItem(SEND_KEY, JSON.stringify(draft)); } catch (e) { /* 無視 */ } };

/* ---- 書き方の指示（送る文章の1行目）。「すべて消す」でも消えないよう、別に保存する ---- */
const STYLE_KEY = "pivot-send-style";
const STYLES = [
  ["raw", "そのまま", "書き方：そのまま反映"],
  ["tidy", "整える", "書き方：整えて反映（新しい情報は足さない）"],
  ["fill", "整えて補う", "書き方：整えて、足りないところは補って反映（補った部分に〔補足〕）"]
];
let sendStyle = "fill";
try { const s = localStorage.getItem(STYLE_KEY); if (STYLES.some(x => x[0] === s)) sendStyle = s; } catch (e) { /* 無視 */ }
const styleLine = () => STYLES.find(x => x[0] === sendStyle)[2];

/* ---- 1疾患ぶんの文章を作る（TEMPLATE.md の形） ---- */
function blockText() {
  if (!draft.id) return "";
  const isNew = draft.id === "__new";
  const d = byId[draft.id];
  const name = isNew ? draft.nw.n.trim() : d ? d.n : "";
  if (!name) return "";
  const lines = [];
  if (isNew) {
    const g = GENRES.find(g => g.id === draft.nw.g);
    lines.push(`疾患：${name}（新規）`);
    if (draft.nw.l.trim()) lines.push(`図の名前：${draft.nw.l.trim()}`);
    if (g) lines.push(`ジャンル：${g.n}`);
    lines.push(`緊急度：${TIER_NAME[draft.nw.t]}`);
  } else {
    lines.push(`疾患：${name}`);
  }
  const head = lines.length;
  const axName = k => AX[k] ? AX[k].n : k;
  if (draft.add.length) lines.push(`軸に追加：${draft.add.map(axName).join("、")}`);
  if (draft.del.length) lines.push(`軸から外す：${draft.del.map(axName).join("、")}`);
  for (const f of sendFields()) {
    const m = draft.mode[f.id] || "append";
    const v = (draft.txt[f.id] || "").trim();
    if (m === "delete") lines.push(`${f.label}（削除）：`);
    else if (v) lines.push(`${f.label}${m === "replace" ? "（置き換え）" : ""}：${v}`);
  }
  if (draft.ax.n.trim()) {
    const c = CATS.find(c => c[0] === draft.ax.c);
    lines.push(`新しい軸：${draft.ax.n.trim()}`);
    if (c) lines.push(`グループ：${c[1]}`);
    if (draft.ax.q.trim()) lines.push(`聞き方：${draft.ax.q.trim()}`);
    if (draft.ax.w.trim()) lines.push(`意味：${draft.ax.w.trim()}`);
    if (draft.ax.on) lines.push(`この軸を持つ疾患：${name}`);
  }
  // 新しい疾患は、名前などだけでも送る意味がある。既存の疾患は何か書いたときだけ
  return lines.length > head || isNew ? lines.join("\n") : "";
}
const allText = () => {
  const body = [...draft.queue, blockText()].filter(Boolean).join("\n---\n");
  return body ? styleLine() + "\n\n" + body : "";
};

/* ---- 画面を描く ---- */
const sendPage = document.getElementById("sendPage");
function renderSend() {
  const isNew = draft.id === "__new";
  const d = byId[draft.id];
  let h = `<div class="sform">`;

  // 1. 疾患
  h += `<section class="sbox"><h3 class="sh">1. 疾患</h3>
    <select id="sDis" aria-label="疾患を選ぶ"><option value="">疾患を選ぶ</option>`;
  for (const g of GENRES) {
    const list = DIS.filter(x => x.g === g.id);
    if (list.length) h += `<optgroup label="${esc(g.group)}｜${esc(g.n)}">${list.map(x => `<option value="${x.id}"${x.id === draft.id ? " selected" : ""}>${esc(x.n)}</option>`).join("")}</optgroup>`;
  }
  h += `<option value="__new"${isNew ? " selected" : ""}>＋ 新しい疾患を足す</option></select>`;
  if (isNew) {
    h += `<div class="sgrid">
      <label>正式名<input id="sNwN" value="${esc(draft.nw.n)}" placeholder="例：腸重積症"></label>
      <label>図の名前（短く）<input id="sNwL" value="${esc(draft.nw.l)}" placeholder="例：腸重積"></label>
      <label>ジャンル<select id="sNwG"><option value="">選ぶ</option>${GENRES.map(g => `<option value="${g.id}"${g.id === draft.nw.g ? " selected" : ""}>${esc(g.group)}｜${esc(g.n)}</option>`).join("")}</select></label>
      <div><span class="slab">緊急度</span><div class="row">${[1, 2, 3].map(t => `<button class="schip tier" data-tier="${t}" aria-pressed="${draft.nw.t === t}">${dotHTML({ t })}${TIER_NAME[t]}</button>`).join("")}</div></div>
    </div>`;
  }
  h += `</section>`;

  if (draft.id) {
    // 2. 軸
    const has = k => !isNew && d && d.a.includes(k);
    h += `<section class="sbox"><h3 class="sh">2. 軸 <span class="small">押すと切り替わる。濃い色が今持っている軸</span></h3><dl class="saxes">`;
    for (const [cid, cname] of CATS) {
      const ks = Object.keys(AX).filter(k => AX[k].c === cid);
      if (!ks.length) continue;
      h += `<dt>${esc(cname)}</dt><dd>${ks.map(k => {
        const st = has(k) ? (draft.del.includes(k) ? "del" : "on") : (draft.add.includes(k) ? "add" : "off");
        const mark = st === "add" ? "＋ " : st === "del" ? "− " : "";
        return `<button class="sx ${st}" data-ax="${k}" aria-pressed="${st === "on" || st === "add"}">${mark}${esc(AX[k].n)}${hrMark(k)}</button>`;
      }).join("")}</dd>`;
    }
    h += `</dl>`;
    if (draft.add.length || draft.del.length) {
      h += `<p class="schg">${draft.add.length ? `<span class="tagadd">追加：${draft.add.map(k => esc(AX[k].n)).join("、")}</span>` : ""}${draft.del.length ? `<span class="tagdel">外す：${draft.del.map(k => esc(AX[k].n)).join("、")}</span>` : ""}</p>`;
    }
    h += `</section>`;

    // 3. 説明
    h += `<section class="sbox"><h3 class="sh">3. 説明 <span class="small">書いた内容は、今の文章の後ろに追記される</span></h3>`;
    for (const f of sendFields()) {
      const m = draft.mode[f.id] || "append";
      const cur = currentText(d, f.id);
      h += `<div class="sfield">
        <div class="sfh"><label for="sT_${f.id}"><b>${esc(f.n)}</b></label>
          <div class="seg3" role="group" aria-label="${esc(f.n)}の書き方">${[["append", "追記"], ["replace", "置き換え"], ["delete", "削除"]].map(([v, l]) =>
            `<button data-mode="${f.id}:${v}" aria-pressed="${m === v}"${!cur && v !== "append" ? " disabled" : ""}>${l}</button>`).join("")}</div></div>
        ${m === "delete" ? `<p class="sdelnote">今の${esc(f.n)}をすべて消す</p>` :
          `<textarea id="sT_${f.id}" data-txt="${f.id}" rows="${f.id === "k" || f.id === "x" ? 1 : 3}" placeholder="${esc(f.h || "")}">${esc(draft.txt[f.id] || "")}</textarea>`}
        ${cur ? `<details class="scur"><summary>今の内容</summary><p>${esc(cur)}</p></details>` : ""}
      </div>`;
    }
    h += `</section>`;

    // 4. 新しい軸
    h += `<details class="sbox"${draft.ax.n ? " open" : ""}><summary class="sh">4. 新しい軸を足す（なければ飛ばす）</summary>
      <div class="sgrid">
        <label>軸の名前<input id="sAxN" value="${esc(draft.ax.n)}" placeholder="例：体重減少"></label>
        <label>グループ<select id="sAxC"><option value="">選ぶ</option>${CATS.map(c => `<option value="${c[0]}"${c[0] === draft.ax.c ? " selected" : ""}>${esc(c[1])}</option>`).join("")}</select></label>
        <label>聞き方<input id="sAxQ" value="${esc(draft.ax.q)}" placeholder="例：この数か月で体重は減りましたか？"></label>
        <label>意味<input id="sAxW" value="${esc(draft.ax.w)}" placeholder="例：悪性腫瘍・慢性炎症を示唆"></label>
        <label class="scheck"><input type="checkbox" id="sAxOn"${draft.ax.on ? " checked" : ""}> この疾患にも付ける</label>
      </div></details>`;

    h += `<div class="row"><button class="btn" id="sQueue" style="margin-top:0"${blockText() ? "" : " disabled"}>送信リストに入れて、次の疾患へ</button></div>`;
  }
  h += `</div>`;

  // 右：できあがった文章
  const out = allText();
  h += `<aside class="sout">
    <h3 class="sh">送る文章</h3>
    <div><span class="slab">Claude にどう反映してもらうか</span>
      <div class="seg3 sstyle" role="group" aria-label="反映のしかた">${STYLES.map(([v, l]) => `<button data-style="${v}" aria-pressed="${sendStyle === v}">${l}</button>`).join("")}</div>
      <p class="small sstyle-note">${{ raw: "書いたとおりに入れる", tidy: "文章と表記を整える。内容は足さない", fill: "文章を整え、足りないところは一般的な内容で補う。補った部分には〔補足〕が付く" }[sendStyle]}</p>
    </div>
    ${draft.queue.length ? `<p class="small">送信リスト ${draft.queue.length}件${blockText() ? "＋入力中の1件" : ""}</p>` : ""}
    <textarea id="sOut" readonly rows="14" placeholder="左で疾患を選んで書くと、ここに文章ができる">${esc(out)}</textarea>
    <div class="row">
      <button class="btn pri" id="sCopy" style="margin-top:0"${out ? "" : " disabled"}>コピーする</button>
      <button class="btn" id="sClear" style="margin-top:0"${out || draft.id ? "" : " disabled"}>すべて消す</button>
    </div>
    <p class="small">コピーしたら、Claude とのチャットに貼って送る。反映されたら「すべて消す」で空にする。</p>
    ${draft.queue.length ? `<div class="sq">${draft.queue.map((q, i) => `<div class="sqi"><span>${esc(q.split("\n")[0])}</span><button data-unq="${i}">外す</button></div>`).join("")}</div>` : ""}
  </aside>`;
  sendPage.innerHTML = h;
  bindSend();
}

/* ---- 操作 ---- */
let clearArmed = false;
function setDraft(fn, rerender = true) { fn(); saveDraft(); if (rerender) renderSend(); else refreshOut(); }
// 文字を打っている間は全体を描き直さず、右の文章だけ更新する（入力中のカーソルが飛ばないように）
function refreshOut() {
  const out = allText();
  const o = document.getElementById("sOut");
  if (o) o.value = out;
  const c = document.getElementById("sCopy"); if (c) c.disabled = !out;
  const q = document.getElementById("sQueue"); if (q) q.disabled = !blockText();
}
function bindSend() {
  const $s = id => document.getElementById(id);
  $s("sDis").onchange = e => setDraft(() => {
    const keepQueue = draft.queue;
    draft = emptyDraft(); draft.queue = keepQueue; draft.id = e.target.value;
  });
  const nwInput = (id, key) => { const el = $s(id); if (el) el.oninput = e => setDraft(() => { draft.nw[key] = e.target.value; }, false); };
  nwInput("sNwN", "n"); nwInput("sNwL", "l");
  if ($s("sNwG")) $s("sNwG").onchange = e => setDraft(() => { draft.nw.g = e.target.value; });
  sendPage.querySelectorAll("[data-tier]").forEach(b => b.onclick = () => setDraft(() => { draft.nw.t = +b.dataset.tier; }));

  sendPage.querySelectorAll("[data-ax]").forEach(b => b.onclick = () => setDraft(() => {
    const k = b.dataset.ax, d = byId[draft.id];
    const has = draft.id !== "__new" && d && d.a.includes(k);
    const list = has ? draft.del : draft.add;
    const i = list.indexOf(k);
    i >= 0 ? list.splice(i, 1) : list.push(k);
  }));
  sendPage.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => setDraft(() => {
    const [id, m] = b.dataset.mode.split(":");
    draft.mode[id] = m;
  }));
  sendPage.querySelectorAll("[data-txt]").forEach(t => t.oninput = () => setDraft(() => { draft.txt[t.dataset.txt] = t.value; }, false));

  const axInput = (id, key) => { const el = $s(id); if (el) el.oninput = e => setDraft(() => { draft.ax[key] = e.target.value; }, false); };
  axInput("sAxN", "n"); axInput("sAxQ", "q"); axInput("sAxW", "w");
  if ($s("sAxC")) $s("sAxC").onchange = e => setDraft(() => { draft.ax.c = e.target.value; }, false);
  if ($s("sAxOn")) $s("sAxOn").onchange = e => setDraft(() => { draft.ax.on = e.target.checked; }, false);

  if ($s("sQueue")) $s("sQueue").onclick = () => setDraft(() => {
    const t = blockText();
    if (!t) return;
    const q = draft.queue.concat(t);
    draft = emptyDraft(); draft.queue = q;
    window.scrollTo({ top: sendPage.offsetTop - 12 });
  });
  sendPage.querySelectorAll("[data-unq]").forEach(b => b.onclick = () => setDraft(() => { draft.queue.splice(+b.dataset.unq, 1); }));

  sendPage.querySelectorAll("[data-style]").forEach(b => b.onclick = () => {
    sendStyle = b.dataset.style;
    try { localStorage.setItem(STYLE_KEY, sendStyle); } catch (e) { /* 無視 */ }
    renderSend();
  });

  $s("sCopy").onclick = e => {
    const btn = e.currentTarget, text = allText(), ta = $s("sOut");
    const done = () => { btn.textContent = "コピーしました"; setTimeout(() => { btn.textContent = "コピーする"; }, 2000); };
    const fallback = () => { ta.focus(); ta.select(); btn.textContent = "選択したので、長押しでコピー"; };
    try { navigator.clipboard.writeText(text).then(done).catch(fallback); } catch (err) { fallback(); }
  };
  // 「すべて消す」は2回押しで消す（うっかり消さないように）
  $s("sClear").onclick = e => {
    if (!clearArmed) {
      clearArmed = true; e.currentTarget.textContent = "もう一度押すと消える"; e.currentTarget.classList.add("warn");
      setTimeout(() => { clearArmed = false; const b = $s("sClear"); if (b) { b.textContent = "すべて消す"; b.classList.remove("warn"); } }, 4000);
      return;
    }
    clearArmed = false;
    setDraft(() => { draft = emptyDraft(); });
  };
}

// 説明ページなどから「この疾患の送信テンプレートを作る」で来たとき
function goSend(id) {
  if (id && id !== draft.id) {
    const q = draft.queue;
    if (blockText()) q.push(blockText()); // 書きかけは送信リストに逃がしておく
    draft = emptyDraft(); draft.queue = q; draft.id = id; saveDraft();
  }
  setMode("send");
  window.scrollTo({ top: 0 });
}
