const { chromium } = require('playwright');
const fs = require('fs');
const dpr = Number(process.argv[2] || 2);
const out = `/tmp/spike/shots/dpr${dpr}`;
fs.mkdirSync(out, { recursive: true });
const QUIET = `.qm-form-box{box-shadow:none!important;background:transparent!important;outline:none!important}
.qm-form-box::after{display:none!important}
.qm-form-control{caret-color:transparent!important}`;
(async () => {
	const b = await chromium.launch();
	const p = await b.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: dpr });
	p.on('pageerror', (e) => console.log('pageerror:', e.message));
	await p.goto('http://localhost:5173/form');
	await p.waitForSelector('.qm-form-box');
	await p.addStyleTag({ content: QUIET });
	await p.evaluate(() => document.fonts.ready);
	await p.waitForTimeout(800);
	const clip = async (idx) => {
		const r = await p.locator(`.qm-form-box[data-index="${idx}"]`).boundingBox();
		return { x: r.x - 3, y: r.y - 3, width: r.width + 6, height: r.height + 6 };
	};
	const shot = async (name, idx) => {
		await p.locator(`.qm-form-box[data-index="${idx}"]`).scrollIntoViewIfNeeded();
		await p.waitForTimeout(400);
		await p.screenshot({ path: `${out}/${name}.png`, clip: await clip(idx) });
	};
	const box = (idx) => p.locator(`.qm-form-box[data-index="${idx}"]`);
	const ctl = () => p.locator('.qm-form-control');
	const facts = {};
	const info = async (idx) =>
		p.evaluate((i) => {
			const s = window.__form.session;
			const w = s.widgets()[i];
			const c = document.querySelector('.qm-form-control');
			const lines = [];
			if (c && c.isContentEditable) {
				// the browser's own line breaks, read off a mirror with the same style
				const m = document.createElement('div');
				const cs = getComputedStyle(c);
				for (const k of [
					'fontFamily',
					'fontSize',
					'lineHeight',
					'paddingLeft',
					'paddingRight',
					'paddingTop',
					'whiteSpace',
					'overflowWrap',
					'boxSizing',
					'width',
					'fontKerning'
				])
					m.style[k] = cs[k];
				m.style.position = 'absolute';
				m.style.visibility = 'hidden';
				m.style.width = c.clientWidth + 'px';
				c.parentElement.appendChild(m);
				m.textContent = c.innerText;
				const t = m.firstChild;
				const range = document.createRange();
				let top = null;
				let cur = '';
				for (let k = 0; k < c.innerText.length; k++) {
					range.setStart(t, k);
					range.setEnd(t, k + 1);
					const rr = range.getClientRects()[0];
					if (!rr) {
						cur += c.innerText[k];
						continue;
					}
					if (top !== null && Math.abs(rr.top - top) > 1) {
						lines.push(cur);
						cur = '';
					}
					top = rr.top;
					cur += c.innerText[k];
				}
				lines.push(cur);
				m.remove();
			}
			return {
				engine: c ? s.fit(i, c.innerText) : w.fit,
				browserLines: lines.map((l) => l.replace(/[ \n]+$/, '')),
				zoomPxPerPt: document.querySelector('.qm-page-layer').clientWidth / s.pageSize(0).widthPt
			};
		}, idx);

	// 1. same value, typed vs rest
	await shot('name-rest', 0);
	await box(0).focus();
	facts.name = await info(0);
	await shot('name-typed', 0);
	// 2. long value: shrink to fit
	const long = 'Lt Col Casey B. Sample, DSN 555-0100, Comm (555) 555-0100, Building 1600';
	await ctl().fill(long);
	await ctl().dispatchEvent('input');
	facts.long = await info(0);
	await shot('long-typed', 0);
	await ctl().blur();
	await p.mouse.click(5, 5);
	await shot('long-rest', 0);
	// 3. multiline wrap, with hyphens and a long word
	const para =
		'Led an 8-member team that rebuilt the base network core, restoring service to 2,100 users in six hours; re-certified the cross-domain link and well-known end-to-end checks.\nSecond statement: supercalifragilisticexpialidocious-adjacent wording.';
	await box(1).focus();
	await ctl().fill(para);
	await ctl().dispatchEvent('input');
	facts.para = await info(1);
	await shot('para-typed', 1);
	await ctl().blur();
	await p.mouse.click(5, 5);
	await shot('para-rest', 1);
	// 4. tiny box (9pt tall): focus zoom
	await box(6).focus();
	await p.waitForTimeout(300);
	facts.tiny = await info(6);
	await shot('tiny-typed', 6);
	await p.screenshot({ path: `${out}/tiny-zoomed-page.png` });
	// keep zoom: move focus to the other full_name box, then capture the tiny box at rest at the same zoom
	await box(0).focus();
	await shot('tiny-rest', 6);
	await ctl().blur();
	await p.mouse.click(5, 5);
	// 5. dropdown
	await shot('choice-rest', 3);
	await box(3).focus();
	await shot('choice-typed', 3);
	await ctl().blur();
	await p.mouse.click(5, 5);
	// 6. Non-WinAnsi characters
	await box(0).focus();
	await ctl().fill('Zoë Ångström — 李小龍');
	await ctl().dispatchEvent('input');
	facts.unicode = await info(0);
	await shot('unicode-typed', 0);
	await ctl().blur();
	await p.mouse.click(5, 5);
	await shot('unicode-rest', 0);
	await p.screenshot({ path: `${out}/page-after.png` });
	// 7. wrap sweep: engine lines vs the browser's own, over many texts in the multiline box
	await box(1).focus();
	await p.waitForTimeout(200);
	facts.sweep = await p.evaluate(() => {
		const s = window.__form.session;
		const c = document.querySelector('.qm-form-control');
		const words =
			'the well-known end-to-end check of a cross-domain link, re-certified by an 8-member team (see https://example.com/a/very/long/path) with Supercalifragilisticexpialidocious results; DSN 555-0100.'.split(
				' '
			);
		const read = () => {
			const m = document.createElement('div');
			const cs = getComputedStyle(c);
			for (const k of [
				'fontFamily',
				'fontSize',
				'lineHeight',
				'paddingLeft',
				'paddingRight',
				'whiteSpace',
				'overflowWrap',
				'wordBreak',
				'boxSizing',
				'fontKerning'
			])
				m.style[k] = cs[k];
			m.style.position = 'absolute';
			m.style.visibility = 'hidden';
			m.style.width = c.clientWidth + 'px';
			c.parentElement.appendChild(m);
			m.textContent = c.innerText;
			const t = m.firstChild,
				r = document.createRange();
			const lines = [];
			let top = null,
				cur = '';
			for (let k = 0; k < c.innerText.length; k++) {
				r.setStart(t, k);
				r.setEnd(t, k + 1);
				const rr = r.getClientRects()[0];
				if (!rr) {
					cur += c.innerText[k];
					continue;
				}
				if (top !== null && Math.abs(rr.top - top) > 1) {
					lines.push(cur);
					cur = '';
				}
				top = rr.top;
				cur += c.innerText[k];
			}
			lines.push(cur);
			m.remove();
			return lines.map((l) => l.replace(/[ \n]+$/, ''));
		};
		let total = 0,
			mismatched = [];
		for (let pre = 0; pre < 40; pre++) {
			const text = 'x'.repeat(pre) + ' ' + words.join(' ');
			c.textContent = text;
			c.dispatchEvent(new Event('input'));
			const e = s.fit(1, text).lines;
			const bl = read();
			total++;
			if (JSON.stringify(e) !== JSON.stringify(bl))
				mismatched.push({ pre, engine: e, browser: bl });
		}
		return { total, mismatchedCount: mismatched.length, examples: mismatched.slice(0, 3) };
	});
	fs.writeFileSync(`${out}/facts.json`, JSON.stringify(facts, null, 1));
	console.log(JSON.stringify(facts, null, 1));
	await b.close();
})();
