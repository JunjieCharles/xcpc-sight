// Optional HTTP/Chrome verification; screenshots stay under ignored outputs/.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import test from "node:test";
import { xiamenForecastFixture } from "./fixtures/xiamen-forecast.mjs";

const debuggerUrl = process.env.QUALIFICATION_BROWSER_URL;
const siteUrl = process.env.QUALIFICATION_SITE_URL || "http://127.0.0.1:8016/";

test("qualification tabs, deep links, filters and shared responsive layout", { skip: !debuggerUrl, timeout: 90000 }, async () => {
  const target = await (await fetch(`${debuggerUrl}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    assert.equal(result.exceptionDetails, undefined);
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let i = 0; i < 120; i++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    assert.fail(`Timed out: ${expression}`);
  };
  try {
    await send("Runtime.enable");
    await send("Page.enable");
    await mkdir("outputs/qualification", { recursive: true });
    const layout = () => evaluate(`(() => {
      const main = document.querySelector('main');
      const sidebar = document.querySelector('.series-sidebar').getBoundingClientRect();
      const content = document.querySelector('.app-content').getBoundingClientRect();
      return { mainWidth: main.getBoundingClientRect().width, sidebarX: sidebar.x, sidebarWidth: sidebar.width, contentX: content.x, contentWidth: content.width, columns: getComputedStyle(main).gridTemplateColumns };
    })()`);
    for (const [width, height] of [[2560, 1440], [1920, 1080], [1440, 1000], [1024, 768], [844, 390], [390, 844]]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 844 });
      await send("Page.navigate", { url: `${siteUrl}?series=2026-2027` });
      await waitFor("document.querySelector('#participant-rating-tab').getAttribute('aria-selected') === 'true' && !document.querySelector('#series-view').hidden");
      const sharedLayout = await layout();
      assert.ok(sharedLayout.mainWidth >= width - 20, "all pages use the available viewport width");
      assert.ok(sharedLayout.sidebarX <= 32, "outer whitespace stays small");
      if (width > 850) assert.ok(sharedLayout.contentX >= sharedLayout.sidebarX + sharedLayout.sidebarWidth, "SERIES stays left on desktop");
      else assert.equal(sharedLayout.sidebarX, sharedLayout.contentX, "narrow screens share a stacked layout");
      const checkLayout = async name => {
        assert.deepEqual(await layout(), sharedLayout, `${name}: shared navigation and content geometry`);
        assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), true, name);
        await evaluate("scrollTo(0, 0)");
        await new Promise(resolve => setTimeout(resolve, 80));
        const shot = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(`outputs/qualification/layout-${name}-${width}.png`, Buffer.from(shot.data, "base64"));
      };
      await checkLayout("rating");
      let safeStyle;
      for (const mode of ["wf", "ecf", "ccpcf"]) {
        await send("Page.navigate", { url: `${siteUrl}?series=2026-2027&view=${mode}` });
        await waitFor(`!document.querySelector('#qualification-view').hidden && document.querySelector('#${mode}-tab').getAttribute('aria-selected') === 'true'`);
        await checkLayout(mode);
        const currentSafeStyle = await evaluate("(() => { const style = getComputedStyle(document.querySelector('td.qualification-safe')); return { background: style.backgroundColor, color: style.color, emphasis: style.boxShadow }; })()");
        if (mode === "wf") safeStyle = currentSafeStyle;
        else assert.deepEqual(currentSafeStyle, safeStyle, "both boards share the same confirmed-place styling");
        assert.notEqual(currentSafeStyle.emphasis, "none");
        assert.equal(await evaluate("document.querySelector('.qualification-disclaimer').textContent"), "民间数据，仅供参考，不代表官方结果");
        assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), true);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-method, .qualification-station-nav, #qualification-view input[type=number]').length"), 0);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-stats, .qualification-explanation, .qualification-assumption').length"), 0);
        assert.equal(await evaluate("document.querySelector('.qualification-disclaimer').nextElementSibling.className"), "qualification-legend");
        assert.equal(await evaluate("document.querySelectorAll('.qualification-rule-notice, .section-heading .qualification-rule-link').length"), 0);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-round-one').length"), mode === "ecf" ? 1 : 0);
        if (mode === "ecf") {
          assert.match(await evaluate("document.querySelector('.qualification-round-one').textContent"), /118 校、230 支晋级队伍/);
          const links = await evaluate("[...document.querySelectorAll('.qualification-round-one a')].map(a => [a.href, a.target])");
          assert.deepEqual(links, [
            [new URL("sources/icpc-2026-ecf-round1.pdf", siteUrl).href, "_blank"],
            ["https://icpc.pku.edu.cn/tzgg/92f0fd6f200f483aa038285627410acf.htm", "_blank"],
          ]);
          if (width === 390 || width === 1440) {
            const pdf = await fetch(links[0][0]);
            assert.equal(pdf.status, 200);
            assert.match(pdf.headers.get("content-type"), /^application\/pdf/);
            assert.equal(Buffer.from(await pdf.arrayBuffer()).toString("ascii", 0, 5), "%PDF-");
          }
          assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-station-title')].slice(0, 3).map(e => e.textContent)"), ["沈阳", "南昌", "西安"]);
        }
        if (mode !== "ccpcf") {
          const nanchangHeader = "[...document.querySelectorAll('.qualification-station-title')].find(e => e.textContent === '南昌').parentElement";
          assert.deepEqual(await evaluate(`[...${nanchangHeader}.querySelectorAll('small')].map(e => e.textContent)`), ["12-20"]);
          const controls = "document.querySelector('.qualification-forecast-metrics')";
          assert.match(await evaluate(`${controls}.textContent`), mode === "wf" ? /按香港前瞻推演/ : /香港前瞻推演第二轮.*230.*报名名单/);
          assert.deepEqual(await evaluate(`[...${controls}.querySelectorAll('button')].map(b => b.textContent)`),
            ["综合战力", "XCPC Rating", "XCPC Elo", "本赛季 Rating", "网络赛排名"]);
          const colors = "['safe','school-risk','uncertain','displaced','duplicate'].map(kind => document.querySelectorAll('td[data-role=selected].qualification-' + kind).length)";
          assert.deepEqual(await evaluate(colors), mode === "wf" ? [6, 0, 1, 1, 0] : [230, 0, 0, 0, 0]);
          assert.equal(await evaluate("document.querySelectorAll('td.qualification-forecast-qualified').length"), mode === "wf" ? 1 : 10);
          const projected = "[...document.querySelectorAll('td.qualification-forecast-qualified .qualification-school')].map(e => e.textContent)";
          if (mode === "wf") assert.deepEqual(await evaluate(projected), ["香港中文大学（深圳）"]);
          else {
            assert.equal(await evaluate(`${projected}.at(-1)`), "上海电力大学");
            assert.equal(await evaluate("document.querySelectorAll('.qualification-table tbody td:last-child.qualification-region-edge').length"), 0);
          }
          await evaluate(`${controls}.querySelectorAll('button')[4].click()`);
          if (mode === "ecf") assert.equal(await evaluate(`${projected}.at(-1)`), "西南科技大学");
          await evaluate(`${controls}.querySelector('button').click()`);
          assert.deepEqual(await evaluate("[...document.querySelectorAll('td.qualification-safe .qualification-badge')].map(tag => tag.textContent)"),
            Array(mode === "wf" ? 6 : 230).fill("确定出线"));
        }
        assert.equal(await evaluate("document.querySelector('.qualification-rule-link').href"), {
          wf: "https://icpc.pku.edu.cn/tzgg/38783e6dda71402abbd1f6c28e6b6779.htm",
          ecf: "https://icpc.pku.edu.cn/tzgg/109d767bb4464b24a5aa18563b65238e.htm",
          ccpcf: "https://ccpc.io/rules/369",
        }[mode]);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-channel-heading .qualification-rule-link').length"), 1);
        assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-quota-list strong')].filter(e => e.textContent.includes('（本页不包含）')).map(e => e.textContent.split('（')[0])"), {
          wf: [], ecf: ["奖励", "推广"], ccpcf: ["女生专场", "高职高专", "承办奖励", "港澳台及海外学校"],
        }[mode]);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-quota-list li').length"), mode === "ccpcf" ? 6 : 4);
        assert.equal(await evaluate("(() => { const rows = [...document.querySelectorAll('.qualification-quota-list li')]; return rows.every((row, i) => row.querySelector('strong').textContent && row.querySelector('span').textContent && (!i || row.getBoundingClientRect().top >= rows[i - 1].getBoundingClientRect().bottom)); })()"), true, "quota categories occupy separate rows with counts and descriptions");
        assert.equal(await evaluate("document.querySelectorAll('.qualification-channels p').length"), 0);
        assert.doesNotMatch(await evaluate("document.querySelector('.qualification-channels').textContent"), /当前|最佳站内名次|未纳入本表|待核验|不模拟|本页面不含/);
        if (mode === "ccpcf") {
          assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-station-title')].map(e => e.textContent)"), ["长春", "乐山", "荆州", "厦门"]);
          assert.match(await evaluate("document.querySelector('.qualification-toolbar [aria-live]').textContent"), /^显示 \d+ 行$/);
          assert.equal(await evaluate("document.querySelectorAll('td[data-role=selected].qualification-safe').length"), 120);
          assert.equal(await evaluate("document.querySelectorAll('.qualification-forecast-metrics, .qualification-key.qualification-pending, .qualification-key[class*=pressure], td.qualification-forecast').length"), 0);
          assert.match(await evaluate("document.querySelector('.qualification-table thead th:last-child').textContent"), /厦门.*300 支正式队/);
          for (const [channel, row] of [[1, 84], [2, 31]]) {
            assert.equal(await evaluate(`document.querySelectorAll('.qualification-table tbody tr:nth-child(${row}) td.qualification-channel-${channel}-bottom').length`), 4);
          }

          // Exercise the archived pre-contest controls before reloading the finished page.
          const { snapshot, preview } = xiamenForecastFixture();
          await evaluate(`import('./js/qualification-view.mjs').then(({renderQualification}) => {
            renderQualification(document.querySelector('#qualification-view'), ${JSON.stringify(snapshot)}, 'ccpcf', [${JSON.stringify(preview)}]);
          })`);
          assert.equal(await evaluate("document.querySelectorAll('td[data-role=selected]').length"), 121);
          assert.equal(await evaluate("document.querySelectorAll('td.qualification-forecast-qualified').length"), 23);
          assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-legend .qualification-forecast, .qualification-legend .qualification-forecast-qualified')].map(key => key.textContent)"), ["前瞻排名", "预计出线"]);
          for (const [selector, labels, color] of [
            ["td.qualification-forecast-qualified", ["预计出线", "前瞻排名"], "rgb(236, 229, 250)"],
            ["td.qualification-forecast:not(.qualification-forecast-qualified)", ["前瞻排名"], "rgb(248, 245, 252)"],
          ]) {
            assert.deepEqual(await evaluate(`[...document.querySelector('${selector}').querySelectorAll('.qualification-tags > span')].map(tag => tag.textContent)`), labels);
            assert.equal(await evaluate(`getComputedStyle(document.querySelector('${selector}')).backgroundColor`), color);
          }
          assert.equal(await evaluate("document.querySelector('td.qualification-forecast .qualification-tags > :last-child').title"), "厦门站前瞻第 1 名");
          assert.deepEqual(await evaluate("['safe','uncertain','displaced'].map(s => document.querySelectorAll('td.qualification-' + s).length)"), [16, 88, 17]);
          assert.equal(await evaluate("[...document.querySelectorAll('td[data-role=selected]')].every(td => td.querySelector('.qualification-badge').textContent === (td.classList.contains('qualification-safe') ? '确定出线' : '待定出线'))"), true);
          assert.equal(await evaluate("document.querySelectorAll('.qualification-host-mark, .qualification-final, .qualification-region-key').length"), 0);
          assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-channel-1-key, .qualification-channel-2-key')].map(e => e.textContent)"), ["实线框：第一名额出线区域", "虚线框：第二名额出线区域"]);
          for (const [channel, lastRow, pseudo, style] of [[1, 92, "::before", "solid"], [2, 33, "::after", "dashed"]]) {
            assert.equal(await evaluate(`document.querySelectorAll('td.qualification-channel-${channel}-top').length`), 4);
            assert.equal(await evaluate(`document.querySelectorAll('td.qualification-channel-${channel}-bottom').length`), 4);
            assert.equal(await evaluate(`document.querySelectorAll('.qualification-table tbody tr:nth-child(${lastRow}) > td.qualification-channel-${channel}-bottom').length`), 4);
            assert.deepEqual(await evaluate(`(() => { const s = getComputedStyle(document.querySelector('td.qualification-channel-${channel}-bottom'), '${pseudo}'); return [s.borderBottomWidth, s.borderBottomStyle, s.pointerEvents]; })()`), ["3px", style, "none"]);
            assert.deepEqual(await evaluate(`(() => { const s = getComputedStyle(document.querySelector('td.qualification-channel-${channel}-top'), '${pseudo}'); return [s.top, s.left, s.right]; })()`), ["0px", "0px", "0px"]);
          }
          assert.match(await evaluate("document.querySelector('.qualification-channels').textContent"), /女生专场.*仅限女队参赛.*高职高专/);
          const metrics = "document.querySelector('.qualification-forecast-metrics')";
          assert.equal(await evaluate(`document.getElementById(${metrics}.getAttribute('aria-labelledby')).textContent`), "前瞻排名指标");
          assert.deepEqual(await evaluate(`[...${metrics}.querySelectorAll('button')].map(b => b.textContent)`),
            ["综合战力", "XCPC Rating", "XCPC Elo", "本赛季 Rating", "网络赛排名"]);
          const activeMetric = `${metrics}.querySelectorAll('button[aria-pressed="true"]')`;
          assert.deepEqual(await evaluate(`[...${activeMetric}].map(b => b.textContent)`), ["综合战力"]);
          const shell = "document.querySelector('.qualification-scroll')";
          const offsets = `[${shell}.scrollLeft, ${shell}.scrollTop]`;
          await evaluate(`${shell}.scrollTo(130, 1250)`);
          const beforeMetric = await evaluate(offsets);
          assert.ok(beforeMetric[1] > 0);
          if (width === 390) assert.ok(beforeMetric[0] > 0);
          await evaluate(`[...${metrics}.querySelectorAll('button')].find(b => b.textContent === 'XCPC Elo').click()`);
          assert.deepEqual(await evaluate(offsets), beforeMetric);
          assert.deepEqual(await evaluate(`[...${activeMetric}].map(b => b.textContent)`), ["XCPC Elo"]);
          assert.equal(await evaluate("document.querySelectorAll('td.qualification-forecast-qualified').length"), 19);
          assert.equal(await evaluate("document.querySelectorAll('td.qualification-displaced').length"), 15);
          if (width === 1440 || width === 390) {
            await evaluate(`(() => {
              const search = document.querySelector('.qualification-toolbar input');
              search.value = '同济大学';
              search.dispatchEvent(new Event('input'));
              document.querySelector('[aria-label="下一个搜索结果"]').click();
              ${shell}.scrollTo(180, 2800);
            })()`);
            const currentMatch = "document.querySelector('.qualification-match-active').dataset.matchKey";
            const beforeSearchSwitch = await evaluate(`[${offsets}, ${currentMatch}]`);
            await evaluate(`[...${metrics}.querySelectorAll('button')].find(b => b.textContent === '网络赛排名').click()`);
            assert.deepEqual(await evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve([${offsets}, ${currentMatch}])))`), beforeSearchSwitch);
          }
          await send("Page.reload", { ignoreCache: true });
          await waitFor("!document.querySelector('#qualification-view').hidden && document.querySelector('#ccpcf-tab').getAttribute('aria-selected') === 'true'");
        }
        assert.equal(await evaluate("document.querySelectorAll('.qualification-boundary, .qualification-risk').length"), 0);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-host-mark').length"), mode === "wf" ? 2 : 0);
        if (mode === "wf") {
          assert.equal(await evaluate("document.querySelector('.qualification-host-mark').textContent"), "承办学校资格");
          assert.match(await evaluate("document.querySelector('.qualification-host-mark').title"), /沈阳站校排第 7.*资格待核验/);
          const hostColors = await evaluate("['.qualification-host-key', 'td.qualification-host-performance', '.qualification-host-mark'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor)");
          assert.deepEqual(hostColors, ["rgb(197, 223, 251)", "rgb(197, 223, 251)", "rgba(0, 0, 0, 0)"]);
          assert.equal(await evaluate("(() => { const tag = document.querySelector('.qualification-host-mark'); const a = tag.getBoundingClientRect(); const cell = tag.closest('td').getBoundingClientRect(); return a.left >= cell.left && a.right <= cell.right && a.width > 0; })()"), true, "host marker fits inside its cell");
        }
        if (mode === "wf") {
          assert.equal(await evaluate("[...document.querySelectorAll('td.qualification-uncertain .qualification-badge, td.qualification-displaced .qualification-badge')].every(b => b.textContent === '待定出线')"), true);
          assert.equal(await evaluate("document.querySelector('.qualification-key.qualification-displaced').textContent"), "按前瞻本校将被挤出");
          assert.ok(await evaluate("[...document.querySelectorAll('td.qualification-safe .qualification-school')].some(s => s.textContent === '清华大学')"));
        }
        if (mode === "ecf") {
          const header = title => `[...document.querySelectorAll('thead th')].find(e => e.querySelector('.qualification-station-title')?.textContent === '${title}').textContent`;
          assert.deepEqual(await evaluate("[...document.querySelectorAll('.qualification-key.qualification-duplicate')].map(el => el.textContent)"), ["重复", "达上限"]);
          assert.deepEqual(await evaluate("[...new Set([...document.querySelectorAll('td.qualification-duplicate .qualification-badge')].map(el => el.textContent))].sort()"), ["达上限", "重复"]);
          assert.deepEqual(await evaluate("[...new Set([...document.querySelectorAll('td.qualification-duplicate')].map(el => getComputedStyle(el).backgroundColor))]"), ["rgb(240, 242, 244)"]);
          assert.deepEqual(await evaluate("[...document.querySelectorAll('tr:nth-child(-n+2) td:last-child.qualification-forecast .qualification-badge:first-child')].map(el => el.textContent)"), ["达上限", "重复"]);
          assert.match(await evaluate(header("上海")), /上海.*360 队.*12-06/);
          assert.match(await evaluate(header("南昌")), /南昌.*393 队.*12-20/);
          assert.equal(await evaluate("document.querySelector('.qualification-key.qualification-displaced').textContent"), "按前瞻本队将被挤出");
          assert.equal(await evaluate("document.querySelectorAll('td.qualification-forecast-qualified').length"), 10);
          assert.equal(await evaluate("document.querySelectorAll('td[data-role=selected]').length"), 230);
          assert.deepEqual(await evaluate("[15, 16, 20, 21].map(n => document.querySelector('.qualification-table tbody tr:nth-child(' + n + ') td .qualification-team-name').textContent)"),
            ["路边大狗疯狂撕咬", "大家觉得呢？", "面包", "SYSU_ucup-team7102"]);
          const zhejiang = await evaluate(`Array.from(document.querySelectorAll('.qualification-team'))
            .filter(card => card.querySelector('.qualification-school').textContent === '浙江理工大学')
            .map(card => ({name: card.querySelector('.qualification-team-name').textContent,
              role: card.closest('td').dataset.role, rank: card.querySelector('.qualification-school-rank')?.textContent ?? null}))`);
          assert.deepEqual(zhejiang.find(t => t.name === "happy baby"), { name: "happy baby", role: "duplicate", rank: null });
          assert.deepEqual(zhejiang.find(t => t.name === "是啊，吃什么"), { name: "是啊，吃什么", role: "selected", rank: "校内 1" });
          assert.deepEqual(zhejiang.find(t => t.name === "Orz"), { name: "Orz", role: "selected", rank: "校内 2" });
        }
        assert.equal(await evaluate("document.querySelectorAll('td.qualification-region-top').length"), mode === "ccpcf" ? 0 : mode === "wf" ? 8 : 7);
        assert.equal(await evaluate("document.querySelectorAll('td.qualification-region-bottom').length"), mode === "ccpcf" ? 0 : mode === "wf" ? 8 : 7);
        assert.equal(await evaluate("document.querySelectorAll('td.qualification-final.qualification-region-edge').length"), 0);
        assert.equal(await evaluate("[...document.querySelectorAll('td.qualification-region-bottom')].every(cell => getComputedStyle(cell).borderBottomWidth === '3px')"), true);
        assert.equal(await evaluate("(() => { const card = document.querySelector('.qualification-team').getBoundingClientRect(); const badge = document.querySelector('.qualification-badge').getBoundingClientRect(); const school = document.querySelector('.qualification-school').getBoundingClientRect(); return Math.abs(card.right - badge.right) < 1 && Math.abs(card.top - badge.top) < 1 && (school.top >= badge.bottom - 1 || school.right <= badge.left + 1); })()"), true, "tag is pinned top-right without overlapping school");
        if (width === 2560) assert.equal(await evaluate("Math.max(...[...document.querySelectorAll('.qualification-table tbody tr')].map(row => row.getBoundingClientRect().height)) < 70"), true, "wide closed cards stay compact");
        assert.equal(await evaluate("document.querySelectorAll('.qualification-search-navigation button:disabled').length"), 2);
        if (mode === "wf") assert.match(await evaluate("document.querySelector('.qualification-channels').textContent"), /区域赛 · 8 个.*EC Final · 5–8 个/);
        assert.equal(await evaluate("(() => { const widths = Array.from(document.querySelectorAll('.qualification-table thead th')).slice(1).map(cell => cell.getBoundingClientRect().width); return Math.max(...widths) - Math.min(...widths) < 1; })()"), true, "all station columns have equal width, including pending and EC Final");
        if (width >= 740) {
          assert.equal(await evaluate("document.querySelector('.qualification-scroll').scrollWidth <= document.querySelector('.qualification-scroll').clientWidth + 1"), true, `${mode} at ${width}: table fits`);
          assert.equal(await evaluate("document.querySelector('.qualification-table thead th:last-child').getBoundingClientRect().right <= document.querySelector('.qualification-scroll').getBoundingClientRect().right + 1"), true);
        }
        assert.ok(await evaluate("document.querySelectorAll('.qualification-safe').length > 1"));
        const rows = await evaluate("document.querySelectorAll('.qualification-table tbody tr').length");
        assert.ok(rows >= (mode === "wf" ? 10 : 5));
        assert.equal(await evaluate("document.querySelectorAll('.qualification-team summary, .qualification-team details, details.qualification-team').length"), 0, "cells are not expandable");
        await evaluate("document.querySelector('#qualification-view').scrollIntoView({block: 'start'})");
        await new Promise(resolve => setTimeout(resolve, 150));
        const screenshot = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(`outputs/qualification/${mode}-${width}.png`, Buffer.from(screenshot.data, "base64"));
        await evaluate("document.querySelector('.qualification-channels').scrollIntoView({block: 'start'})");
        const channelsScreenshot = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(`outputs/qualification/${mode}-${width}-channels.png`, Buffer.from(channelsScreenshot.data, "base64"));
        await evaluate("document.querySelector('.qualification-toolbar').scrollIntoView({block: 'start'})");
        await new Promise(resolve => setTimeout(resolve, 100));
        const tableScreenshot = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(`outputs/qualification/${mode}-${width}-table.png`, Buffer.from(tableScreenshot.data, "base64"));
        if (mode === "ccpcf" && [1440, 390].includes(width)) {
          for (const channel of [1, 2]) {
            await evaluate(`document.querySelector('.qualification-channel-${channel}-bottom').scrollIntoView({block: 'center'})`);
            const borderScreenshot = await send("Page.captureScreenshot", { format: "png" });
            await writeFile(`outputs/qualification/ccpcf-${width}-border-${channel}.png`, Buffer.from(borderScreenshot.data, "base64"));
          }
        }
        if (mode === "ecf" && width === 2560) {
          await evaluate("const shell = document.querySelector('.qualification-scroll'); const end = [...document.querySelectorAll('td.qualification-region-bottom')].at(-1); shell.scrollTop = end.offsetTop - shell.clientHeight / 2;");
          const boundaryShot = await send("Page.captureScreenshot", { format: "png" });
          await writeFile("outputs/qualification/ecf-boundary.png", Buffer.from(boundaryShot.data, "base64"));
          await evaluate("document.querySelector('.qualification-scroll').scrollTop = 0");
        }
        await evaluate("document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').value = '同济大学'; document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').dispatchEvent(new Event('input'))");
        assert.ok(await evaluate("document.querySelectorAll('.qualification-match').length > 0"));
        const matchCount = await evaluate("document.querySelectorAll('.qualification-match').length");
        assert.ok(matchCount > 1);
        const activeIndex = () => evaluate("Array.from(document.querySelectorAll('.qualification-match')).findIndex(cell => cell.classList.contains('qualification-match-active'))");
        assert.equal(await activeIndex(), 0);
        const pageY = await evaluate("scrollY");
        await evaluate("document.querySelector('[aria-label=\"下一个搜索结果\"]').click()");
        assert.equal(await activeIndex(), 1);
        assert.match(await evaluate("document.querySelector('.qualification-toolbar [aria-live]').textContent"), /^2 \/ /);
        await evaluate("document.querySelector('[aria-label=\"上一个搜索结果\"]').click()");
        assert.equal(await activeIndex(), 0);
        await evaluate("document.querySelector('[aria-label=\"上一个搜索结果\"]').click()");
        assert.equal(await activeIndex(), matchCount - 1);
        assert.equal(await evaluate("scrollY"), pageY, "navigation only scrolls the table");
        assert.equal(await evaluate("(() => { const cell = document.querySelector('.qualification-match-active').getBoundingClientRect(); const shell = document.querySelector('.qualification-scroll').getBoundingClientRect(); const head = document.querySelector('.qualification-table thead').getBoundingClientRect(); return cell.top >= head.bottom - 1 && cell.top < shell.bottom; })()"), true, "active result is visible below sticky header");
        await evaluate("document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}))");
        assert.equal(await activeIndex(), 0);
        await evaluate("document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', shiftKey: true}))");
        assert.equal(await activeIndex(), matchCount - 1);
        await evaluate("document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').value = '不存在的大学xyz'; document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').dispatchEvent(new Event('input'))");
        assert.equal(await evaluate("document.querySelectorAll('.qualification-match').length"), 0);
        assert.match(await evaluate("document.querySelector('.qualification-toolbar [aria-live]').textContent"), /0 个匹配/);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-search-navigation button:disabled').length"), 2);
        await evaluate("document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').value = ''; document.querySelector('[aria-label=\"盘点搜索学校队伍成员\"]').dispatchEvent(new Event('input'))");
        assert.equal(await evaluate("document.querySelectorAll('.qualification-table tbody tr').length"), rows);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-match-active').length"), 0);
        assert.equal(await evaluate("document.querySelectorAll('.qualification-search-navigation button:disabled').length"), 2);
      }
      await evaluate("document.querySelector('#wf-tab').click()");
      await waitFor("document.querySelector('#wf-tab').getAttribute('aria-selected') === 'true' && !document.querySelector('#qualification-view').hidden");
      assert.equal(await evaluate("new URL(location.href).searchParams.get('view')"), "wf");
      await evaluate("history.back()");
      await waitFor("document.querySelector('#ccpcf-tab').getAttribute('aria-selected') === 'true' && !document.querySelector('#qualification-view').hidden");
      await evaluate("document.querySelector('#review-tab').click()");
      await waitFor("!document.querySelector('#review-view').hidden");
      assert.equal(await evaluate("document.querySelector('#qualification-view').hidden"), true);
      await checkLayout("review");
      if (width >= 1920) {
        await waitFor("document.querySelector('#review-body tr:not(.virtual-spacer)') !== null");
        assert.equal(await evaluate("(() => { const shell = document.querySelector('#review-scroll'); return shell.scrollWidth <= shell.clientWidth + 1; })()"), true, "wide review has no horizontal scroll");
        assert.equal(await evaluate("(() => { const shell = document.querySelector('#review-scroll'); return Math.abs(shell.querySelector('table').getBoundingClientRect().width - shell.clientWidth) < 1; })()"), true, "review fills available width without clipping");
        await evaluate("document.querySelector('#review-scroll').scrollIntoView({block: 'start'})");
        const reviewShot = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(`outputs/qualification/review-table-${width}.png`, Buffer.from(reviewShot.data, "base64"));
      }
      await evaluate("document.querySelector('#preview-tab').click()");
      await waitFor("!document.querySelector('#preview-view').hidden");
      await checkLayout("preview");
      await waitFor("document.querySelector('#preview-view .preview-table tbody tr:not(.virtual-spacer)') !== null");
      assert.equal(await evaluate("(() => { const table = document.querySelector('#preview-view .preview-table'); return table.getBoundingClientRect().width >= table.parentElement.clientWidth - 1; })()"), true, "preview table fills its container");
      if (width === 2560) {
        assert.equal(await evaluate("(() => { const table = document.querySelector('#preview-view .preview-table'); const cells = [...table.querySelectorAll('thead th')]; return Math.abs(table.getBoundingClientRect().width - table.parentElement.clientWidth) < 1 && [200, 170, 190].every((w, i) => Math.abs(cells[i].getBoundingClientRect().width - w) < 1); })()"), true, "wide preview fills container and retains frozen column widths");
      }
      await evaluate("document.querySelector('#preview-view .preview-table').parentElement.scrollIntoView({block: 'start'})");
      const previewTableShot = await send("Page.captureScreenshot", { format: "png" });
      await writeFile(`outputs/qualification/preview-table-${width}.png`, Buffer.from(previewTableShot.data, "base64"));
      await evaluate("document.querySelector('#participant-rating-tab').click()");
      await waitFor("!document.querySelector('#series-view').hidden");
      await evaluate("document.querySelector('[data-series-id=\"2025-2026\"]').click()");
      await waitFor("document.querySelector('[data-series-id=\"2025-2026\"]').getAttribute('aria-current') === 'page' && !document.querySelector('#series-view').hidden");
      assert.equal(await evaluate("document.querySelector('#wf-tab').hidden && document.querySelector('#ecf-tab').hidden && document.querySelector('#ccpcf-tab').hidden"), true);
      await evaluate("document.querySelector('#problem-rating-tab').click()");
      await waitFor("!document.querySelector('#problem-rating-view').hidden");
      await checkLayout("problem-rating");
    }
    assert.deepEqual(errors, []);
  } finally {
    socket.close();
    await fetch(`${debuggerUrl}/json/close/${target.id}`);
  }
});
