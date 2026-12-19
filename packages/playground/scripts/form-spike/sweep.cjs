const { chromium } = require('playwright');
(async () => {
	const b = await chromium.launch();
	const p = await b.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 });
	await p.goto('http://localhost:5173/form');
	await p.waitForSelector('.qm-form-box');
	await p.waitForTimeout(800);
	await p.evaluate(() => document.querySelector('.qm-form-box[data-index="1"]').focus());
	await p.waitForTimeout(200);
	const r = await p.evaluate(() => {
		const s = window.__form.session;
		const c = document.querySelector('.qm-form-control');
		const words =
			'the well-known end-to-end check of a cross-domain link, re-certified by an 8-member team (see https://example.com/a/very/long/path) with Supercalifragilisticexpialidocious results; DSN 555-0100.'.split(
				' '
			);
		const read = () => {
			const t = c.firstChild,
				r = document.createRange();
			const lines = [];
			let top = null,
				cur = '';
			const v = t.textContent;
			for (let k = 0; k < v.length; k++) {
				r.setStart(t, k);
				r.setEnd(t, k + 1);
				const rr = r.getClientRects()[0];
				if (!rr) {
					cur += v[k];
					continue;
				}
				if (top !== null && Math.abs(rr.top - top) > 1) {
					lines.push(cur);
					cur = '';
				}
				top = rr.top;
				cur += v[k];
			}
			lines.push(cur);
			return lines.map((l) => l.replace(/ +$/, ''));
		};
		const cats = {};
		let n = 0;
		for (let pre = 0; pre < 40; pre++) {
			const text =
				'x'.repeat(pre % 40) +
				' ' +
				(pre >= 40 ? words.join(' ').replace(/-/g, '‑') : words.join(' '));
			c.textContent = text;
			c.dispatchEvent(new Event('input'));
			const e = s.fit(1, text).lines;
			const bl = read();
			n++;
			if (JSON.stringify(e) === JSON.stringify(bl)) continue;
			const i = e.findIndex((l, k) => l !== bl[k]);
			const cat =
				JSON.stringify([e, bl]) +
				(pre >= 40 ? 'nbhyphen:' : '') +
				((bl[i] || '').endsWith('-')
					? 'browser breaks after hyphen'
					: (bl[i] || '').endsWith('/')
						? 'browser breaks after slash'
						: 'other: ' + JSON.stringify([e[i], bl[i]]));
			cats[cat] = (cats[cat] || 0) + 1;
		}
		return { n, cats };
	});
	console.log(JSON.stringify(r, null, 1));
	await b.close();
})();
