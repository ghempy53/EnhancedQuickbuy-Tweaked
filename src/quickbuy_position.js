// Positions are in Quickbuy units, with y measured up from the bottom.
// Keep the 70x70 icon, 6px separation and 28px price together as one tile.
const measureQuickbuy = context => {
	const lower = context.GetParent();
	if (!lower || lower.id !== 'LowerLeft' || lower.FindChild('CitadelHudQuickbuy') !== context) return;
	const items = lower.GetParent();
	if (!items || items.id !== 'StatsAndModsContainer' || items.BHasClass('gShopOpen') ||
		items.BHasClass('gEditingBuilds')) return;
	const core = items.GetParent();
	const slots = lower.FindChild('ModsContainer');
	const sx = context.actualuiscale_x, sy = context.actualuiscale_y;
	if (!core || !slots || !(sx > 0 && sy > 0 && context.actuallayoutheight > 0) ||
		!context.GetPositionWithinWindow) return;
	const origin = context.GetPositionWithinWindow();
	const bottom = origin.y + context.actuallayoutheight;
	const bounds = panel => {
		if (!panel || !panel.IsValid() || panel.visible === false ||
			!(panel.actuallayoutwidth > 0 && panel.actuallayoutheight > 0)) return;
		const pos = panel.GetPositionWithinWindow();
		const left = (pos.x - origin.x) / sx;
		const top = (bottom - pos.y) / sy;
		if (!isFinite(left) || !isFinite(top)) return;
		return { left, top, right: left + panel.actuallayoutwidth / sx,
			bottom: top - panel.actuallayoutheight / sy };
	};
	const hud = bounds(items), inventory = bounds(slots);
	if (!hud || !inventory) return;
	const center = (hud.left + hud.right) / 2;
	const ceiling = Math.floor(context.actuallayoutheight / sy) - 8;
	if (!(inventory.left >= -1 && inventory.right < center && inventory.right > 70 &&
		inventory.top > 0 && inventory.top < ceiling / 2)) return;

	// The seasonal icons can paint outside their parent's flow. Retain
	// the tested minimum only while that artwork is actually present.
	const strip = slots.FindChild('GLInvestBars');
	const floor = 494 + (strip && strip.visible !== false && strip.actuallayoutwidth > 0 ? 90 : 0);
	let edge = Math.round(inventory.right);
	if (edge < floor) {
		for (const section of getPanelChildren(slots)) {
			if (section.visible === false) continue;
			const broker = section.FindChild('ModPurchasedPanelChristmasBroker');
			if (broker && broker.visible !== false && broker.actuallayoutheight > 0) {
				edge = floor;
				break;
			}
		}
	}

	// The outer ability panel spans 1140px. Only the inner signature row
	// marks the start of the center icons. Reserve its usual area if hidden.
	const abilities = core.FindChild('AbilitiesContainer');
	const bar = bounds(abilities && abilities.FindChild('hud_signature'));
	const limit = Math.floor(Math.min(center - 189, bar ? bar.left : center) - 8);
	if (!(limit >= 70 && isFinite(limit))) return;
	const obstacles = [];
	const reserve = panel => {
		const rect = bounds(panel);
		if (rect && rect.left < limit && rect.right > 0) obstacles.push(rect);
	};
	for (const child of getPanelChildren(lower)) {
		if (child === context || child === slots) continue;
		if (child.id === 'gold_and_ap_container' && child.FindChild('hudGoldContainer')) {
			// The transparent currency wrapper is much wider than its contents.
			reserve(child.FindChild('hudGoldContainer'));
			reserve(child.FindChild('PlayerLevelContainer'));
		} else reserve(child);
	}

	// The actual health bar and number label can cross into a raised row.
	// Ignore the much larger transparent wrappers where possible.
	const game = core.FindChild('gameplay_hud');
	const health = game && game.FindChild('health_and_abilities_container');
	const content = health && health.FindChild('HealthBarContent');
	if (content) {
		const bars = content.FindChild('hud_health_bars');
		const total = content.FindChild('HealthRegenAndTotal');
		if (bars && bars.visible !== false) reserve(bars.FindChildTraverse('health_bar') || bars);
		if (total && total.visible !== false) {
			const numbers = total.FindChildrenWithClassTraverse && total.FindChildrenWithClassTraverse('healthContainer');
			reserve((numbers && numbers[0]) || total);
		}
	}

	// Follow a newly inserted neighbor if it occupies the next tile, but
	// wrap before a distant one. Never measure Quickbuy's own contents.
	let x = edge + 10;
	let stop = limit;
	for (const rect of obstacles.sort((a, b) => a.left - b.left)) {
		if (rect.bottom >= 132 || rect.top <= 12 || rect.right + 8 <= x) continue;
		if (rect.left >= x + 78) {
			stop = Math.min(stop, Math.floor(rect.left) - 8);
			break;
		}
		x = Math.ceil(rect.right) + 10;
	}
	// The preview container starts 80px after the first tile. Its own
	// tiles are 78px apart. CSS continues to cap how many can be visible.
	if (x + 228 <= stop) return [x, 20, x + 80, 20, false];

	// Fit raised tiles beside obstructions before going over them. Check
	// the primary tile separately so previews never push it up the screen.
	obstacles.sort((a, b) => a.bottom - b.bottom);
	const fit = (preferred, start, height, maxLeft) => {
		let best, score = Infinity;
		const tryColumn = left => {
			if (left < 0 || left > maxLeft) return;
			let y = start;
			for (const rect of obstacles) {
				if (left + 78 > rect.left && left < rect.right + 8 &&
					y + height + 8 > rect.bottom && y < rect.top + 8) y = Math.ceil(rect.top) + 8;
			}
			// Prefer the inventory end over drifting across earlier slots.
			const distance = 2 * Math.abs(left - preferred) + y - start;
			if (y + height <= ceiling && distance < score) {
				best = [left, y];
				score = distance;
			}
		};
		tryColumn(preferred);
		if (score !== 0) {
			for (const rect of obstacles) {
				tryColumn(Math.floor(rect.left) - 78);
				tryColumn(Math.ceil(rect.right) + 8);
			}
		}
		return best;
	};
	if (x + 150 <= stop) {
		const beside = x + 80;
		if (obstacles.every(r => beside + 78 <= r.left || beside >= r.right + 8 ||
			r.bottom >= 244 || r.top <= 12)) return [x, 20, beside, 20, true];
	}
	let y = 20;
	if (x + 70 > stop) {
		// No tile fits beside the inventory. Dock above its trailing edge.
		const left = Math.min(edge, limit) - 70;
		const primary = fit(left, Math.ceil(inventory.top) + 10, 104, left);
		if (!primary) return;
		[x, y] = primary;
	}
	const previews = fit(x, Math.max(y + 112, Math.ceil(inventory.top) + 8), 216, limit - 70);
	if (previews) return [x, y, previews[0], previews[1], true];
};

let activePosition;
const clearQuickbuyPosition = () => {
	const last = activePosition;
	activePosition = null;
	if (!last) return;
	for (const panel of last.panels) {
		try {
			if (!panel.IsValid()) continue;
			panel.style.marginLeft = null;
			panel.style.marginBottom = null;
		} catch (error) { /* A HUD rebuild can invalidate one child at a time. */ }
	}
	try {
		if (!last.context.IsValid()) return;
		last.context.SetHasClass('EqbRowPreviews', false);
		last.context.SetHasClass('EqbStackPreviews', false);
	} catch (error) { /* The old context was destroyed. */ }
};

const updateQuickbuyPosition = context => {
	try {
		const plan = quickbuySettings.enabled && !context.BHasClass('Empty') && measureQuickbuy(context);
		if (!plan) return clearQuickbuyPosition();
		const [x, y, previewX, previewY, stack] = plan;
		const panels = ['HudMini', 'QuickbuyNextSoulsNeeded', 'QuickbuyUpcomingPreviewContainer']
			.map(id => context.FindChild(id));
		if (panels.some(p => !p || !p.IsValid() || !p.style)) return clearQuickbuyPosition();
		const last = activePosition;
		if (last) {
			const same = last.context === context && panels.every((p, i) => p === last.panels[i]);
			if (same && plan.every((v, i) => v === last.plan[i])) return;
			if (!same) clearQuickbuyPosition();
		}
		activePosition = { context, panels, plan };
		const place = (panel, left, bottom) => {
			panel.style.marginLeft = left + 'px';
			panel.style.marginBottom = bottom + 'px';
		};
		place(panels[0], x - 4, y - 20);
		place(panels[1], x, y + 76);
		place(panels[2], previewX, previewY);
		context.SetHasClass('EqbRowPreviews', !stack);
		context.SetHasClass('EqbStackPreviews', stack);
	} catch (error) {
		// Unknown geometry must not interfere with the queue or browser.
		clearQuickbuyPosition();
	}
};
