// 間取りパズルの検査。問題（答えが1つ・要らない条件が無い・習った種類だけ）・3軒の組み方・置く/動かす/戻す・ヒント・続きから・上級・書き直しなし・実績・カレンダー・あとから・記録・スマホ幅・PWA。
// 使い方: node qa/run.mjs   失敗があれば終了コード 1。結果は qa-report/report.md。
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { checkTransfer } from "./transfer-check.mjs";
import { checkSwStall } from "./sw-check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = pathToFileURL(path.join(root, "index.html")).href;
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: !!ok, detail });
const firstClose = async (q) => { if (await q.locator("#howto[open]").count()) await q.click("#howto-ok"); if (await q.evaluate(() => !!(window.Core && Core.coach && Core.coach.active()))) { await q.evaluate(() => { Core.coach.leave(); scrollTo(0, 0); }); await q.waitForTimeout(100); } }; // はじめての練習の吹き出しをやめてホームへ（sync-template の migrateFirstQa が足した）
const req = createRequire(import.meta.url), R = req(path.join(root, "rules.js")), D = req(path.join(root, "data.js"));

// 1. 問題（ブラウザを使わない）。全部の家を確かめ直す
const TYPE = { S: "side", C: "corner", A: "adj", N: "nadj", D: "dir" };
const parse = (raw, S) => { const [qs, sol] = raw.split("|"); return { q: qs.split(",").map((t) => { const m = t.match(/^([SCAND])(\d)(\d?)([nsew]?)$/); return m ? { t: TYPE[m[1]], a: S.rooms[+m[2]], b: m[3] !== "" ? S.rooms[+m[3]] : null, d: m[4] || null } : null; }), at: Object.fromEntries(S.rooms.map((r, i) => [r, +sol[i]])) }; };
{
  const sets = [...D.P.map((l, i) => [l, R.SIZES[i]]), [D.H, R.HARD]], bad = [], extra = [], typeNg = [], long = [], dup = [];
  for (const [list, S] of sets) {
    if (list.length !== (S === R.HARD ? 730 : 365) || new Set(list).size !== list.length) dup.push(S.name);
    list.forEach((raw, n) => {
      const p = parse(raw, S);
      if (p.q.some((q) => !q) || new Set(Object.values(p.at)).size !== S.rooms.length) { bad.push(`${S.name}${n} 形`); return; }
      if (S.fixed && Object.keys(S.fixed).some((r) => p.at[r] !== S.fixed[r])) bad.push(`${S.name}${n} 玄関`);
      if (!p.q.every((q) => R.holds(q, p.at, S) === true)) bad.push(`${S.name}${n} 答えが条件を守らない`);
      if (R.count(S, p.q, 3) !== 1) bad.push(`${S.name}${n} 答えが1つでない`);
      p.q.forEach((q, k) => { if (R.count(S, p.q.filter((_, j) => j !== k), 2) === 1) extra.push(`${S.name}${n}:${k}`); });
      if (p.q.some((q) => !S.types.includes(q.t)) || !p.q.some((q) => q.t === S.types[S.types.length - 1])) typeNg.push(`${S.name}${n}`);
      p.q.forEach((q) => { if (R.text(q).length > 18) long.push(R.text(q)); });
    });
  }
  check("どの家も、答えが希望を全部守り、答えはちょうど1つ（3種類×365軒・上級730軒）", bad.length === 0, bad.slice(0, 3).join(","));
  check("どの希望を外しても答えが2つ以上になる（要らない希望が無い）", extra.length === 0, extra.slice(0, 3).join(","));
  check("その家の種類で習った希望だけを使い、新しい種類が必ず1つ入る（平屋：側・となり・離す、二世帯：＋角、注文住宅：＋向きのとなり）", typeNg.length === 0, typeNg.slice(0, 3).join(","));
  check("希望の文は18字以内", long.length === 0, long.slice(0, 3).join(","));
  check("家は種類ごとに365軒（上級は730軒）で、同じ家が無い（1年は同じ家が出ない）", dup.length === 0, dup.join(","));
  { // 答えの数を、別の数え方（全部の並べ方を試す）で確かめる
    const perm = (a) => a.length <= 1 ? [a] : a.flatMap((x, i) => perm([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
    const ng = [];
    for (let n = 0; n < 12; n++) { const S = R.SIZES[n % 3], p = parse(D.P[n % 3][n * 29 % 365], S), free = S.rooms.filter((r) => !(S.fixed && S.fixed[r] != null)), cells = [...Array(S.w * S.h).keys()].filter((c) => !Object.values(S.fixed || {}).includes(c)); let k = 0; for (const pm of perm(cells)) { const at = Object.assign({}, S.fixed || {}); free.forEach((r, i) => (at[r] = pm[i])); if (p.q.every((q) => R.holds(q, at, S) === true)) k++; } if (k !== 1) ng.push(`${S.name}:${k}`); }
    check("答えの数が、別の数え方（全部の並べ方）でも1つ", ng.length === 0, ng.join(",")); }
  { // 判定の見本（北が上・東が右）
    const S = R.SIZES[1], at = { liv: 0, kit: 1, bed: 4, gen: 7 };
    check("判定の見本：左上は北側・西側・角、真ん中のとなりは上下左右だけ、北どなりは真上", R.holds({ t: "side", a: "liv", d: "n" }, at, S) && R.holds({ t: "side", a: "liv", d: "w" }, at, S) && R.holds({ t: "corner", a: "liv" }, at, S) && !R.holds({ t: "corner", a: "kit" }, at, S) && R.holds({ t: "adj", a: "kit", b: "bed" }, at, S) && !R.holds({ t: "adj", a: "liv", b: "bed" }, at, S) && R.holds({ t: "dir", a: "kit", b: "bed", d: "n" }, at, S) && R.holds({ t: "dir", a: "bed", b: "gen", d: "n" }, at, S) && !R.holds({ t: "dir", a: "liv", b: "bed", d: "n" }, at, S));
  }
}

const html = readFileSync(path.join(root, "index.html"), "utf8");
// ひな形の写し（<!-- 名前:begin〜end -->）はゲームの言葉ではないので外し、Core.kofi・Core.KOFI は写す前の形にもどして見る（shared-workflows の sync-template が足した）
const gameOwn = (t) => t.replace(/<!-- ([a-z0-9-]+):begin[\s\S]*?<!-- \1:end -->/g, "").split("${Core.KOFI}").join("https://ko-fi.com/satouaaaaa").replace(/Core\.kofi\(("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")\)/g, (m, a, b) => "`<p class=\"note kofi\">" + JSON.parse(a) + "、<a href=\"https://ko-fi.com/satouaaaaa\" target=\"_blank\" rel=\"noopener\">Ko-fi でコーヒー1杯の応援</a>をもらえると、" + JSON.parse(b) + "の励みになります（任意・遊ぶのはずっと無料）。</p>`");
check("終えた回を消すのは同じ回のときだけ・0時を過ぎたホームの「今日」のボタンは描き直す（2026-11-04 CodeRabbit）", /c\.date === run\.date && c\.id === run\.id\) s2\.runs\[MODE\] = null/.test(html) && /\$\("go-d"\)\.onclick = \(\) => \(k !== todayKey\(\) \? home\(\)/.test(html));
check("別のタブで今日の分を終えたあと、古い画面から今日・上級をもう一度始めない（2026-11-04 CodeRabbit）", /\(mode === "d" && s\.days\[k\]\) \|\| \(mode === "h" && s\.hdays\[k\]\)\) return;/.test(html));
check("README の URL のすぐ後ろに全角の字を続けない（Link check が URL の一部と読む。2026-11-04）", !/https?:\/\/[\x21-\x7e]*[^\x00-\x7f]/.test(readFileSync(new URL("../README.md", import.meta.url), "utf8").replace(/\]\(https?:\/\/[^)\s]+\)/g, "").replace(/<https?:\/\/[^>\s]+>/g, "")));
const ext = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]).filter((u) => !/^https:\/\/fonts\.googleapis\.com(\/|$)|^https:\/\/ko-fi\.com\/satouaaaaa$/.test(u));
check("外から読むのは文字（Google Fonts）だけ。スクリプト・広告・解析を入れない", ext.length === 0, ext.join(","));
check("CSP で通信先を自分だけにしている", /connect-src 'self'/.test(html) && !/connect-src[^;"]*https/.test(html));
check("Math.random は練習・とことんの家選び（shuffle）と回の見分けだけ（今日の3軒・上級は日付で決まる）", (html.match(/Math\.random/g) || []).length === 2 && !/Math\.random/.test(readFileSync(path.join(root, "rules.js"), "utf8")));
check("好きなだけ遊べる：🎫・回数制限・「…すると開く」を入れない（2026-11-06 satou さん。寄付で成り立たせるため）", !/🎫|すると開く|で開きます|回まで遊べ|life\s*:\s*ELIFE|ELIFE/.test(gameOwn(html)));
{ const kofi = [...gameOwn(html).matchAll(/ko-fi\.com/g)].map((m) => m.index), fn = (i) => { const a = gameOwn(html).lastIndexOf("function ", i), c = gameOwn(html).lastIndexOf("const footer", i); return c > a ? "footer" : (gameOwn(html).slice(a + 9).match(/^\w+/) || [""])[0]; };
  const where = kofi.map(fn);
  check("Ko-fi のリンクは結果の画面の1行（result）とページ下（footer）だけ。遊ぶ前・途中には出さない", where.length === 2 && where.includes("result") && where.includes("footer"), where.join(",")); }
check("画面にお笑いの言葉を入れない（本物っぽく）", !/お笑い|ギャグ|ボケ|ツッコミ|なんでやねん|（うそ）/.test(html));
{ const og = (k) => (html.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]+)"`)) || [])[1] || "";
  const png = readFileSync(path.join(root, "og.png"));
  check("SNS で貼ると絵と題が出る（OGP・1200×630・絶対URL）", og("og:title") && og("og:description") && og("og:image") === "https://satou-aaaaa.github.io/madori-puzzle/og.png" && og("twitter:card") === "summary_large_image" && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630); }
{ const fy = readFileSync(path.join(root, ".github/ISSUE_TEMPLATE/feedback.yml"), "utf8");
  check("感想フォームは名前・メールを聞かない（楽しさ・よかった所・直してほしい所だけ）", /id: fun/.test(fy) && /id: good/.test(fy) && /id: fix/.test(fy) && !/id: (name|email|mail)/.test(fy) && /labels: \["感想"\]/.test(fy)); }
{ const sw = readFileSync(path.join(root, "sw.js"), "utf8"), mf = JSON.parse(readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  { const st = await checkSwStall(sw); check("PWA：本文の途中で通信が止まっても4秒で保存したものを返す・ふつうはネットの返事", st.ok, JSON.stringify(st)); }
  const shell = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  const need = ["./index.html", "./transfer.js", "./rules.js", "./data.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
  check("PWA：ネットの返事の保存は、イベントの中で waitUntil に預ける（遅れて届いた新しい版も保存できる）", /e\.waitUntil\(new Promise\(\(r\) => \{ saved = r; \}\)\)/.test(sw));
  check("PWA：sw.js は画面のファイルを全部保存し、外へ何も送らない", need.every((f) => shell.includes(f)) && !/https?:\/\//.test(sw.replace(/^\/\/.*$/gm, "")));
  check("PWA：manifest にアイコン2つと名前がある", mf.name === "間取りパズル" && mf.icons.length >= 2 && mf.start_url === "./"); }
{ const src = html + readFileSync(path.join(root, "rules.js"), "utf8");
  const bad = src.match(/\.sort\(\s*\([^)]*\)\s*=>[^\n;]*\b(R|rng|rand|Math\.random)\s*\(/g) || [];
  check("並べ替えの比較の中で乱数を引いていない（同じ日に人によって問題が変わらない）", bad.length === 0, bad.join(" | ")); }

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// 0時をまたぐ実行でも、検査の「今日」とページの「今日」がずれないよう、どの context も始めに決めた今日の昼で時計を止める（shared-workflows incidents/2026-12-01-qa-midnight-crossing.md）
const PIN_DAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const unpinnedBrowser = Object.create(browser);
{ const nc = browser.newContext.bind(browser); unpinnedBrowser.newContext = nc; browser.newContext = async (o) => { const c = await nc(o); await c.clock.setFixedTime(new Date(PIN_DAY + "T03:00:00Z")); return c; }; }
const isNoise = (t) => /fonts\.(googleapis|gstatic)\.com|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|net::ERR_/.test(t);
const errors = [];
async function newPage(w = 390, h = 844) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => { if (m.type() === "error" && !isNoise(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.evaluate(() => localStorage.clear()); await page.reload();
  return page;
}
const curM = (page) => page.evaluate(() => { const c = window.__md.cur(); return { i: c.i, at: Object.assign({}, c.at), sel: c.sel, done: c.done, sol: c.h.sol, lock: c.lock.slice(), rooms: c.h.S.rooms, fixed: c.h.S.fixed || {} }; });
// 答えのとおりに置く：まだ答えのますに無い部屋を選んで、答えのますを押す
async function solveNow(page) {
  const i0 = (await curM(page)).i;
  for (let k = 0; k < 20; k++) {
    const c = await curM(page); if (c.done || c.i !== i0) return; // 別の家に替わったらやめる
    const r = c.rooms.find((x) => c.at[x] !== c.sol[x]); if (!r) return;
    if (c.at[r] == null) await page.click(`.rm[data-r="${r}"]`);
    else if (c.sel !== r) await page.click(`#pl .cell[data-c="${c.at[r]}"]`);
    await page.click(`#pl .cell[data-c="${c.sol[r]}"]`);
  }
}
const KEY = "madori-v1";
try {
  const page = await newPage();
  // 2. 3軒の組み方（日付）
  const sel = await page.evaluate(() => {
    const g = window.__md, out = { bad: [], same: 0, rep: 0 };
    let prev = null; const seen = new Set();
    for (let n = 0; n < 365; n++) {
      const k = new Date(Date.parse("2026-11-04") + n * 864e5).toISOString().slice(0, 10);
      const d = g.dailyList(k).map(g.houseOf), h = g.hardList(k).map(g.houseOf);
      if (d.map((p) => p.size).join() !== "平屋,二世帯,注文住宅" || h.some((p) => p.size !== "上級")) out.bad.push(k);
      const sig = JSON.stringify(g.dailyList(k)); if (sig === prev) out.same++; prev = sig;
      for (const it of [...g.dailyList(k), ...g.hardList(k)]) { const key = it.s + ":" + it.n; if (seen.has(key)) out.rep++; seen.add(key); }
    }
    out.d1201 = JSON.stringify(g.dailyList("2026-12-01").map(g.houseOf).map((h) => h.q));
    return out;
  });
  check("今日の3軒は毎日「平屋・二世帯・注文住宅」、上級は2軒（1年分）", sel.bad.length === 0, sel.bad.slice(0, 3).join(","));
  check("1年のあいだ同じ家は出ない（今日の3軒・上級とも）", sel.same === 0 && sel.rep === 0, `重なり${sel.rep}`);
  { const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await p2.goto(url);
    const d2 = await p2.evaluate(() => { const g = window.__md; return JSON.stringify(g.dailyList("2026-12-01").map(g.houseOf).map((h) => h.q)); });
    await ctx.close();
    check("同じ日は別のブラウザで開いても同じ3軒", sel.d1201 === d2); }

  // 3. 通しで遊ぶ
  check("初めて開くと遊び方が出る", await page.locator("#core-coach").waitFor({ timeout: 3000 }).then(() => true, () => false));
  await page.keyboard.press("Escape"); await page.waitForTimeout(100); check("遊び方を Esc で閉じられる", await page.locator("#howto[open]").count() === 0);
  await page.reload(); await page.waitForTimeout(200); check("遊び方を Esc で閉じても、開き直したとき出ない", await page.locator("#howto[open]").count() === 0);
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(200); await firstClose(page); await page.reload(); await page.waitForTimeout(200); check("遊び方を「わかった」で閉じてすぐ読み直しても出ない", await page.locator("#howto[open]").count() === 0);
  { let again = 0; for (let i = 0; i < 10; i++) { await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(200); await page.keyboard.press("Escape"); await page.reload(); await page.waitForTimeout(200); again += await page.locator("#howto[open]").count(); } check("遊び方を Esc で閉じてすぐ読み直しても出ない（10回）", again === 0); }
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(200); check("はじめての練習が始まったその場で「見た」が残る", await page.evaluate(() => { return Object.keys(localStorage).some((k) => { try { return JSON.parse(localStorage.getItem(k)).tut === true; } catch { return false; } }); })); await firstClose(page);
  await page.click("#go-d");
  let c = await curM(page);
  check("1軒目は平屋（3×2）・希望が出て、はじめから台の先頭の部屋が選ばれている", (await page.locator("#pl .cell").count()) === 6 && (await page.locator("#wish li").count()) >= 3 && c.sel === c.rooms[0]);
  { const g = await page.textContent("#guide"), nm = await page.textContent(`.rm[data-r="${c.rooms[0]}"]`);
    check("遊ぶ画面に、次に押す所を一言で出す（選んだ部屋の名前と「置くますを押す」）", g.trim() === `${nm.trim()}を置くますを押す` && await page.isVisible("#guide"), g); }
  await page.click(`#pl .cell[data-c="0"]`);
  let n1 = await curM(page);
  check("ますを押すと選んだ部屋が置かれ、次の部屋が選ばれる", n1.at[c.rooms[0]] === 0 && n1.sel === c.rooms[1]);
  await page.click(`#pl .cell[data-c="1"]`);
  await page.click(`#pl .cell[data-c="0"]`);
  check("置いた部屋を選ぶと、一言が「動かす先のますを押す」に変わる", (await page.textContent("#guide")).includes("動かす先のますを押す"));
  await page.click(`#pl .cell[data-c="1"]`);
  n1 = await curM(page);
  check("置いた部屋を押して別の部屋のますを押すと、入れかわる", n1.at[c.rooms[0]] === 1 && n1.at[c.rooms[1]] === 0);
  await page.click(`#pl .cell[data-c="1"]`); await page.click(`#pl .cell[data-c="1"]`);
  n1 = await curM(page);
  check("選んだ部屋をもう一度押すと台に戻る", n1.at[c.rooms[0]] == null);
  { const marks = await page.locator("#wish li").evaluateAll((lis) => lis.map((li) => [li.classList.contains("ok") ? "ok" : li.classList.contains("ng") ? "ng" : "", li.querySelector("i").textContent])); check("希望の印はクラスと合う（かなった ✓・かなっていない ✗・まだ ・）", marks.length > 0 && marks.every(([c, m]) => (c === "ok" && m === "✓") || (c === "ng" && m === "✗") || (c === "" && m === "・"))); }
  await page.click("#hint");
  n1 = await curM(page);
  check("ヒントで1部屋が答えのますに置かれ、動かせなくなる", n1.lock.length === 1 && n1.at[n1.lock[0]] === n1.sol[n1.lock[0]] && (await page.locator("#pl .cell.lock").count()) === 1);
  await page.click(`#pl .cell[data-c="${n1.sol[n1.lock[0]]}"]`);
  check("ヒントの部屋を押しても動かない", (await curM(page)).at[n1.lock[0]] === n1.sol[n1.lock[0]]);
  // ヒントの部屋が、置いてあった部屋を台へ戻すこともある（2026-12-01 の平屋は玄関がます0）。閉じる前と同じかで見る
  const b1 = await curM(page);
  await page.reload(); await page.click("#go-d");
  n1 = await curM(page);
  check("途中で閉じても、置いた部屋とヒントはそのまま（続きから）", n1.lock.length === 1 && JSON.stringify(n1.at) === JSON.stringify(b1.at) && JSON.stringify(n1.lock) === JSON.stringify(b1.lock) && (await page.textContent("#left")).includes("ヒント 1"), JSON.stringify([b1.at, n1.at]));
  await page.click("#back"); await page.click("#go-p"); await page.locator(".lv button").first().click(); await page.click("#back"); await page.click("#go-d");
  check("練習を始めても、今日の途中経過は消えない", (await curM(page)).lock.length === 1 && (await page.evaluate(() => window.__md.mode())) === "d");
  { // ヒントの部屋のほかに1部屋置いてから「全部もどす」を押す（ヒントの部屋だけだと押せない）
    const c3 = await curM(page), r = c3.rooms.find((x) => c3.at[x] == null), used = Object.values(c3.at), e = [...Array(6).keys()].find((x) => !used.includes(x));
    if (Object.keys(c3.at).length === c3.lock.length) { if (c3.sel !== r) await page.click(`.rm[data-r="${r}"]`); await page.click(`#pl .cell[data-c="${e}"]`); } }
  check("ヒントの部屋のほかに部屋があると「全部もどす」が押せる", Object.keys((await curM(page)).at).length >= 2 && await page.isEnabled("#clear"));
  await page.click("#clear");
  check("「全部もどす」でもヒントの部屋は残る", Object.keys((await curM(page)).at).length === 1 && (await curM(page)).lock.length === 1);
  await solveNow(page);
  { const marks = await page.locator("#wish li").evaluateAll((lis) => lis.map((li) => [li.className, li.querySelector("i").textContent])); check("全部かなえたら、希望の印はすべて ✓", marks.length > 0 && marks.every(([c, m]) => c === "ok" && m === "✓")); }
  check("希望を全部かなえると完成になり、★2（ヒント1）が出る", (await curM(page)).done && (await page.locator(".verdict .stars .off").textContent()).length === 1 && (await page.locator("#wish li.ok").count()) === (await page.locator("#wish li").count()));
  { const v = await page.evaluate(() => ({ hid: ["tray", "ctl", "ctl2", "guide"].every((id) => document.getElementById(id).hidden && !document.getElementById(id).offsetHeight), gap: document.querySelector(".verdict").getBoundingClientRect().top - document.getElementById("pl").getBoundingClientRect().bottom }));
    check("完成したら台・ヒント・全部もどす・一言を隠し、完成の知らせを家のすぐ下に出す", v.hid && v.gap >= 0 && v.gap <= 40, `間 ${Math.round(v.gap)}px`); }
  await page.click("#next");
  c = await curM(page);
  check("2軒目は二世帯（3×3）で、玄関は南の真ん中に決まっていて動かない", (await page.locator("#pl .cell").count()) === 9 && c.at.gen === 7 && (await page.locator("#pl .cell.fix").count()) === 1);
  await page.click(`#pl .cell[data-c="7"]`);
  check("玄関を押しても動かない", (await curM(page)).at.gen === 7);
  // 別のタブで先に進んでいたら、古い画面の答えは足さない
  await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.d.res.push({ h: 0 }); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await solveNow(page);
  check("別のタブで先に進んでいたら、古い画面の答えは足さず今の家を出し直す", (await page.evaluate(() => window.__md.load().runs.d.res.length)) === 2 && (await page.textContent("header")).includes("3/3"));
  await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.d.res.pop(); localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await page.reload(); await page.click("#go-d");
  for (let j = 0; j < 2; j++) { await solveNow(page); await page.click("#next"); }
  const share = await page.textContent(".share");
  check("3軒で結果・シェアの文は番号と色だけ", /間取りパズル #\d+/.test(share) && /🟨🏠🏠/.test(share));
  check("X・LINE は押したときに開くリンクだけ", /^https:\/\/(?:x|twitter)\.com\/intent\/tweet\?text=/.test(await page.getAttribute("#toX", "href")) && /^https:\/\/line\.me\/R\/share\?text=/.test(await page.getAttribute("#toLine", "href")));
  check("結果に3軒の間取りが出る", (await page.locator(".minis .plan").count()) === 3);
  check("結果の画面は上（見出し）から開く（完成の画面の下までスクロールしたまま開かない）", (await page.evaluate(() => scrollY)) === 0 && await page.isVisible(".big"));
  check("ヒントを使った日は Ko-fi のひとことを出さない", (await page.locator(".kofi").count()) === 0);
  await page.click("#back");
  check("ホームで連続1日・今日の結果を見るに変わる・建てた家3", (await page.textContent(".stats")).includes("1連続の日") && (await page.textContent(".stats")).includes("3建てた家") && (await page.textContent("#go-d")).includes("結果"));
  // 上級
  await page.click("#go-h");
  check("上級は3×3でヒントのボタンが無く、希望の ✓✗ が出ない", (await page.locator("#pl .cell").count()) === 9 && (await page.locator("#hint").count()) === 0);
  { const c2 = await curM(page), r = c2.rooms.find((x) => c2.at[x] == null); await page.click(`.rm[data-r="${r}"]`); await page.click(`#pl .cell[data-c="${c2.sol[r]}"]`);
    check("上級は部屋を置いても ✓✗ が出ない", (await page.locator("#wish li.ok, #wish li.ng").count()) === 0); }
  for (let j = 0; j < 2; j++) { await solveNow(page); await page.click("#next"); }
  check("上級をヒントなしで初めて終えると、結果に Ko-fi のひとことが1行", (await page.locator(".kofi").count()) === 1 && (await page.textContent(".big")).includes("ヒントなし"));
  await page.click("#back"); await page.click("#go-h");
  check("2回目に結果を開いても Ko-fi のひとことは出ない", (await page.locator(".kofi").count()) === 0);
  await page.click("#back");
  await page.click("#go-p"); await page.locator(".lv button").nth(1).click();
  await solveNow(page); await page.click("#next");
  const after = await page.evaluate(() => { const s = window.__md.load(); return { days: Object.keys(s.days).length, homes: s.homes }; });
  check("練習は今日の記録を増やさず、建てた家には入る", after.days === 1 && after.homes === 6 && (await page.locator(".share").count()) === 0);
  await page.click("#go-dex");
  check("保存できなかった完成は出さず、壊れたロックは使わない", /if \(!saved\) \{ toast[^\n]*\n  cur\.done = true/.test(html) && /lock != null && !Array\.isArray\(lock\)/.test(html));
  check("建てた家に部屋ごとの数が出る", (await page.locator(".dex div").count()) === 9 && (await page.locator(".dex div span").allTextContents()).some((x) => x !== "0回"));
  await page.close();

  // 4. スマホ幅：はみ出さない・押せる所は44px以上
  for (const [w, hh] of [[320, 640], [390, 844]]) { // はじめての人：遊び方を閉じたら、今日の3軒のボタンが1画面目にあり、上級のボタンは1行
    const ph = await newPage(w, hh); await firstClose(ph);
    const m = await ph.evaluate(() => {
      const lines = (id) => { const el = document.getElementById(id), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = 0, t; while ((t = w.nextNode())) { if (!t.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(t); n = Math.max(n, new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size); } return n; };
      return { d: document.getElementById("go-d").getBoundingClientRect().bottom, hh: document.getElementById("go-h").getBoundingClientRect().height, ph: document.getElementById("go-p").getBoundingClientRect().height, hl: lines("go-h"), pl: lines("go-p"), sw: document.documentElement.scrollWidth };
    });
    check(`${w}×${hh}：今日の3軒のボタンが1画面目に入り、上級・練習のボタンの字は1行（はみ出しなし）`, m.d <= hh && m.hh <= 60 && m.ph <= 52 && m.hl === 1 && m.pl === 1 && m.sw <= w, `下端${Math.round(m.d)} 上級${Math.round(m.hh)}px・${m.hl}行 練習${Math.round(m.ph)}px・${m.pl}行`);
    await ph.close(); }
  for (const w of [320, 390]) {
    const p3 = await newPage(w, 700); await firstClose(p3).then(() => p3.evaluate(() => openHow())); const fb2 = await p3.evaluate(() => { const a = document.querySelector("#howto #fb2"); return a ? a.getBoundingClientRect().height : 0; }); check(`幅${w}px：遊び方の「感想を送る」も高さ44px以上`, fb2 >= 44, `${fb2}px`); await firstClose(p3);
    const homeOk = await p3.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const heroOut = await p3.evaluate(() => { const pl = document.querySelector(".hero .plan").getBoundingClientRect(); return [...document.querySelectorAll(".hero .cell")].filter((c) => { const r = c.getBoundingClientRect(); return r.right > pl.right + 0.5 || r.left < pl.left - 0.5; }).length; });
    check(`幅${w}px：ホームの見本の家の部屋が、方眼の紙からはみ出さない`, heroOut === 0, `${heroOut}部屋`);
    await p3.click("#go-d");
    await p3.evaluate(() => { const g = window.__md, s = g.load(); s.runs.d.res = [{ h: 0 }]; localStorage.setItem("madori-v1", JSON.stringify(s)); });
    await p3.click("#back"); await p3.click("#go-d");
    const r = await p3.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll("button, a")].filter((e) => e.offsetParent && Math.round(e.getBoundingClientRect().height) < 44).map((e) => e.id || e.textContent.trim().slice(0, 6)), cell: Math.min(...[...document.querySelectorAll("#pl .cell")].map((e) => e.getBoundingClientRect().height)), wrap: Math.max(...[...document.querySelectorAll("#wish li")].map((e) => e.getBoundingClientRect().height)) }));
    check(`幅${w}px（3×3）：横にはみ出さず、押せる所は高さ44px以上・希望は1行に収まる`, homeOk && !r.over && r.small.length === 0 && r.cell >= 44 && r.wrap < 40, `${r.small.join(",")} ます${r.cell.toFixed(0)}px 希望${r.wrap.toFixed(0)}px`);
    await p3.close();
  }
  { // 保存してあった置き方が壊れていたら使わない
    const pv = await newPage(); await firstClose(pv);
    await pv.evaluate((k) => { const g = window.__md, d = g.todayKey(); localStorage.setItem(k, JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: { d: { mode: "d", date: d, list: g.dailyList(d), res: [], cur: { i: 0, at: { liv: 0, kit: 0 }, lock: [], hints: 0 }, id: "a" } } })); }, KEY);
    await pv.reload(); await pv.click("#go-d");
    check("壊れた途中経過（同じますに2部屋）は使わず、空の家から始める", Object.keys((await curM(pv)).at).length === 0);
    await pv.close(); }
  { // 保存できないブラウザでも遊べる
    const pb = await browser.newPage({ viewport: { width: 390, height: 844 } });
    pb.on("pageerror", (e) => errors.push(e.message));
    await pb.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; });
    await pb.goto(url); await firstClose(pb); await pb.click("#go-d");
    await pb.click("#pl .cell[data-c=\"0\"]");
    check("保存できないブラウザでも、今日の1軒目に部屋を置ける", (await pb.textContent("header")).includes("1/3") && Object.keys((await curM(pb)).at).length === 1);
    await pb.click("#back");
    check("保存できないブラウザでも、遊び方が何度も開かない", !(await pb.locator("#howto[open]").count()));
    await pb.close(); }
  { // 前の記録が残っていて、書き込みだけ失敗するとき
    const pq = await browser.newPage({ viewport: { width: 390, height: 844 } });
    pq.on("pageerror", (e) => errors.push(e.message));
    await pq.addInitScript(() => { const orig = Storage.prototype.setItem; orig.call(localStorage, "madori-v1", JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: {} })); Storage.prototype.setItem = () => { throw new Error("full"); }; });
    await pq.goto(url); await pq.click("#go-d");
    check("前の記録があり書き込みだけ失敗しても、今日の1軒目が始まる", (await pq.textContent("header")).includes("1/3"));
    await pq.close(); }
  { const pc = await newPage();
    await pc.evaluate((k) => { const g = window.__md, d = g.todayKey(); localStorage.setItem(k, JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: { d: { mode: "d", date: d, list: g.dailyList(d), res: [0, 1, 2].map(() => ({ h: 0 })), id: "a" } } })); }, KEY);
    await pc.reload();
    check("最後の1軒のあと閉じても、開き直すと結果へ進み今日の記録がつく", await pc.evaluate(() => { const g = window.__md; return !!g.load().days[g.todayKey()] && !g.load().runs.d; }));
    await pc.close(); }
  { const pm = await newPage();
    await pm.evaluate((k) => { const g = window.__md, d = g.todayKey(); localStorage.setItem(k, JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: { d: { mode: "d", date: d, list: g.dailyList(d), res: [0, 1, 2].map(() => ({ h: 0 })), id: "a" } } })); }, KEY);
    await pm.reload();
    const had = await pm.locator("#go-h").count();
    await pm.evaluate(() => { const RD = Date, off = 864e5; window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } }; });
    if (had) await pm.click("#go-h");
    check("結果を開いたまま日付が変わったら、上級のボタンを押しても翌日の上級は始まらない", had > 0 && (await pm.evaluate(() => window.__md.mode())) !== "h");
    await pm.close(); }
  { const pn = await newPage();
    await pn.evaluate((k) => { const g = window.__md, d = new Date(Date.parse(g.todayKey()) - 864e5).toISOString().slice(0, 10); localStorage.setItem(k, JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: { d: { mode: "d", date: d, list: g.dailyList(d), res: [0, 1, 2].map(() => ({ h: 0 })), id: "a" } } })); }, KEY);
    await pn.reload();
    check("前の日に終えて閉じても、翌日に開くとその日の記録がつく", await pn.evaluate(() => { const g = window.__md; return !!g.load().days[new Date(Date.parse(g.todayKey()) - 864e5).toISOString().slice(0, 10)] && !g.load().runs.d; }));
    check("前の日の結果の画面からは、今日の上級を始められない（今日の分を先に）", !(await pn.locator("#go-h").count()));
    check("保存に失敗したあと別のタブが新しく保存していたら、古いメモリで上書きせずそちらを読む", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(); mem = JSON.stringify(Object.assign({}, s0, { t: 1, tagA: 1 })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 2, tagB: 1 }))); const r = g.load(); mem = null; return !!r.tagB && !r.tagA; }, KEY));
    check("保存に失敗したあと別のタブが保存しても、両方の記録（日ごとの結果）を残し、部屋の数は多いほう", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(); mem = JSON.stringify(Object.assign({}, s0, { t: 5, days: { "2000-01-01": 1 }, rooms: { liv: 9 } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 9, days: { "2000-01-02": 1 }, rooms: { liv: 2 } }))); const r = g.load(); mem = null; return !!r.days["2000-01-01"] && !!r.days["2000-01-02"] && r.rooms["liv"] === 9; }, KEY));
    check("保存に失敗したタブの時刻が進んでいても、別のタブで先に進んだ途中経過を古いメモリで戻さない", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(), base = { mode: "d", date: "2000-01-01", list: [{ s: 0, n: 1 }], id: "x", res: [] }; mem = JSON.stringify(Object.assign({}, s0, { t: 99, runs: { d: Object.assign({}, base) } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 1, runs: { d: Object.assign({}, base, { res: [{ h: 0 }] }) } }))); const r = g.load(); mem = null; return r.runs.d.res.length === 1; }, KEY));
    check("保存に失敗したタブにだけある途中経過は、別のタブが保存しても消さない（その日を終えた記録があれば null を使う・終えた回は日ごとの結果に残す）", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(); const base = { mode: "d", date: "2000-01-01", list: [1, 2, 3], tags: [1, 2, 3], id: "x", res: [], i: 0, hints: [0, 0, 0] }, done = Object.assign({}, base, { res: [0, 1, 2].map(() => ({ m: 0, g: 1, h: 0, f: 0, p: 90, n: 1 })), i: 3 }); const put = (a, b, dd) => { mem = JSON.stringify(Object.assign({}, s0, { t: 5, runs: a })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 9, runs: b }, dd ? { days: Object.assign({}, s0.days, dd) } : {}))); const r = g.load(); mem = null; return r; }; const r1 = put({ d: base }, {}), r2 = put({ d: base }, { d: null }, { "2000-01-01": 1 }), r3 = put({ d: base }, { d: null }), r4 = put({ d: done }, { d: null }); return !!r1.runs.d && r1.runs.d.date === "2000-01-01" && r2.runs.d === null && !!r3.runs.d && r3.runs.d.date === "2000-01-01" && r4.runs.d === null && !!r4.days["2000-01-01"]; }, KEY));
    check("同じ進み具合なら、新しく保存したほうの途中経過を使う", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(); const base = { mode: "d", date: "2000-01-01", list: [1, 2, 3], tags: [1, 2, 3], id: "x", res: [], i: 0, hints: [0, 0, 0] }, done = Object.assign({}, base, { res: [0, 1, 2].map(() => ({ m: 0, g: 1, h: 0, f: 0, p: 90, n: 1 })), i: 3 }); const put = (ta, tb) => { mem = JSON.stringify(Object.assign({}, s0, { t: ta, runs: { d: Object.assign({}, base, { zz: "a" }) } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: tb, runs: { d: Object.assign({}, base, { zz: "b" }) } }))); const r = g.load(); mem = null; return r.runs.d.zz; }; return put(9, 5) === "a" && put(5, 9) === "b"; }, KEY));
    check("結果を見る前に別のタブが次の日を保存しても、終えた日の記録を残す", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(); const base = { mode: "d", date: "2000-01-01", list: [1, 2, 3], tags: [1, 2, 3], id: "x", res: [], i: 0, hints: [0, 0, 0] }, done = Object.assign({}, base, { res: [0, 1, 2].map(() => ({ m: 0, g: 1, h: 0, f: 0, p: 90, n: 1 })), i: 3 }); mem = JSON.stringify(Object.assign({}, s0, { t: 5, runs: { d: done } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 9, runs: { d: Object.assign({}, base, { date: "2000-01-02" }) } }))); const r = g.load(); mem = null; return !!r.days["2000-01-01"] && r.runs.d.date === "2000-01-02"; }, KEY));
    check("同じ問題の練習をやり直したら、前の回（終えたもの）と取り違えず新しい回を使う", await pn.evaluate((K) => { const g = window.__md, s0 = g.load(), base = { mode: "p", date: "2000-01-01", list: [1], tags: [1], res: [], i: 0, hints: [] }; mem = JSON.stringify(Object.assign({}, s0, { t: 9, runs: { p: Object.assign({}, base, { id: "new" }) } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 5, runs: { p: Object.assign({}, base, { id: "old", res: [{}], i: 1 }) } }))); const r = g.load(); mem = null; return r.runs.p.id === "new"; }, KEY));
    check("時計が戻っても、保存の時刻 t は前より大きくなる", await pn.evaluate((K) => { const s0 = JSON.parse(localStorage.getItem(K)); const far = Date.now() + 1e9; localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: far }))); save(() => {}); return JSON.parse(localStorage.getItem(K)).t > far; }, KEY));
    await pn.close(); }

  // 5. おもしろさ：関係する希望の印・かなった瞬間・書き直しなし
  { const pf = await newPage(); await firstClose(pf); await pf.click("#go-d");
    const c0 = await curM(pf);
    // 最初に選ばれる部屋が希望に出てこない家もある（ほかの部屋が決まれば残りで決まる。2026-11-06 の今日の平屋で起きた）。希望に出てくる部屋を選んでから見る
    const relRoom = await pf.evaluate(() => { const c = window.__md.cur(); return c.h.q.map((q) => q.a).find((r) => c.at[r] == null && !(c.h.S.fixed && c.h.S.fixed[r] != null)); });
    check("家の希望に出てくる、まだ置いていない部屋がある", !!relRoom);
    if (relRoom) await pf.click(`.rm[data-r="${relRoom}"]`);
    const rel = await pf.evaluate(() => { const c = window.__md.cur(), R = window.__md.R; return [...document.querySelectorAll("#wish li")].every((li, j) => li.classList.contains("rel") === (c.h.q[j].a === c.sel || c.h.q[j].b === c.sel)) && document.querySelectorAll("#wish li.rel").length > 0; });
    check("部屋を選ぶと、その部屋が出てくる希望だけに印が付く（答えは言わない）", rel);
    // 答えのますに1部屋ずつ置き、新しくかなった希望だけ弾む
    let popped = false, wrongPop = false;
    for (const r of c0.rooms) { const c = await curM(pf); if (c.done || c.at[r] === c.sol[r]) continue; const before = await pf.evaluate(() => [...window.__md.cur().okSet]); await pf.click(`.rm[data-r="${r}"]`); await pf.click(`#pl .cell[data-c="${c.sol[r]}"]`); const now = await pf.evaluate(() => [...document.querySelectorAll("#wish li")].map((li) => li.classList.contains("pop"))); if (now.some(Boolean)) popped = true; if (now.some((p, j) => p && before.includes(j))) wrongPop = true; }
    check("希望がかなった瞬間だけ、その希望が弾む（前からかなっていた希望は弾まない）", popped && !wrongPop);
    check("一度も動かさずに完成すると「書き直しなし」の判が出る・完成で部屋が順に弾む", (await pf.locator("#clean").count()) === 1 && (await pf.evaluate(() => getComputedStyle(document.querySelector("#pl .house.win .cell.on")).animationName)) === "pop");
    await pf.click("#next");
    const c1 = await curM(pf), free = c1.rooms.filter((r) => c1.at[r] == null);
    await pf.click(`.rm[data-r="${free[0]}"]`); await pf.click(`#pl .cell[data-c="${c1.sol[free[1]]}"]`); // わざとちがうますに置く
    check("台の部屋を空いたますに置くだけなら、書き直しに数えない", (await pf.evaluate(() => window.__md.cur().mv)) === 0);
    await pf.click(`#pl .cell[data-c="${c1.sol[free[1]]}"]`); await pf.click(`#pl .cell[data-c="${c1.sol[free[0]]}"]`); // 置いた部屋を動かす
    await pf.reload(); await pf.click("#go-d");
    check("置いた部屋を動かすと書き直しに数え、閉じて開き直しても数は残る", (await pf.evaluate(() => window.__md.cur().mv)) === 1 && (await curM(pf)).at[free[0]] === c1.sol[free[0]]);
    await solveNow(pf);
    check("置いた部屋を動かして完成すると「書き直しなし」は出ない", (await pf.locator("#clean").count()) === 0 && (await pf.evaluate(() => window.__md.cur().mv)) >= 1);
    await pf.click("#next"); await solveNow(pf); await pf.click("#next");
    const rec = await pf.evaluate(() => { const g = window.__md; return g.load().days[g.todayKey()]; });
    check("今日の記録に、家ごとの書き直しの数が残る（ヒントの数と並べて）", JSON.stringify(rec.h) === "[0,0,0]" && rec.r[0] === 0 && rec.r[1] >= 1 && rec.r[2] === 0, JSON.stringify(rec));
    check("結果の画面に書き直しなしの家の印が出る", (await pf.locator(".minis p").allTextContents()).filter((t) => t.includes("書き直しなし")).length === 2);
    check("初めて今日の3軒を終えると結果に「🏅 実績：はじめての3軒」", (await pf.textContent("#achnew")).includes("はじめての3軒") && (await pf.textContent("#achnew")).includes("書き直しなし"));
    check("結果に「あと少しの実績」を1つだけ出す：まだの実績のうち目標にいちばん近いもの（取った・0のものは選ばない。研究の要点 12）", await pf.evaluate(() => { const g = window.__md, s = g.load(), t = g.tally(s), nx = g.nextAch(s), el = document.querySelectorAll("#achnext"); if (!nx) return el.length === 0; const cand = g.ACH.filter((a) => t[a[4]] > 0 && t[a[4]] < a[5]); return el.length === 1 && el[0].textContent.includes(nx.name) && el[0].textContent.includes("あと" + nx.left) && cand.every((a) => t[a[4]] / a[5] <= nx.r + 1e-12) && !g.achGot(s).includes(nx.id); }) && await pf.evaluate(() => window.__md.nextAch(window.__md.load()) !== null));
    await pf.click("#back"); await pf.click("#go-d");
    check("結果を開き直すと実績の知らせは出ない（うるさくしない）", (await pf.locator("#achnew").count()) === 0 && (await pf.locator(".share").count()) === 1);
    await pf.close(); }
  { // 前の版で保存した途中経過（書き直しの数が無い）は、書き直しなしに数えない
    const po = await newPage(); await firstClose(po);
    await po.evaluate((k) => { const g = window.__md, d = g.todayKey(), h = g.houseOf(g.dailyList(d)[0]), r0 = h.S.rooms[0]; localStorage.setItem(k, JSON.stringify({ v: 1, tut: true, days: {}, hdays: {}, rooms: {}, homes: 0, kofi: {}, runs: { d: { mode: "d", date: d, list: g.dailyList(d), res: [], cur: { i: 0, at: { [r0]: h.sol[r0] }, lock: [], hints: 0 }, id: "a" } } })); }, KEY);
    await po.reload(); await po.click("#go-d");
    check("前の版の途中経過（書き直しの数なし）から続けても、書き直しなしの印は付けない", (await po.evaluate(() => window.__md.cur().mv)) === 1);
    await po.close(); }

  // 6. やりこみ：実績・カレンダー・取りこぼした日をあとから
  const base = () => ({ v: 1, tut: true, days: {}, hdays: {}, adays: {}, rooms: {}, homes: 0, runs: {}, kofi: {} });
  async function pageAt(day, w = 390, state = null) {
    const pg = await browser.newPage({ viewport: { width: w, height: 844 } });
    pg.on("pageerror", (e) => errors.push(e.stack));
    pg.on("console", (m) => { if (m.type() === "error" && !isNoise(m.text())) errors.push(m.text()); });
    await pg.addInitScript((at) => { const RD = Date, off = RD.parse(at) - RD.now(); window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(RD.now() + off); } static now() { return RD.now() + off; } }; }, day + "T03:00:00Z");
    await pg.goto(url);
    await pg.evaluate(([k, st]) => { localStorage.clear(); if (st) localStorage.setItem(k, JSON.stringify(st)); }, [KEY, state]);
    await pg.reload();
    return pg;
  }
  { // 実績の数え方（いまの記録から毎回数える）
    const pa = await newPage();
    const r = await pa.evaluate(() => {
      const g = window.__md, A = g.ACH, ids = A.map((a) => a[0]);
      const st = { v: 1, days: {}, hdays: {}, adays: {}, rooms: {}, homes: 12, runs: {}, kofi: {} };
      for (let i = 0; i < 7; i++) st.days["2027-01-0" + (i + 1)] = { h: i < 5 ? [0, 0, 0] : [1, 0, 0], r: i < 2 ? [0, 0, 0] : [1, 1, 1] };
      st.days["2027-01-08"] = { h: [0, 0, 0] }; // 前の版の記録（書き直しの数が無い）は書き直しなしに数えない
      st.hdays["2027-01-10"] = { h: [0, 0], r: [0, 0] }; st.hdays["2027-01-11"] = { h: [0, 0], r: [0, 2] };
      st.adays["2027-01-12"] = { h: [0, 1, 0], r: [0, 0, 3] };
      Object.keys(g.R.ROOMS).forEach((x, j) => (st.rooms[x] = j === 0 ? 9 : 30));
      st.days["2000-01-01"] = 1; // 形のちがう古い記録が混じっても止まらない
      const t = g.tally(st), got = g.achGot(st);
      const st2 = JSON.parse(JSON.stringify(st)); st2.rooms[Object.keys(g.R.ROOMS)[0]] = 10; st2.homes = 50;
      return { n: A.length, uniq: new Set(ids).size === A.length, grp: [0, 1, 2].map((x) => A.filter((a) => a[3] === x).length), t, got, got2: g.achGot(st2), empty: g.achGot({ days: {}, hdays: {}, rooms: {} }).length };
    });
    check("実績は10〜14個・名前が重ならず、腕前・集める・続けるが3つ以上ずつ", r.n >= 10 && r.n <= 14 && r.uniq && r.grp.every((x) => x >= 3), r.grp.join("・"));
    check("実績は記録から数える：遊んだ日9・ヒントなしの日6・書き直しなし10軒・上級2日・読み切り1・あとから1", r.t.days === 9 && r.t.clean === 6 && r.t.one === 10 && r.t.hard === 2 && r.t.hread === 1 && r.t.late === 1 && r.t.minRoom === 9 && ["clean1", "clean5", "one1", "one10", "hard1", "hread", "homes10", "first", "d7", "late1"].every((x) => r.got.includes(x)) && !r.got.includes("rooms10") && !r.got.includes("homes50") && !r.got.includes("d30"), JSON.stringify(r.t));
    check("実績：部屋の数・建てた家が増えると数え直して取れる・記録が空なら実績は0", r.got2.includes("rooms10") && r.got2.includes("homes50") && r.empty === 0);
    await pa.close(); }
  { // 取りこぼした日：何百日分作って、過去7日・始めた日より後・遊んでいない日だけ
    const pl = await newPage();
    const bad = await pl.evaluate(() => {
      const g = window.__md, out = [], day = (n) => new Date(Date.parse("2026-11-04") + n * 864e5).toISOString().slice(0, 10);
      for (let n = 0; n < 700; n++) {
        const k = day(n), s = { days: {}, adays: {} };
        for (let j = Math.max(0, n - 12); j < n; j++) { const x = (j * 7 + n * 3) % 5; if (x === 0) s.days[day(j)] = { h: [0] }; else if (x === 1) s.adays[day(j)] = { h: [0] }; }
        const L = g.lateDays(s, k), want = [];
        for (let j = n - 1; j >= Math.max(0, n - 7); j--) if (!s.days[day(j)] && !s.adays[day(j)]) want.push(day(j));
        if (JSON.stringify(L) !== JSON.stringify(want) || L.some((d) => d >= k || d < "2026-11-04")) out.push(k);
      }
      return out;
    });
    check("取りこぼした日は過去7日のうち遊んでいない日だけ・始めた日より前と今日は出ない（700日分）", bad.length === 0, bad.slice(0, 3).join(","));
    await pl.close(); }
  { // カレンダーの印とあとから遊ぶ（2026-11-20 として開く）
    const st = base();
    st.days["2026-11-19"] = { h: [0, 0, 0], r: [0, 0, 0] }; st.days["2026-11-18"] = { h: [1, 0, 0], r: [0, 0, 0] }; st.days["2026-11-17"] = { h: [2, 1, 0], r: [0, 0, 0] };
    st.hdays["2026-11-19"] = { h: [0, 0], r: [0, 0] };
    const pc = await pageAt("2026-11-20", 390, st);
    check("ホームのカレンダーのボタンに、あとから遊べる日の数が出る", (await pc.getAttribute("#go-cal", "aria-label")).includes("あとから遊べる日 4") && (await pc.textContent("#go-cal .badge")) === "▶4");
    // 今日の3軒を1部屋だけ進めておく（あとから遊んでも消えない）
    await pc.click("#go-d"); await pc.click('#pl .cell[data-c="0"]');
    await pc.click("#back"); await pc.click("#go-cal");
    const cls = (d) => pc.getAttribute(`.cal [data-k="2026-11-${d}"]`, "class");
    check("カレンダー：ヒントなしの日は濃い★3・ヒント1〜2は★2・3回以上は★1、上級の日に「上」", (await cls(19)).includes("p3") && (await cls(18)).includes("p2") && (await cls(17)).includes("p1") && (await pc.textContent('.cal [data-k="2026-11-19"] .hd')) === "上");
    check("カレンダー：取りこぼした過去7日だけ押せる（8日前より前と今日は押せない）", (await pc.locator(".cal button.miss").count()) === 4 && (await pc.locator('.cal button[data-k="2026-11-12"]').count()) === 0 && (await cls(20)).includes("today"));
    check("カレンダー：連続の日は1以上のときだけ小さく出す・休んだ日を責める言葉を書かない", (await pc.textContent("header")).includes("連続 3日") && !/サボ|休んだ|さぼ|失敗|残念/.test(await pc.textContent("#app")));
    check("カレンダー：始めた月より前と今月より先へは行けない", (await pc.isDisabled("#prev")) && (await pc.isDisabled("#next")));
    await pc.click('.cal button[data-k="2026-11-16"]');
    const late = await pc.evaluate(() => { const g = window.__md, c = g.cur(), l = g.dailyList("2026-11-16"); return { mode: g.mode(), ok: c.it.s === l[0].s && c.it.n === l[0].n }; });
    check("取りこぼした日を押すと、その日の今日の3軒と同じ家で遊べる（途中経過は日付ごとの入れ物）", late.mode === "a:2026-11-16" && late.ok && (await pc.textContent("header")).includes("あとから"));
    for (let j = 0; j < 3; j++) { await solveNow(pc); await pc.click("#next"); }
    const after = await pc.evaluate(() => { const g = window.__md, s = g.load(); return { days: Object.keys(s.days).length, a: !!s.adays["2026-11-16"], st: g.streak(s.days), homes: s.homes, d: s.runs.d && s.runs.d.cur ? Object.keys(s.runs.d.cur.at).length : -1, ra: s.runs.a, rs: s.runs["a:2026-11-16"] }; });
    check("あとから遊んだ日は今日の記録・連続の日を増やさず、建てた家には入り、今日の途中経過も消さない", after.a && after.days === 3 && after.st === 3 && after.homes === 3 && after.d === 1 && !after.ra && !after.rs, JSON.stringify(after));
    check("あとから遊んだ結果：シェアと Ko-fi は出さず、新しい実績を「🏅 実績：」で小さく出す", (await pc.locator(".share").count()) === 0 && (await pc.locator(".kofi").count()) === 0 && (await pc.textContent("#achnew")).includes("🏅 実績：あとから設計"));
    await pc.click("#go-cal");
    check("あとから遊んだ日はカレンダーで ↺ に変わり、もう押せない", (await cls(16)).includes("late") && (await pc.textContent('.cal [data-k="2026-11-16"]')).includes("↺") && (await pc.locator(".cal button.miss").count()) === 3);
    await pc.click("#back"); await pc.click("#go-ach");
    check("実績の画面：取った実績は「達成」、まだの実績は条件と進み具合（3/7 など）", (await pc.locator(".ach").count()) === (await pc.evaluate(() => window.__md.ACH.length)) && (await pc.textContent('.ach[data-id="late1"]')).includes("達成") && (await pc.textContent('.ach[data-id="d7"] .pg')) === "3/7" && (await pc.locator('.ach[data-id="d7"] .bar').count()) === 1);
    await pc.close(); }
  { // あとから：A日を途中まで → B日を始める → A日に戻ると続きから（前の日の途中を黙って消さない。CodeRabbit が前のゲームで指摘）
    const pr = await pageAt("2026-11-20", 390, base());
    const step = async () => { const c = await curM(pr), r = c.rooms.find((x) => c.at[x] == null); await pr.click(`.rm[data-r="${r}"]`); await pr.click(`#pl .cell[data-c="${c.sol[r]}"]`); };
    await pr.click("#go-cal"); await pr.click('.cal button[data-k="2026-11-16"]'); await step(); await step();
    await pr.click("#back"); await pr.click("#go-cal"); await pr.click('.cal button[data-k="2026-11-15"]'); await step();
    await pr.click("#back"); await pr.click("#go-cal");
    const mark = await pr.textContent('.cal button[data-k="2026-11-16"]');
    await pr.click('.cal button[data-k="2026-11-16"]');
    const back = await pr.evaluate(() => { const g = window.__md, c = g.cur(), s = g.load(), l = g.dailyList("2026-11-16")[0], b = s.runs["a:2026-11-15"]; return { a: c.it.n === l.n && Object.keys(c.at).length === 2, b: !!b && Object.keys(b.cur.at).length === 1 && b.list[0].n === g.dailyList("2026-11-15")[0].n }; });
    check("あとから：A日を途中まで→B日を始める→A日に戻ると続きから（B日の途中も残る・カレンダーに「続き」）", back.a && back.b && mark.includes("続き"), JSON.stringify(back));
    await pr.close(); }
  { // 別のタブで終えた「あとから」の回を、古いカレンダーから押しても空の回で上書きしない・今日の記録と重なったら知らせる（2026-11-04 CodeRabbit）
    const done = (pg, d, also) => pg.evaluate(([K, d, also]) => { const g = window.__md, s = g.load(), list = g.dailyList(d); s.runs["a:" + d] = { mode: "a", date: d, list, res: list.map(() => ({ h: 0, r: 0 })), cur: null, id: "a" + d, a0: [] }; if (also) s.days[d] = { h: [0, 0, 0], r: [0, 0, 0] }; localStorage.setItem(K, JSON.stringify(s)); }, [KEY, d, also]);
    const pd = await pageAt("2026-11-20", 390, base());
    await pd.click("#go-cal"); await done(pd, "2026-11-16", false);
    await pd.click('.cal button[data-k="2026-11-16"]');
    const r1 = await pd.evaluate(() => { const s = window.__md.load(); return { rec: !!(s.adays || {})["2026-11-16"], run: s.runs["a:2026-11-16"] }; });
    check("別のタブで終えたあとからの回は、古いカレンダーから押しても空の回で上書きせず、その日の記録にする", r1.rec && !r1.run, JSON.stringify(r1));
    await pd.click("#back").catch(() => {}); await pd.goto(pd.url()); await pd.click("#go-cal"); await done(pd, "2026-11-15", true);
    await pd.click('.cal button[data-k="2026-11-15"]'); // その日はもう取りこぼした日ではないので、カレンダーを描き直すだけ
    const redrawn = (await pd.locator('.cal button.miss[data-k="2026-11-15"]').count()) === 0;
    await pd.click("#back"); // ホームで、終えたまま残った回を片付ける
    const r2 = await pd.evaluate(() => ({ redrawn: 0, run: window.__md.load().runs["a:2026-11-15"] || null, toast: (document.querySelector(".toast") || {}).textContent || "", mode: window.__md.mode(), home: !!document.querySelector("#go-cal") }));
    check("あとからの日が別のタブで今日の3軒として記録済みなら、知らせてホームへ戻る（黙って戻らない・残った回は片付ける）", redrawn && r2.toast.includes("別の画面") && r2.home && !r2.run, JSON.stringify(r2));
    await pd.close(); }
  { // load：保存に失敗したあと、片方にしか無い新しいキー（adays）も失わない（両方を先に fresh() で補う）
    const pn2 = await newPage();
    check("保存に失敗したあと、片方の記録にしか無い「あとから」の記録も統合で失わない", await pn2.evaluate((K) => { const g = window.__md, s0 = g.load(); const old = Object.assign({}, s0, { t: 9 }); delete old.adays; mem = JSON.stringify(Object.assign({}, s0, { t: 5, adays: { "2000-01-01": { h: [0], r: [0] } } })); localStorage.setItem(K, JSON.stringify(old)); const r = g.load(); mem = null; const r2 = (() => { mem = JSON.stringify(old); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 5, adays: { "2000-01-02": { h: [0], r: [0] } } }))); const x = g.load(); mem = null; return x; })(); return !!r.adays["2000-01-01"] && !!r2.adays["2000-01-02"]; }, KEY));
    await pn2.close(); }
  { // 0時をまたいで8日前になった日は、カレンダーを開いたままでも始めない
    const pz = await pageAt("2026-11-20", 390, base());
    await pz.click("#go-cal");
    await pz.evaluate(() => { const RD = Object.getPrototypeOf(Date), off = 7 * 864e5; const now = Date.now(); window.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(now + off); } static now() { return now + off; } }; });
    await pz.click('.cal button[data-k="2026-11-13"]');
    check("開いたまま日付が進んで過去7日から外れた日は、あとから始めない", !(await pz.evaluate(() => window.__md.mode())).startsWith("a"));
    await pz.close(); }
  { // とことん：家が次々に出る・平屋→二世帯→注文住宅→希望の多い家・ヒントでは何も減らず終わらない・降りると自己ベスト（2026-11-05「一日で遊べる量が少なすぎる」・2026-11-06「好きなだけ遊んでほしい」satou さん）
    const pe = await pageAt("2026-11-20", 390, base());
    check("とことんの並び（500回）：平屋3→二世帯7→注文住宅20→希望の多い家30、1回の中で同じ家は出ず、どの家もある", await pe.evaluate(() => { const g = window.__md; for (let n = 0; n < 500; n++) { const L = g.endlessList(); if (L.length !== 60 || new Set(L.map((x) => x.s + ":" + x.n)).size !== 60) return false; if (!L.every((x, i) => x.s === (i < 3 ? 0 : i < 10 ? 1 : i < 30 ? 2 : 3))) return false; if (!L.every((x) => Number.isInteger(x.n) && x.n >= 0 && (x.s === 3 ? g.D.H : g.D.P[x.s])[x.n])) return false; } return true; }));
    check("とことんは進むほど難しくなる（部屋の数と希望の種類が減らない・最後は玄関も決まっていない家）", await pe.evaluate(() => { const g = window.__md; for (let n = 0; n < 20; n++) { const H = g.endlessList().map(g.houseOf); for (let i = 1; i < H.length; i++) if (H[i].S.rooms.length < H[i - 1].S.rooms.length || H[i].S.types.length < H[i - 1].S.types.length) return false; if (H[H.length - 1].S.fixed) return false; } return true; }));
    check("とことんの続き（moreList）：足し続けても、全部の家（1825軒）を出し終えるまで同じ家は出ず、出し終えたあとも直前の家を続けない（200回）", await pe.evaluate(() => { const g = window.__md, all = g.D.P.reduce((a, x) => a + x.length, 0) + g.D.H.length; for (let n = 0; n < 200; n++) { const L = g.endlessList(); while (L.length < all) { const m = g.moreList(L); if (!m.length || m.length > 20) return false; L.push(...m); } if (L.length !== all || new Set(L.map(g.keyOf)).size !== all) return false; const m2 = g.moreList(L); if (!m2.length || g.keyOf(m2[0]) === g.keyOf(L[L.length - 1])) return false; if (n >= 20) continue; for (let i = 60; i < 70; i++) if (L[i].s !== 3) return false; } return true; }));
    check("最近遊んだ家（recent）は練習・とことんで後ろに回る：直前の回の家は次の回の60軒に出ない（300回）", await pe.evaluate(() => { const g = window.__md; let recent = {}, t = 1, prev = null; for (let n = 0; n < 300; n++) { const L = g.endlessList(recent); if (prev && L.some((x) => prev.has(g.keyOf(x)))) return false; prev = new Set(L.map(g.keyOf)); for (const x of L) recent[g.keyOf(x)] = t++; const ks = Object.keys(recent).sort((a, b) => recent[a] - recent[b]); for (const k of ks.slice(0, Math.max(0, ks.length - g.RECENT))) delete recent[k]; } return true; }));
    check("練習：同じ種類を300回続けても同じ家は出ない（まだ遊んでいない家を先に）", await pe.evaluate(() => { const g = window.__md; for (const sz of [0, 1, 2, 3]) { const recent = {}, seen = new Set(); for (let n = 0; n < 300; n++) { const it = g.freshOrder(g.poolOf(sz), recent)[0]; const k = g.keyOf(it); if (seen.has(k)) return false; seen.add(k); recent[k] = n + 1; } } return true; }));
    check("ホームに「とことん」の大きなボタン", (await pe.locator("#go-e.main").count()) === 1);
    await pe.click("#go-e");
    await solveNow(pe);
    { const v = await pe.evaluate(() => { const q = document.getElementById("quit"); return { hid: ["tray", "ctl", "ctl2", "guide", "enote"].every((id) => { const e = document.getElementById(id); return e && e.hidden && !e.offsetHeight; }), quit: !!q && !q.hidden && q.offsetHeight > 0 ? q.textContent : "", gap: document.querySelector(".verdict").getBoundingClientRect().top - document.getElementById("pl").getBoundingClientRect().bottom }; });
      check("とことんでも完成したら台・ヒント・全部もどす・とことんの一言を隠し、完成の知らせを家のすぐ下に出す・「ここで降りる」は残り、完成した1軒を数に入れる（2026-11-17）", v.hid && v.gap >= 0 && v.gap <= 40 && v.quit.includes("1軒で終える"), `間 ${Math.round(v.gap)}px ${v.quit}`); }
    { // 完成した直後（次へを押す前）に「ここで降りる」を押すと、完成した1軒が数に入る（2026-11-17）
      const pz = await newPage();
      await firstClose(pz);
      await pz.click("#go-e"); await solveNow(pz); await pz.click("#quit"); await pz.waitForTimeout(150);
      check("とことんで完成した直後でも「ここで降りる」で終わり、完成した1軒が数に入る", await pz.locator("#eres").count() === 1 && (await pz.textContent("#eres")).includes("1軒") && (await pz.evaluate(() => window.__md.load().ebest)) === 1);
      await pz.close();
    }
    await pe.click("#next");
    for (let j = 0; j < 2; j++) { await solveNow(pe); await pe.click("#next"); }
    check("とことんは何軒目かを出し、🎫・回数の残りは出さない", (await pe.textContent("header")).includes("4軒目") && !(await pe.content()).includes("🎫") && (await pe.evaluate(() => window.__md.load().runs.e.life)) === undefined);
    check("完成した家は recent に残る", await pe.evaluate(() => Object.keys(window.__md.load().recent).length === 3));
    await pe.click("#hint");
    check("とことんのヒントは何も減らさず、続けられる", (await pe.evaluate(() => window.__md.cur().hints)) === 1 && !(await pe.locator("#hint").isDisabled()) && (await pe.locator("#quit").count()) === 1);
    await pe.click("#back"); await pe.click("#go-e");
    check("とことんは途中で閉じても続きから（4軒目・ヒント1回のまま）", (await pe.textContent("header")).includes("4軒目") && (await pe.evaluate(() => window.__md.cur().hints)) === 1);
    await pe.click("#hint"); await solveNow(pe); await pe.click("#next");
    for (let j = 0; j < 4; j++) { await pe.click("#hint"); await pe.click("#hint"); await solveNow(pe); await pe.click("#next"); }
    check("ヒントを何回使っても（5軒で10回）とことんは終わらず次の家へ進む", (await pe.textContent("header")).includes("9軒目") && (await pe.evaluate(() => window.__md.mode())) === "e" && !(await pe.locator("#hint").isDisabled()));
    await pe.click("#quit");
    check("降りると建てた数・ヒントの回数と自己ベスト更新が出て、記録に残る（今日の記録・連続には入らない）", (await pe.textContent("#eres")).includes("8軒") && (await pe.textContent("#ehint")).includes("ヒント 10回") && (await pe.textContent("#ebest")).includes("自己ベスト更新") && (await pe.evaluate(() => { const s = window.__md.load(); return s.ebest === 8 && !s.runs.e && Object.keys(s.days).length === 0 && s.homes === 8; })));
    check("終わりの画面に「もう一度とことん」の大きなボタン", (await pe.locator("#go-e.main").count()) === 1);
    await pe.click("#go-e");
    check("次の回の1軒目は前の回で建てた家と重ならない", await pe.evaluate(() => { const s = window.__md.load(); return !s.recent[window.__md.keyOf(s.runs.e.list[0])]; }));
    await pe.click("#quit");
    check("ベストに届かないと、ベストと「あと何軒で更新」を出し、ベストは下げない", (await pe.textContent("#ebest")).includes("あと9軒で更新") && (await pe.evaluate(() => window.__md.load().ebest)) === 8);
    await pe.click("#go-e");
    await pe.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.e.life = 0; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await pe.click("#back"); await pe.click("#go-e");
    check("前の版の🎫の残り（life:0）が入った途中経過も読め、ヒントは押せる", (await pe.textContent("header")).includes("1軒目") && !(await pe.locator("#hint").isDisabled()));
    { const h0 = await pe.evaluate(() => window.__md.cur().hints); await pe.click("#hint"); check("…ヒントを押すとヒントの数が増える（何も減らない）", (await pe.evaluate(() => window.__md.cur().hints)) === h0 + 1); }
    check("2周目も4種類から出し、2周目の中でも同じ家を出さない（moreList の周）", await pe.evaluate(() => { const g = window.__md, all = g.D.P.reduce((a, x) => a + x.length, 0) + g.D.H.length; const L = g.endlessList(); while (L.length < all * 2) { const m = g.moreList(L); if (!m.length) return false; L.push(...m); } const lap2 = L.slice(all, all * 2); return lap2.length === all && new Set(lap2.map(g.keyOf)).size === all && new Set(lap2.map((it) => it.s)).size === 4; }));
    check("合わせた後も最近の家は RECENT 軒まで（新しいほうを残す）", await pe.evaluate(() => { const g = window.__md, r = {}; for (let i = 0; i < 650; i++) r["x:" + i] = 1000 + i; const s = g.trimRecent({ recent: r }); const ks = Object.keys(s.recent); return ks.length === g.RECENT && !s.recent["x:0"] && s.recent["x:649"] === 1649; }));
    await pe.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.e.res = Array.from({ length: 30 }, () => ({ h: 0, r: 0 })); s.runs.e.cur = null; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await pe.click("#back"); await pe.click("#go-e");
    check("とことんの希望の多い家は、ヒントが使え、✓✗も出る（上級とちがう）", (await pe.textContent("header")).includes("希望の多い家") && !(await pe.locator("#hint").isDisabled()) && (await pe.evaluate(() => window.__md.cur().hard)) === false && !(await pe.textContent(".who")).includes("完成まで出ません"));
    await pe.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.e.res = Array.from({ length: 59 }, () => ({ h: 2, r: 3 })); s.runs.e.cur = null; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await pe.click("#back"); await pe.click("#go-e");
    await solveNow(pe);
    check("60軒目を建てても「結果を見る」にならず、並びを足して61軒目へ続く", (await pe.textContent("#next")).includes("次の家") && await pe.evaluate(() => { const r = window.__md.load().runs.e; return r.list.length > 60 && r.res.length === 60 && new Set(r.list.map(window.__md.keyOf)).size === r.list.length; }));
    await pe.click("#next");
    check("61軒目が出る（とことんは降りるまで終わらない）", (await pe.textContent("header")).includes("61軒目"));
    await pe.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.runs.e.res = s.runs.e.list.map(() => ({ h: 0, r: 0 })); s.runs.e.cur = null; s.runs.e.life = 0; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await pe.click("#back");
    check("前の版で並びを使い切った回（life 付き）も、ホームでは続きからになり、開くと家が足されて続く", (await pe.textContent("#go-e")).includes("続きから"));
    await pe.click("#go-e");
    check("…開くと次の家が出る", await pe.evaluate(() => { const r = window.__md.load().runs.e; return window.__md.mode() === "e" && r.list.length > r.res.length; }) && (await pe.locator("#pl .cell").count()) > 0);
    check("保存に失敗したタブと別のタブの recent（最近の家）は両方を合わせる", await pe.evaluate((K) => { const g = window.__md, s0 = g.load(); mem = JSON.stringify(Object.assign({}, s0, { t: 5, recent: { "0:1": 10, "1:2": 50 } })); localStorage.setItem(K, JSON.stringify(Object.assign({}, s0, { t: 9, recent: { "0:1": 30, "2:3": 20 } }))); const r = g.load(); mem = null; return r.recent["0:1"] === 30 && r.recent["1:2"] === 50 && r.recent["2:3"] === 20; }, KEY));
    await pe.close(); }
  { // はじめて開いた日から、上級・とことん・練習を全部遊べる（🔒で開くモードを入れない。2026-11-06 satou さん）
    const pf = await pageAt("2026-11-20", 390, base());
    await firstClose(pf);
    check("はじめて開いた日から、ホームに上級・とことん・練習のボタンがあり押せる", (await pf.locator("#go-h").count()) === 1 && (await pf.locator("#go-e").count()) === 1 && (await pf.locator("#go-p").count()) === 1 && !(await pf.locator("#go-h").isDisabled()) && !(await pf.content()).includes("すると開く"));
    await pf.click("#go-h");
    check("今日の3軒の前でも上級を始められる", (await pf.evaluate(() => window.__md.mode())) === "h" && (await pf.locator("#pl .cell").count()) === 9);
    await pf.close(); }
  { // 320px・390px：ホーム・実績・カレンダー・あとから・結果が横にはみ出さず、押せる所は44px以上
    const st = base(); st.days["2026-11-19"] = { h: [0, 0, 0], r: [0, 1, 0] }; st.adays["2026-11-15"] = { h: [1, 0, 0], r: [0, 0, 0] }; st.hdays["2026-11-19"] = { h: [0, 0], r: [0, 0] }; st.homes = 8;
    mkdirSync(path.join(root, "qa-report"), { recursive: true });
    for (const w of [320, 390]) {
      const pw = await pageAt("2026-11-20", w, st), bad = [];
      const look = async (name) => { await pw.waitForTimeout(500); await pw.screenshot({ path: path.join(root, `qa-report/${name}-${w}.png`), fullPage: true }); const r = await pw.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll("button, a")].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden" && Math.round(e.getBoundingClientRect().height) < 44).map((e) => e.textContent.trim() || e.id), wrap: Math.max(0, ...[...document.querySelectorAll("#wish li")].map((e) => e.getBoundingClientRect().height)) })); if (r.over || r.small.length || r.wrap >= 40) bad.push(`${name}:${r.over ? "はみ出し" : ""}${r.small.join("/")}${r.wrap >= 40 ? "希望が2行" : ""}`); };
      await look("home"); await pw.click("#go-ach"); await look("ach"); await pw.click("#back"); await pw.click("#go-cal"); await look("cal");
      await pw.click('.cal button[data-k="2026-11-18"]'); await look("late-play");
      for (let j = 0; j < 3; j++) { await solveNow(pw); if (j === 2) await look("late-done"); await pw.click("#next"); }
      await look("late-result"); await pw.click("#back"); await pw.click("#go-d"); for (let j = 0; j < 3; j++) { await solveNow(pw); await pw.click("#next"); } await look("result");
      check(`幅${w}px：今日の3軒の結果に「続けて遊ぶ：とことん」の大きなボタン`, (await pw.locator("#go-e.main").count()) === 1);
      await pw.click("#go-e"); await look("endless"); await solveNow(pw); await pw.click("#next"); await pw.click("#quit"); await look("endless-end");
      check(`幅${w}px：ホーム・実績・カレンダー・あとから・結果・とことん（遊ぶ・終わり）が横にはみ出さず、押せる所は44px以上`, bad.length === 0, bad.join(" "));
      await pw.close();
    } }
  { // 色だけで分けない・読み上げ・動きを減らす（shared-workflows routines/game-dev.md A1・A7・A8）
    const pa = await newPage();
    await pa.evaluate(() => { window.__vib = 0; try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => { window.__vib++; return true; } }); } catch (e) {} });
    await firstClose(pa); await pa.click("#go-d");
    const c0 = await curM(pa);
    await pa.click(`#pl .cell[data-c="0"]`); await pa.waitForTimeout(80);
    const live = await pa.textContent("#live");
    check("部屋を置くと、知らせの場所（role=status）に部屋・場所・かなった希望の数が文字で出る", (await pa.getAttribute("#live", "role")) === "status" && live.includes("置きました") && live.includes("北西") && /かなった希望 \d+\/\d+/.test(live), live);
    const st = await pa.evaluate(() => {
      const dots = [...document.querySelectorAll(".dots i")].map((i) => ({ cls: i.className, h: i.getBoundingClientRect().height, bg: getComputedStyle(i).backgroundColor }));
      const cells = [...document.querySelectorAll("#pl .cell")].map((b) => b.getAttribute("aria-label"));
      const lis = [...document.querySelectorAll("#wish li")].map((li) => ({ cls: li.className, sr: [...li.querySelectorAll(".sr")].map((s) => s.textContent).join(""), ol: getComputedStyle(li).outlineStyle }));
      return { dots, cells, lis };
    });
    const on = st.dots.find((d) => d.cls === "on"), rest = st.dots.filter((d) => d.cls === "");
    check("進み具合の点は形でも分かる（いま＝高い・まだ＝中が空）", on && rest.length && rest.every((d) => d.h < on.h && /rgba\(0, 0, 0, 0\)|transparent/.test(d.bg)), JSON.stringify(st.dots));
    check("家のますの名前に場所と中身が入る（例「北西：リビング」・空きは「空き」）", st.cells.length === 6 && st.cells.every((l) => /^(北|南)(西|東|のまん中)：/.test(l)) && st.cells[0].includes(c0.rooms[0] === "gen" ? "玄関" : "：") && st.cells.slice(1).some((l) => l.endsWith("空き")), st.cells.join(" / "));
    check("希望のかなった・かなっていないは、✓✗ に加えて読み上げの文字（と点線の縁）でも出る", st.lis.every((l) => (l.cls.includes("ok") ? l.sr.startsWith("かなった：") : l.cls.includes("ng") ? l.sr.startsWith("かなっていない：") && l.ol === "dashed" : !/かな/.test(l.sr))), JSON.stringify(st.lis));
    await pa.click("#hint"); await pa.waitForTimeout(80);
    const lk = await pa.evaluate(() => [...document.querySelectorAll("#pl .cell.lock")].map((b) => b.getAttribute("aria-label")));
    check("ヒントで置いた部屋は 🔒 に加えて名前でも「動かせない」と分かり、知らせにも出る", lk.length === 1 && lk[0].includes("ヒントで置いた") && (await pa.textContent("#live")).includes("場所を教えました"), lk.join());
    const selCell = await pa.evaluate(() => { const b = [...document.querySelectorAll("#pl .cell.on")].find((x) => !x.classList.contains("lock")); if (!b) return null; b.click(); return document.querySelector(`#pl .cell[data-c="${b.dataset.c}"]`).getAttribute("aria-label"); });
    check("選んだますは枠に加えて名前でも「選んでいる」と分かる", !selCell || selCell.includes("選んでいる"), selCell);
    await solveNow(pa); await pa.waitForTimeout(120);
    check("完成の知らせが文字で出て、取れなかった星は ☆（色だけで分けない）", (await pa.textContent("#live")).includes("完成") && /^☆+$/.test(await pa.locator(".verdict .stars .off").textContent()));
    check("ふつうの設定では、置いたときに振動する", (await pa.evaluate(() => window.__vib)) > 0);
    await pa.click("#back"); await pa.click("#go-cal");
    check("カレンダーの凡例は色に加えて ★ の数でも分かる", /★★★ ヒントなし/.test(await pa.textContent(".legend")) && /★★ ヒント1〜2/.test(await pa.textContent(".legend")));
    // 色の見分けを助ける・動きを減らす
    await pa.evaluate(() => { localStorage.setItem("a11y-v1", JSON.stringify({ cvd: true, calm: true })); });
    await pa.reload(); await firstClose(pa).catch(() => {});
    await pa.evaluate(() => { window.__vib = 0; try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => { window.__vib++; return true; } }); } catch (e) {} });
    await pa.click("#go-d"); await pa.click(`#pl .cell[data-c="0"]`);
    const cv = await pa.evaluate(() => ({ cvd: document.documentElement.classList.contains("a11y-cvd"), ok: getComputedStyle(document.documentElement).getPropertyValue("--ok").trim().toLowerCase(), vib: window.__vib }));
    check("「色の見分けを助ける」で、かなった色が青（#0072B2）に替わる", cv.cvd && cv.ok === "#0072b2", JSON.stringify(cv));
    check("「動きを減らす」で振動しない", cv.vib === 0, String(cv.vib));
    await pa.close(); }
} catch (e) {
  check("QA の操作が最後まで完了する", false, e.message.split("\n")[0]);
} finally {
  try { // キーボードで選んだボタンに枠が出る（all:unset のカレンダーのます目でも消えない。2026-11-04 CodeRabbit の指摘）。止まっても失敗として記録し、レポートまで進む
    const pf = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await pf.goto(url); await pf.evaluate(() => localStorage.clear()); await pf.reload();
    await firstClose(pf).catch(() => {});
    const bad = [];
    for (const open of [null, "#go-cal"]) {
      if (open) await pf.click(open);
      await pf.keyboard.press("Shift");
      bad.push(...await pf.evaluate(() => {
        const cal = document.querySelector(".cal");
        if (cal) { const b = document.createElement("button"); b.className = (cal.querySelector("button") || cal.lastElementChild).className + " miss"; b.textContent = "1"; cal.append(b); }
        return [...document.querySelectorAll("button:not([disabled]),a[href]")].filter((b) => b.checkVisibility()).filter((b) => { b.focus(); const cs = getComputedStyle(b); return !b.matches(":focus-visible") || cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) < 2; }).map((b) => b.className || b.id || b.tagName);
      }));
    }
    check("キーボードで選んだボタン（カレンダーのあとから遊ぶ日も）に枠が出る", bad.length === 0, bad.join(","));
    await pf.close();
  } catch (e) { check("キーボードで選んだボタン（カレンダーのあとから遊ぶ日も）に枠が出る", false, e.message.split("\n")[0]); }
  try { // 引き継ぎコード（別の端末へ記録を移す。shared-workflows template/qa/transfer-check.mjs）
    await checkTransfer({ browser: unpinnedBrowser, url, game: "madori-puzzle", sample: { "madori-v1": JSON.stringify({ v: 1, tut: true, recent: { "0:3": 1762400000000, "2:41": 1762400100000, "3:700": 1762400200000 } }) }, check, open: async (p) => { await firstClose(p).catch(() => {}); } });
  } catch (e) { check("引き継ぎコード", false, e.message.split("\n")[0]); }
  // 保存できないとき：帯 #savewarn でちょうど1つ知らせ、2秒たっても残り、保存できるようになったら消える（2026-11-17。黙って記録が消えないように）
  {
    const cw = await browser.newContext({ viewport: { width: 390, height: 800 } });
    await cw.addInitScript(() => { window.__origSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error("full"); }; });
    const pw = await cw.newPage(); await pw.goto(url); await pw.waitForTimeout(300);
    const nW = () => pw.evaluate(() => document.querySelectorAll("#savewarn").length);
    if (!(await pw.isVisible("#howto-ok"))) await firstClose(pw).then(() => pw.evaluate(() => openHow()));
    await firstClose(pw); await pw.waitForTimeout(100);
    const n1 = await nW(), txt = await pw.evaluate(() => (document.getElementById("savewarn") || {}).textContent || "");
    await pw.waitForTimeout(2000); const n2 = await nW();
    await pw.evaluate(() => { Storage.prototype.setItem = window.__origSetItem; });
    await firstClose(pw).then(() => pw.evaluate(() => openHow())); await firstClose(pw); await pw.waitForTimeout(100); const n3 = await nW();
    check("保存できないブラウザで遊ぶと、帯（#savewarn）でちょうど1つ知らせ、2秒たっても残る・保存できるようになったら消える", n1 === 1 && n2 === 1 && txt.includes("保存できませんでした") && n3 === 0, JSON.stringify([n1, n2, n3, txt]));
    await cw.close();
  }
  // 知らせ（.toast）が出ているあいだも、その下のボタンを押せる（2026-11-17。知らせがボタンをふさがないように）
  {
    const ct = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const pt = await ct.newPage(); await pt.goto(url); await pt.waitForTimeout(300);
    const at = await pt.evaluate(() => { const d = document.getElementById("howto"); if (d && d.open && d.close) d.close(); toast("おしらせの検査"); const t = [...document.querySelectorAll(".toast")].pop(), r = t.getBoundingClientRect(), b = document.createElement("button"); b.id = "qa-under"; b.textContent = "下"; b.style.cssText = "position:fixed;left:0;bottom:0;width:100%;height:" + (innerHeight - r.top + 10) + "px;z-index:1"; b.onclick = () => { b.dataset.hit = "1"; }; document.body.appendChild(b); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pe: getComputedStyle(t).pointerEvents }; });
    await pt.mouse.click(at.x, at.y); await pt.waitForTimeout(50);
    const hit = await pt.evaluate(() => { const b = document.getElementById("qa-under"), on = !!document.querySelector(".toast"), h = b.dataset.hit === "1"; b.remove(); return on && h; });
    check("知らせ（.toast）が出ているあいだも、その下のボタンを押せる（pointer-events:none）", at.pe === "none" && hit, JSON.stringify(at));
    await ct.close();
  }
  await browser.close();
}
check("画面のエラーが無い", errors.length === 0, errors.slice(0, 3).join(" | "));

{ // 見やすさ・読みやすさ・偏り（shared-workflows template/qa/a11y.mjs の写し。routines/game-dev.md「だれでも遊べるように」）
  const { spawnSync } = await import("node:child_process");
  const a = spawnSync(process.execPath, [path.join(root, "qa", "a11y.mjs")], { encoding: "utf8", env: process.env });
  check("見やすさ・読みやすさの検査（qa/a11y.mjs。中身は qa-report/a11y.md）", a.status === 0, (a.stdout.match(/^- ❌.*$/gm) || []).join(" / ") || (a.status ? a.stderr.slice(-300) : ""));
}

const ng = results.filter((r) => !r.ok);
const md = `# 間取りパズル QA\n\n${results.map((r) => `- ${r.ok ? "✅" : "❌"} ${r.name}${r.detail ? `（${r.detail}）` : ""}`).join("\n")}\n\n${ng.length ? `❌ ${ng.length}件` : `✅ ${results.length}項目すべて通過`}\n`;
mkdirSync(path.join(root, "qa-report"), { recursive: true });
writeFileSync(path.join(root, "qa-report/report.md"), md);
console.log(md);
process.exit(ng.length ? 1 : 0);
