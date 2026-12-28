// Track Better Builds in the existing Quickbuy refresh. The popup can fade
// out while its replacement is already open under the same PopupManager.
let browserVisit = null;

const updateBrowserHud = context => {
	// Discard the previous observation before looking up any panels. The
	// popup may disappear during a lookup, even while Quickbuy stays live.
	const visit = browserVisit;
	browserVisit = null;
	if (!quickbuySettings.enabled) return;
	try {
		browserVisit = observeBrowser(context, visit);
	} catch (error) {
		// Missing UI must leave both native visibility and pricing alone.
	}
};

const observeBrowser = (context, visit) => {
	if (context.id !== 'CitadelHudQuickbuy') return;
	const lower = context.GetParent();
	if (!lower || lower.id !== 'LowerLeft') return;
	const items = lower.GetParent();
	if (!items || items.id !== 'StatsAndModsContainer') return;
	const core = items.GetParent();
	if (!core || !core.BHasClass('HudCore')) return;
	const hud = core.GetParent();
	const manager = hud && hud.FindChild('PopupManager');
	if (!manager || !manager.IsValid()) return;

	for (const popup of getPanelChildren(manager)) {
		if (!popup || !popup.IsValid() || popup.paneltype !== 'PopupBuildBrowser' ||
			popup.BHasClass('Hidden') || popup.visible === false) continue;
		if (visit && visit.popup === popup && visit.ticks === 0) return visit;
		const selector = popup.FindChildTraverse('HeroBuildSelector');
		if (selector && selector.FindChildTraverse('GemList')) {
			return { manager, items, popup, ticks: 0, stable: 0 };
		}
		return;
	}
	if (!visit || visit.manager !== manager || visit.items !== items) return;

	// Wait out the 0.2s popup fade. Never follow a detached Quickbuy branch
	// or override the editor. The shop and active stats listen independently
	// to the same global classes as the item panel.
	if (core.FindChild('StatsAndModsContainer') !== items ||
		items.FindChild('LowerLeft') !== lower || lower.FindChild('CitadelHudQuickbuy') !== context) return;
	const shop = core.FindChild('CitadelHudHeroShop');
	const stats = core.FindChild('hudActivePlayerStats');
	const editor = core.FindChild('CitadelHudHeroBuilds');
	if ([shop, stats, editor].some(p => !p || !p.IsValid()) || editor.BHasClass('gEditingBuilds')) return;

	const open = shop.BHasClass('gShopOpen');
	const editing = items.BHasClass('gEditingBuilds');
	const itemShop = items.BHasClass('gShopOpen');
	const settled = !shop.BHasClass('gEditingBuilds') && !stats.BHasClass('gEditingBuilds') &&
		stats.BHasClass('gShopOpen') === open;
	if (!settled || (!editing && itemShop === open)) {
		visit.stable = 0;
	} else {
		if (visit.open !== open || visit.editing !== editing || visit.itemShop !== itemShop) {
			visit.stable = 0;
		}
		visit.open = open;
		visit.editing = editing;
		visit.itemShop = itemShop;
		if (++visit.stable >= 4) {
			// Correct only stale local classes. Native rules still decide what
			// to show during death, spectating, hideout and other HUD states.
			if (editing) items.SetHasClass('gEditingBuilds', false);
			if (itemShop !== open) items.SetHasClass('gShopOpen', open);
			return;
		}
	}
	if (++visit.ticks < 10) return visit;
};
