'use strict';
// Runs the packaged quickbuy script against a mocked Panorama tree and evaluates the
// packaged stylesheet's visibility and layout rules.
//
//   python3 -I tools/extract_test_inputs.py <dir> [--original <original_vpk>]
//   node tools/hud_test.js <dir>
//
// Bounds are estimates in 1080-high HUD units. The mock cannot render Panorama.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const DIR = process.argv[2];
if (!DIR) {
	console.error('usage: node tools/hud_test.js <dir from tools/extract_test_inputs.py>');
	process.exit(2);
}
const SCRIPT = fs.readFileSync(path.join(DIR, 'script.js'), 'utf8');

// ---------- mock panels ----------
class Panel {
	constructor(type, id, classes, parent) {
		this.type = type;
		this.id = id || '';
		this.classes = new Set((classes || '').split(/\s+/).filter(Boolean));
		this.children = [];
		this.parent = parent || null;
		this.text = '';
		this.attrs = {};
		this.style = {};
		this.image = null;
		if (parent) parent.children.push(this);
	}
	add(type, id, classes) { return new Panel(type, id, classes, this); }
	get paneltype() { return this.type; }
	IsValid() { return true; }
	FindChild(id) { return this.children.find(c => c.id === id) || null; }
	FindChildTraverse(id) {
		for (const c of this.children) {
			if (c.id === id) return c;
			const f = c.FindChildTraverse(id);
			if (f) return f;
		}
		return null;
	}
	GetParent() { return this.parent; }
	GetChildCount() { return this.children.length; }
	GetChild(i) { return this.children[i]; }
	SetHasClass(c, on) { if (on) this.classes.add(c); else this.classes.delete(c); }
	BHasClass(c) { return this.classes.has(c); }
	GetAttributeString(k, d) { return k in this.attrs ? this.attrs[k] : d; }
	SetImage(p) { this.image = p; }
}

const buildTree = () => {
	const hud = new Panel('Panel', 'Hud', 'viewing_as_player');
	const gold = hud.add('Panel', 'CurrentGoldAmount');
	gold.add('Label', 'hudCurGoldLabel').text = '0';
	const ctx = hud.add('Panel', 'CitadelHudQuickbuy', 'HudQuickbuy');
	const mini = ctx.add('Panel', 'HudMini', 'HudQuickbuyElement');
	const contents = mini.add('Panel', 'HudMiniContents');
	const next = contents.add('Panel', 'QuickbuyNext', 'CitadelHudQuickbuyEntry');
	next.add('Panel', '', 'ItemReadyIndicator').add('Label', '', 'ItemReadyLabel');
	contents.add('Panel', '', 'QueueSize').add('Label', '', 'ItemReadyLabel');
	const ns = ctx.add('Panel', 'QuickbuyNextSoulsNeeded');
	ns.add('Image', '', 'goldIcon QuickbuyNextSoulsNeededIcon');
	ns.add('Label', 'QuickbuyNextSoulsNeededLabel');
	const pc = ctx.add('Panel', 'QuickbuyUpcomingPreviewContainer');
	for (let n = 2; n <= 5; n++) {
		const slot = pc.add('Panel', `QuickbuyUpcomingPreview${n}`, 'QuickbuyUpcomingPreviewSlot');
		const sn = slot.add('Panel', '', 'QuickbuyUpcomingPreviewSoulsNeeded');
		sn.add('Image', '', 'goldIcon QuickbuyUpcomingPreviewSoulsNeededIcon');
		sn.add('Label', `QuickbuyUpcomingPreview${n}SoulsNeededLabel`);
		const um = slot.add('Panel', '', 'QuickbuyUpcomingMini');
		const entry = um.add('Panel', `QuickbuyPreview${n}Entry`, 'QuickbuyPreviewEntry');
		const icon = entry.add('Panel', 'ModIcon');
		icon.add('Image', 'ModIconImage');
		icon.add('Label', 'mod_tier_label');
	}
	ctx.add('Panel', 'QuickbuyQueue');
	ctx.add('Panel', 'QuickbuySellQueue');
	const total = ctx.add('Panel', 'QuickbuyShopTotalSummary');
	total.add('Label', 'QuickbuyShopTotalCostLabel', 'QuickbuyShopTotalCostLabel');
	return { hud, ctx };
};

const setSellQueue = (ctx, prices) => {
	const q = ctx.FindChildTraverse('QuickbuySellQueue');
	q.children = [];
	prices.forEach((p, i) => {
		const item = q.add('Panel', '', 'QuickbuyItem');
		item.add('Label', 'ModName').text = `Sell Item ${i + 1}`;
		item.add('Label', 'ModCost').text = String(p);
	});
};

const setQueue = (ctx, prices, souls) => {
	const q = ctx.FindChildTraverse('QuickbuyQueue');
	q.children = [];
	prices.forEach((p, i) => {
		const item = q.add('Panel', '', 'QuickbuyItem');
		item.add('Label', 'ModName').text = `Test Item ${i + 1}`;
		item.add('Label', 'ModCost').text = String(p);
		const icon = item.add('Panel', 'ModIcon');
		icon.add('Image', 'ModIconImage').attrs.src = `s2r://icon_${i + 1}.vtex`;
	});
	ctx.SetHasClass('Empty', prices.length === 0);
	ctx.parent.FindChildTraverse('hudCurGoldLabel').text = String(souls);
};

const loadScript = ctx => {
	let scheduled = [];
	let ummHandler = null;
	const $ = {
		GetContextPanel: () => ctx,
		Schedule: (t, fn) => { scheduled.push(fn); },
		DispatchEvent: () => {},
		RegisterForUnhandledEvent: (name, fn) => { ummHandler = fn; },
	};
	vm.runInNewContext(SCRIPT, { $, JSON, Math, Number, String, Object, isFinite, parseInt });
	const tick = () => {
		assert.strictEqual(scheduled.length, 1, 'expected a single Quickbuy refresh');
		scheduled.shift()();
	};
	tick(); // initial $.Schedule(0.0, ...)
	const umm = (key, value) => ummHandler(JSON.stringify({ umm: 1, t: 'set', id: 'enhanced_quickbuy', key, value }));
	return { tick, umm };
};

// ---------- CSS cascade for one property ----------
const parseCss = (text, property = 'visibility') => {
	text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]*;/g, '');
	// strip @keyframes blocks (nested braces)
	let out = '';
	for (let i = 0; i < text.length;) {
		if (text.startsWith('@keyframes', i)) {
			let j = text.indexOf('{', i), depth = 0;
			for (; j < text.length; j++) {
				if (text[j] === '{') depth++;
				else if (text[j] === '}' && --depth === 0) break;
			}
			i = j + 1;
		} else out += text[i++];
	}
	const rules = [];
	let order = 0;
	for (const m of out.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const decls = m[2].split(';').map(d => d.trim()).filter(Boolean);
		const values = decls.filter(d => d.split(':')[0].trim() === property).map(d => d.split(':')[1].trim());
		const ord = order++;
		if (!values.length) continue;
		for (const sel of m[1].split(',').map(s => s.trim()).filter(Boolean)) {
			assert(!/[>+~]/.test(sel), `unsupported combinator in ${sel}`);
			const compounds = sel.split(/\s+/).map(c => {
				const t = { type: null, ids: [], classes: [], pseudo: [] };
				for (const tok of c.match(/[#.:]?[A-Za-z0-9_-]+/g)) {
					if (tok[0] === '#') t.ids.push(tok.slice(1));
					else if (tok[0] === '.') t.classes.push(tok.slice(1));
					else if (tok[0] === ':') t.pseudo.push(tok.slice(1));
					else t.type = tok;
				}
				return t;
			});
			const spec = compounds.reduce((a, c) => [a[0] + c.ids.length, a[1] + c.classes.length + c.pseudo.length, a[2] + (c.type ? 1 : 0)], [0, 0, 0]);
			rules.push({ sel, compounds, spec, order: ord, value: values[values.length - 1] });
		}
	}
	return rules;
};

const matchCompound = (p, c) => !c.pseudo.length && (!c.type || c.type === p.type)
	&& c.ids.every(id => p.id === id) && c.classes.every(cl => p.classes.has(cl));

const matches = (p, compounds) => {
	let i = compounds.length - 1;
	if (!matchCompound(p, compounds[i])) return false;
	let a = p.parent;
	for (i--; i >= 0; i--) {
		while (a && !matchCompound(a, compounds[i])) a = a.parent;
		if (!a) return false;
		a = a.parent;
	}
	return true;
};

const cmp = (x, y) => (x.spec[0] - y.spec[0]) || (x.spec[1] - y.spec[1]) || (x.spec[2] - y.spec[2]) || (x.order - y.order);

const resolved = (rules, p, fallback) => {
	const hits = rules.filter(r => matches(p, r.compounds)).sort(cmp);
	return hits.length ? hits[hits.length - 1].value : fallback;
};
const ownVisibility = (rules, p) => resolved(rules, p, 'visible');
const isShown = (rules, p) => { for (let a = p; a; a = a.parent) if (ownVisibility(rules, a) === 'collapse') return false; return true; };

// The 2560x1440 report places the Broker's right edge near 486 HUD units
// and the centered abilities at +/-189. Allow room for the inventory panel
// (including Settings Plus's optional 73px strip at 120% scale).
function checkLayout(css, count) {
	const properties = new Map();
	const get = (panel, key, fallback) => {
		if (!properties.has(key)) properties.set(key, parseCss(css, key));
		return resolved(properties.get(key), panel, fallback);
	};
	const px = (panel, key) => {
		const value = get(panel, key, key.startsWith('margin-') ? '0px' : undefined);
		assert(/^\d+px$/.test(value), value);
		return parseInt(value, 10);
	};
	for (const [ratio, width] of [['16x9', 1920], ['21x9', 2520], ['16x10', 1728], ['4x3', 1440]]) {
		for (const bars of [false, true]) {
			const { hud, ctx } = buildTree();
			hud.SetHasClass('AspectRatio' + ratio, true);
			hud.SetHasClass('sp-old-investment-bars', bars);
			const mini = ctx.FindChild('HudMini');
			const icon = mini.FindChild('HudMiniContents');
			const label = ctx.FindChild('QuickbuyNextSoulsNeeded');
			const previews = ctx.FindChild('QuickbuyUpcomingPreviewContainer');
			const left = px(mini, 'margin-left') + px(icon, 'margin');
			const bottom = px(mini, 'margin-bottom') + px(mini, 'height') - px(icon, 'height') - px(icon, 'margin');
			const context = `${count}-item HUD, ${ratio}, investment bars=${bars}`;
			assert.strictEqual(px(label, 'margin-left'), left, context);
			assert.strictEqual(px(label, 'margin-bottom'), bottom + px(icon, 'height') + 6, context);
			assert.strictEqual(px(label, 'width'), px(icon, 'width'), context);
			const top = px(label, 'margin-bottom') + px(label, 'height');
			const boxes = [{ x: left, y: bottom, right: left + px(icon, 'width'), top }];
			const flow = get(previews, 'flow-children');
			assert(['right', 'up'].includes(flow));
			let x = px(previews, 'margin-left');
			let y = px(previews, 'margin-bottom');
			for (const slot of previews.children.slice(0, count - 1)) {
				const [price, image] = slot.children;
				const w = Math.max(px(price, 'width'), px(image, 'width'));
				const h = px(price, 'height') + px(price, 'margin-bottom') + px(image, 'height');
				boxes.push({ x, y, right: x + w, top: y + h });
				if (flow === 'right') x += w + px(slot, 'margin-right');
				else y += h + px(slot, 'margin-top');
			}
			boxes.forEach(({ x, y, right }, i) => {
				assert(x >= 494 + (bars ? 88 : 0) || y >= 142, context + ' overlaps Broker');
				assert(right <= width / 2 - 189 || y >= 220, context + ' overlaps abilities');
				for (const earlier of boxes.slice(0, i)) {
					assert(x >= earlier.right + 6 || y >= earlier.top + 6, context + ' overlapping or out of order');
				}
			});
			const header = ctx.add('Panel', '', 'QuickbuyShopSummaryContainer');
			const queue = ctx.add('Panel', 'QuickBuyQueueContainer').add('Panel', '', 'QuickbuyQueueOuter');
			ctx.SetHasClass('gShopOpen', true);
			assert.strictEqual(px(header, 'margin-left'), ratio === '4x3' ? 17 : 90, context + ' shop inset');
			for (const nested of [false, true]) {
				hud.SetHasClass('gShopOpen', nested);
				assert.strictEqual(px(queue, 'margin-left'), px(header, 'margin-left'), context + ' shop alignment');
			}
			checks++;
		}
	}
}

// ---------- scenarios ----------
const ORIGINAL = 'original mod (reference)';
const variants = {
	'1-item': { css: 'css_1.css', max: 1 },
	'2-items': { css: 'css_2.css', max: 2 },
	'3-items': { css: 'css_3.css', max: 3 },
	[ORIGINAL]: { css: 'css_orig.css', max: 5 },
};
if (!fs.existsSync(path.join(DIR, variants[ORIGINAL].css))) {
	console.log('note: css_orig.css not found; skipping the original-mod reference run');
	delete variants[ORIGINAL];
}

const PRICES = [800, 500, 1250, 3000, 6200, 400];
let checks = 0;
for (const [name, v] of Object.entries(variants)) {
	const css = fs.readFileSync(path.join(DIR, v.css), 'utf8');
	if (name !== ORIGINAL) checkLayout(css, v.max);
	const before = checks;
	const rules = parseCss(css);
	const summary = [];
	for (const pcSetting of [undefined, 1, 2, 3, 4, 5]) {
		for (let qlen = 0; qlen <= 6; qlen++) {
			for (const state of ['play', 'shop', 'dead', 'hud_off']) {
				const { hud, ctx } = buildTree();
				const { tick, umm } = loadScript(ctx);
				if (pcSetting !== undefined) umm('preview_count', pcSetting);
				if (state === 'hud_off') umm('show_hud_items', false);
				if (state === 'shop') hud.SetHasClass('gShopOpen', true);
				if (state === 'dead') hud.SetHasClass('dead', true);
				setQueue(ctx, PRICES.slice(0, qlen), 300);
				tick();

				const mini = ctx.FindChildTraverse('HudMini');
				const visibleSlots = [2, 3, 4, 5].filter(n => isShown(rules, ctx.FindChildTraverse(`QuickbuyUpcomingPreview${n}`)));
				const shown = (isShown(rules, mini) ? 1 : 0) + visibleSlots.length;

				const effCount = pcSetting === undefined ? 3 : pcSetting; // script default is 3
				let expected = 0;
				if (state === 'play') expected = Math.min(qlen, v.max === 1 ? 1 : Math.min(v.max, effCount));
				if (state === 'hud_off') expected = Math.min(qlen, 1); // native HudMini is not gated by the setting
				assert.strictEqual(shown, expected, `${name} pc=${pcSetting} q=${qlen} ${state}: shown ${shown} != ${expected}`);
				// visible previews are always the leading slots (2, 3, ...), never a gap
				assert.deepStrictEqual(visibleSlots, [2, 3, 4, 5].slice(0, visibleSlots.length));
				// each visible preview shows its queue item's cumulative remaining souls and icon
				let running = 0;
				const remaining = PRICES.slice(0, qlen).map(p => Math.max(0, (running += p) - 300));
				visibleSlots.forEach(n => {
					assert.strictEqual(ctx.FindChildTraverse(`QuickbuyUpcomingPreview${n}SoulsNeededLabel`).text, String(remaining[n - 1]));
					assert.strictEqual(ctx.FindChildTraverse(`QuickbuyPreview${n}Entry`).FindChildTraverse('ModIconImage').image, `s2r://icon_${n}.vtex`);
				});
				if (state === 'play' && qlen > 0) {
					assert.strictEqual(ctx.FindChildTraverse('QuickbuyNextSoulsNeededLabel').text, String(remaining[0]));
					assert.ok(isShown(rules, ctx.FindChildTraverse('QuickbuyNextSoulsNeeded')));
				}
				// corner badge / count label over the native icon stay hidden in our builds
				if (name !== ORIGINAL) {
					ctx.SetHasClass('ItemsReady', true);
					const qs = ctx.FindChildTraverse('HudMiniContents').children.find(c => c.classes.has('QueueSize'));
					assert.ok(!isShown(rules, qs), `${name}: QueueSize badge visible`);
					assert.ok(!isShown(rules, qs.children[0]), `${name}: count label visible`);
				}
				if (state === 'play' && qlen === 6) summary.push(`slider=${pcSetting === undefined ? 'unset(3)' : pcSetting}:${shown}`);
				checks++;
			}
		}
	}
	console.log(`${name.padEnd(26)} ${checks - before} scenarios; items shown with 6 queued -> ${summary.join('  ')}`);
}

// Documented price examples (README, REVIEW and 4x3-test-instructions.txt): 300 souls and
// three different, unrelated 800-soul items. Labels are listed left to right.
const priceExamples = [
	{ sells: [], labels: ['500', '1300', '2100'] },
	{ sells: [800], labels: ['100', '900', '1700'] }, // an 800-soul sale counts as 400
];
for (const [name, v] of Object.entries(variants)) {
	const rules = parseCss(fs.readFileSync(path.join(DIR, v.css), 'utf8'));
	for (const example of priceExamples) {
		const { ctx } = buildTree();
		const { tick } = loadScript(ctx);
		setQueue(ctx, [800, 800, 800], 300);
		setSellQueue(ctx, example.sells);
		tick();
		const shown = [ctx.FindChildTraverse('QuickbuyNextSoulsNeededLabel').text];
		[2, 3, 4, 5].forEach(n => {
			if (isShown(rules, ctx.FindChildTraverse(`QuickbuyUpcomingPreview${n}`))) {
				shown.push(ctx.FindChildTraverse(`QuickbuyUpcomingPreview${n}SoulsNeededLabel`).text);
			}
		});
		assert.deepStrictEqual(shown, example.labels.slice(0, Math.min(3, v.max)), `${name} price example`);
		checks++;
	}
}

// The builds share one script. Mirror the native HUD branch and the two
// visibility rules in hud.css, including the parent of the purchased items.
const hudRules = parseCss(`
	#StatsAndModsContainer { visibility: visible; }
	#StatsAndModsContainer.gEditingBuilds { visibility: collapse; }
` + fs.readFileSync(path.join(DIR, 'css_1.css'), 'utf8'));

function browserFixture({ betterBuilds = true, hidden = false } = {}) {
	const { hud, ctx } = buildTree();
	const core = hud.add('Panel', '', 'HudCore');
	const shop = core.add('CitadelHudHeroShop', 'CitadelHudHeroShop', 'gShopOpen');
	const stats = core.add('CitadelHudActivePlayerStats', 'hudActivePlayerStats', 'gShopOpen');
	const editor = core.add('CitadelHudHeroBuilds', 'CitadelHudHeroBuilds');
	const items = core.add('Panel', 'StatsAndModsContainer', 'gShopOpen');
	const lower = items.add('Panel', 'LowerLeft');
	const slots = lower.add('Panel', 'ModsContainer');
	for (const panel of [hud.FindChild('CurrentGoldAmount'), ctx]) {
		hud.children.splice(hud.children.indexOf(panel), 1);
		lower.children.push(panel);
		panel.parent = lower;
	}
	const manager = hud.add('PopupManager', 'PopupManager');
	const popup = manager.add('PopupBuildBrowser', '', hidden ? 'PopupPanel Hidden' : 'PopupPanel');
	const selector = popup.add('Panel', 'BuildsContent').add('CitadelHeroBuildsSelector', 'HeroBuildSelector');
	if (betterBuilds) selector.add('Panel', 'GemList');
	const writes = [];
	items.SetHasClass = (name, on) => {
		writes.push([name, on]);
		Panel.prototype.SetHasClass.call(items, name, on);
	};
	setQueue(ctx, [800, 800], 300);
	const { tick, umm } = loadScript(ctx);
	const advance = n => { for (let i = 0; i < n; i++) tick(); };
	return { hud, core, shop, stats, editor, items, slots, ctx, manager, popup, selector, writes, advance, umm };
}

// Model screen pixels returned by Panorama, including a clamped HUD origin.
// The inventory's width already includes its own 120% scaling.
function liveHud(width, scale, edge, origin = 0) {
	const f = browserFixture({ hidden: true });
	for (const p of [f.shop, f.stats, f.items]) p.classes.clear();
	const box = (panel, x, y, w, h) => {
		panel.actualuiscale_x = panel.actualuiscale_y = scale;
		panel.actuallayoutwidth = w * scale;
		panel.actuallayoutheight = h * scale;
		panel.GetPositionWithinWindow = () => ({ x: (origin + x) * scale, y: (1080 - y - h) * scale });
		return panel;
	};
	box(f.items, 0, 0, width, 1080);
	box(f.ctx, 0, 0, 800, 1080);
	box(f.slots, 26, 20, edge - 26, 122).actualuiscale_x *= 1.2;
	const bar = f.core.add('Panel', 'AbilitiesContainer').add('Panel', 'hud_signature');
	box(bar, width / 2 - 189, 10, 378, 204);
	const mini = f.ctx.FindChild('HudMini');
	const label = f.ctx.FindChild('QuickbuyNextSoulsNeeded');
	const previews = f.ctx.FindChild('QuickbuyUpcomingPreviewContainer');
	setQueue(f.ctx, [800, 800, 800], 300);
	return { ...f, box, bar, mini, label, previews };
}

function checkLiveHud(css, count) {
	const rules = parseCss(css, 'flow-children');
	const px = (p, key) => {
		assert(/^\d+px$/.test(p.style[key]), p.id + ' missing ' + key);
		return parseInt(p.style[key], 10);
	};
	for (const [width, edge, scale] of [
		[1920, 494, 4 / 3], [1920, 384, 1], [1920, 582, 2], [1920, 633, 1],
		[1728, 494, 1], [1728, 582, 1], [1440, 494, 8 / 9], [1440, 384, 1], [2520, 540, 1],
	]) {
		const f = liveHud(width, scale, edge, 120);
		f.advance(3);
		const x = px(f.mini, 'marginLeft') + 4;
		const y = px(f.mini, 'marginBottom') + 20;
		const limit = width / 2 - 189 - 8;
		if (edge + 80 <= limit) assert.strictEqual(x, edge + 10);
		else assert(y >= 150 && x + 70 <= edge, 'raise above inventory end');
		assert.strictEqual(px(f.label, 'marginLeft'), x);
		assert.strictEqual(px(f.label, 'marginBottom'), y + 76);
		const boxes = [[x, y]];
		const flow = resolved(rules, f.previews);
		assert(['up', 'right'].includes(flow));
		for (let i = 0; i < count - 1; i++) {
			boxes.push([px(f.previews, 'marginLeft') + (flow === 'right' ? i * 78 : 0),
				px(f.previews, 'marginBottom') + (flow === 'up' ? i * 112 : 0)]);
		}
		boxes.forEach(([a, b], index) => {
			assert(a >= 0 && a + 70 <= limit && b + 104 <= 1080, 'stay on the inventory side of abilities');
			assert(a >= edge + 8 || b >= 150, 'clear inventory');
			for (const [u, v] of boxes.slice(0, index)) {
				assert(Math.abs(a - u) >= 78 || Math.abs(b - v) >= 112, 'separate icons and prices');
			}
		});
		checks++;
	}
}

for (const [name, v] of Object.entries(variants)) {
	if (name !== ORIGINAL) checkLiveHud(fs.readFileSync(path.join(DIR, v.css), 'utf8'), v.max);
}

// Same HUD instance, from a seasonal row to a shorter inventory and back.
{
	const f = liveHud(1920, 1, 384);
	const section = f.slots.add('Panel');
	const broker = f.box(section.add('Panel', 'ModPurchasedPanelChristmasBroker'), 390, 20, 100, 100);
	f.advance(2);
	assert.strictEqual(f.mini.style.marginLeft, '500px', 'out-of-flow Broker artwork');
	broker.visible = false;
	f.advance(2);
	assert.strictEqual(f.mini.style.marginLeft, '390px', 'hidden Broker releases its space');
	f.slots.children = [];
	f.advance(2);
	assert.strictEqual(f.label.style.marginLeft, '394px', 'removed Broker');
	f.box(f.slots, 26, 20, 565, 122);
	f.advance(2);
	assert.strictEqual(f.label.style.marginLeft, '601px', 'a wider inventory with no known seasonal ID');
	assert(f.ctx.BHasClass('EqbStackPreviews'));
	f.box(f.bar, 663, 10, 594, 204);
	f.advance(2);
	assert(parseInt(f.mini.style.marginBottom, 10) >= 130, 'expanded center bar forces a lift');
	f.box(f.slots, 26, 20, 358, 122);
	f.advance(2);
	assert(f.ctx.BHasClass('EqbRowPreviews') && !f.ctx.BHasClass('EqbStackPreviews'));
	assert.strictEqual(f.mini.style.marginBottom, '0px');
	assert.strictEqual(f.label.FindChild('QuickbuyNextSoulsNeededLabel').text, '500');
	checks++;
}

{
	const f = liveHud(1920, 1, 494);
	const neighbor = f.box(f.slots.GetParent().add('Panel', 'NewFeature'), 496, 20, 90, 104);
	f.advance(2);
	assert.strictEqual(f.label.style.marginLeft, '596px', 'space after a new sibling');
	assert(f.ctx.BHasClass('EqbStackPreviews'));
	neighbor.visible = false;
	f.advance(2);
	assert.strictEqual(f.label.style.marginLeft, '504px');
	assert(f.ctx.BHasClass('EqbRowPreviews'));
	checks++;
}

{
	const f = liveHud(1440, 1, 494);
	const blocker = f.slots.GetParent().add('Panel', 'TallHudPanel');
	f.box(blocker, 375, 165, 100, 875);
	f.advance(2);
	assert(parseInt(f.label.style.marginLeft, 10) + 70 <= 367);
	assert(parseInt(f.previews.style.marginBottom, 10) + 216 <= 1080);
	checks++;
}

{
	const f = liveHud(1728, 1, 494);
	const health = f.core.add('Panel', 'gameplay_hud').add('Panel', 'health_and_abilities_container');
	const bars = health.add('Panel', 'HealthBarContent').add('Panel', 'hud_health_bars');
	f.box(bars, 578, 150, 90, 190);
	f.advance(2);
	assert.strictEqual(f.label.style.marginLeft, '504px', 'primary stays put');
	assert(parseInt(f.previews.style.marginLeft, 10) + 70 <= 570, 'raised previews avoid health');
	checks++;
}

for (const invalidate of [
	f => { f.slots.actuallayoutwidth = 0; },
	f => { f.slots.visible = false; },
	f => { f.slots.id = 'RenamedInventory'; },
	f => { f.ctx.actualuiscale_x = 0; },
	f => { f.ctx.GetPositionWithinWindow = undefined; },
	f => { f.slots.GetPositionWithinWindow = () => { throw new Error('detached panel'); }; },
	f => { f.items.classes.add('gShopOpen'); },
	f => { f.items.classes.add('gEditingBuilds'); },
	f => f.umm('enabled', false),
	f => setQueue(f.ctx, [], 0),
]) {
	const f = liveHud(1920, 1, 384);
	f.advance(2);
	assert(f.ctx.BHasClass('EqbRowPreviews'));
	invalidate(f);
	f.advance(2);
	assert(!f.ctx.BHasClass('EqbRowPreviews') && !f.ctx.BHasClass('EqbStackPreviews'));
	for (const panel of [f.mini, f.label, f.previews]) {
		assert.strictEqual(panel.style.marginLeft, null);
		assert.strictEqual(panel.style.marginBottom, null);
	}
	assert.deepStrictEqual(f.writes, [], 'no writes to the inventory');
	checks++;
}

{
	const f = liveHud(1920, 1, 494);
	let writes = 0;
	f.mini.style = new Proxy({}, { set(obj, key, value) { writes++; obj[key] = value; return true; } });
	f.advance(10);
	assert.strictEqual(writes, 2, 'a stationary HUD must not be rewritten');
	f.label.id = 'Removed';
	const replacement = f.ctx.add('Panel', 'QuickbuyNextSoulsNeeded');
	f.advance(2);
	assert.strictEqual(replacement.style.marginLeft, '504px', 'replacement panel is positioned');
	assert.strictEqual(f.label.style.marginLeft, null, 'no stale override on the old child');
	checks++;
}

for (const close of ['hidden', 'removed']) {
	const f = browserFixture();
	f.items.classes.add('gEditingBuilds');
	f.advance(5);
	assert(!isShown(hudRules, f.slots) && !isShown(hudRules, f.ctx));
	assert.deepStrictEqual(f.writes, [], 'the open browser owns the transition');
	if (close === 'hidden') f.popup.classes.add('Hidden');
	else f.manager.children = [];
	f.advance(2);
	assert.deepStrictEqual(f.writes, [], 'allow time for the native close animation');
	f.advance(5);
	assert(isShown(hudRules, f.slots) && isShown(hudRules, f.ctx), `item HUD still hidden after browser ${close}`);
	f.shop.classes.clear();
	f.stats.classes.clear();
	f.items.classes.clear();
	setQueue(f.ctx, [1200], 400);
	f.advance(2);
	assert(isShown(hudRules, f.ctx.FindChild('HudMini')));
	assert.strictEqual(f.ctx.FindChildTraverse('QuickbuyNextSoulsNeededLabel').text, '800');
	f.items.classes.add('gEditingBuilds');
	f.advance(15);
	assert.deepStrictEqual(f.writes, [['gEditingBuilds', false]], 'one repair per close');
	checks++;
}

for (const open of [false, true]) {
	const f = browserFixture();
	f.manager.children = [];
	f.shop.SetHasClass('gShopOpen', open);
	f.stats.SetHasClass('gShopOpen', open);
	Panel.prototype.SetHasClass.call(f.items, 'gShopOpen', !open);
	f.advance(10);
	assert.deepStrictEqual(f.writes, [['gShopOpen', open]]);
	assert.strictEqual(isShown(hudRules, f.ctx.FindChild('HudMini')), !open);
	checks++;
}

for (const [name, change] of Object.entries({
	'normal close': f => f.items.classes.delete('gEditingBuilds'),
	'active editor': f => f.editor.classes.add('gEditingBuilds'),
	'shop editing': f => f.shop.classes.add('gEditingBuilds'),
	'stats editing': f => f.stats.classes.add('gEditingBuilds'),
	'conflicting shop state': f => f.stats.classes.clear(),
	'missing editor': f => f.core.children.splice(f.core.children.indexOf(f.editor), 1),
	'detached branch': f => f.core.children.splice(f.core.children.indexOf(f.items), 1),
	'expired visit': f => {
		f.items.classes.delete('gEditingBuilds');
		f.advance(11);
		f.items.classes.add('gEditingBuilds');
	},
	'replaced manager': f => { f.manager.id = 'Old'; f.hud.add('PopupManager', 'PopupManager'); },
	'disabled mod': f => f.umm('enabled', false),
	'quick reopen': f => { f.advance(2); f.manager.children.push(f.popup); },
	'overlapping popups': f => {
		f.popup.classes.add('Hidden');
		f.manager.children.push(f.popup);
		f.manager.add('PopupBuildBrowser', '', 'PopupPanel').add('Panel', 'HeroBuildSelector').add('Panel', 'GemList');
	},
	'native recovery': f => { f.advance(2); f.items.classes.delete('gEditingBuilds'); },
})) {
	const f = browserFixture();
	f.items.classes.add('gEditingBuilds');
	f.manager.children = [];
	change(f);
	f.advance(15);
	assert.deepStrictEqual(f.writes, [], name);
	checks++;
}
for (const options of [{ betterBuilds: false }, { hidden: true }]) {
	const f = browserFixture(options);
	f.items.classes.add('gEditingBuilds');
	f.manager.children = [];
	f.advance(12);
	assert.deepStrictEqual(f.writes, [], 'no visible Better Builds browser was observed');
	checks++;
}
{
	const f = browserFixture();
	f.items.classes.add('gEditingBuilds');
	f.manager.children = [];
	f.stats.classes.add('gEditingBuilds');
	f.advance(2);
	f.stats.classes.delete('gEditingBuilds');
	f.advance(3);
	assert.deepStrictEqual(f.writes, [], 'wait for four matching samples');
	f.advance(1);
	assert.deepStrictEqual(f.writes, [['gEditingBuilds', false]], 'late peer release');
	checks++;
}
{
	const f = browserFixture();
	f.popup.IsValid = () => { throw new Error('popup removed'); };
	setQueue(f.ctx, [1800], 300);
	f.advance(1);
	assert.strictEqual(f.ctx.FindChildTraverse('QuickbuyNextSoulsNeededLabel').text, '1500');
	f.manager.children = [];
	const row = f.ctx.FindChild('QuickbuyQueue').GetChild(0);
	row.BHasClass = () => { throw new Error('row removed'); };
	assert.throws(() => f.advance(1), /row removed/);
	setQueue(f.ctx, [2200], 300);
	f.advance(1);
	assert.strictEqual(f.ctx.FindChildTraverse('QuickbuyNextSoulsNeededLabel').text, '1900');
	assert.deepStrictEqual(f.writes, []);
	checks++;
}
console.log(`OK: ${checks} checks passed (including ${priceExamples.length * Object.keys(variants).length} price examples)`);
