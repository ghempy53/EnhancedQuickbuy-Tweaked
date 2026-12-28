# EnhancedQuickbuy-Tweaked

A personal customization of the [**Enhanced QuickBuy**](https://gamebanana.com/mods/664041) mod for Deadlock by Aminsx, packaged as a single VPK in 1-, 2-, and 3-item HUD versions.

Quickbuy follows the end of the inventory as it grows or shrinks. Extra items stack when the row would reach the center abilities. See [compatibility with other mods](#compatibility-with-other-mods) before combining HUD packs.

## Downloads: choose how many HUD items to show

| Queued items beside the item slots | File |
| --- | --- |
| 1 (next item only) | [pak07_dir.vpk](pak07_dir.vpk) |
| 2 (next item + 1 preview) | [variants/2-items/pak07_dir.vpk](variants/2-items/pak07_dir.vpk) |
| 3 (next item + 2 previews, like the original mod's default) | [variants/3-items/pak07_dir.vpk](variants/3-items/pak07_dir.vpk) |

All three have the same filename. Install exactly one. Each version is identical except for how many items appear on the gameplay HUD.

Use the filename `pak07_dir.vpk`. Remove any browser-added suffix such as ` (1)`. Back up your previous Quickbuy outside the loaded folders with Deadlock closed. If another mod already occupies that filename, leave it in place. Compare file sizes to identify your download.

| Version | Size in bytes |
| --- | --- |
| 1 item | 115611 |
| 2 items | 115643 |
| 3 items | 115627 |

[REVIEW.txt](REVIEW.txt) lists the SHA-256 of each.

## What changed

- **Automatic placement.** The icon and price sit just past the last slot. When the inventory contracts, Quickbuy moves back with it. If a full-size item cannot fit before the abilities, the queue moves above the end of the inventory. No settings or extra mods are required.
- **Simpler queue prices.** Item rows show their normal soul icon and price, without the added slash and cumulative amount.
- **Total Cost at the top of the shop queue.** The original top box shows the full-queue total and remains visible at `0` when the queue is empty. There is no footer cost box or duplicate next-item amount in the shop.
- **Aligned shop queue.** The two summary cards stay aligned with the list at 4:3 and with HUDs that report the shop state twice.

## How pricing works

```text
Gameplay HUD amount = max(0, next purchase price − current souls − estimated queued-sale proceeds)
```

The purchase price comes from the game's displayed queue price, so owned-component discounts depend on that native value. The mod does not apply a second inventory discount.

In the 2- and 3-item versions, each extra preview shows the original mod's cumulative amount. This is the souls still needed to buy everything up to and including that item:

```text
Preview amount = max(0, sum of queued prices through that item − current souls − estimated queued-sale proceeds)
```

An upgrade queued after one of its components is counted at the reduced price, as in the Total Cost box. This only applies to upgrades in the mod's built-in recipe table, which matches English item names and can fall behind game updates.

For example, suppose you hold 300 souls and queue three different 800-soul items, none of which upgrades another, with no queued sales. In queue order the HUD shows the following amounts.

- **1-item version:** 500
- **2-item version:** 500 and 1300
- **3-item version:** 500, 1300, and 2100

Queuing an 800-soul item for sale adds an estimated 400 souls, which lowers every amount by 400: 100, 900, and 1700.

Queued-sale proceeds use the original mod's estimate: half of each queued sale item's displayed price, rounded down and counted once. This is an estimate, not a prediction of full-refund windows.

The top **Total Cost** box retains the original queue-total calculation, including upgrade handling and sale credits. Current held souls do not reduce that total.

## Optional Universal Mod Manager settings

- **Total queue cost in shop** controls the top Total Cost box and defaults to enabled. Its saved toggle value is retained.
- The obsolete **Souls needed in shop** option is removed. Its legacy saved value cannot hide the Total Cost box or change the gameplay HUD amount.
- **Items shown** remains in the settings. The file you choose sets the maximum number of HUD items. In the 2- and 3-item versions, the slider can lower that number but cannot raise it. The default of 3 shows the full count for either version. The 1-item version ignores the slider.

## Compatibility with other mods

The layout reads the inventory, nearby HUD panels and the center ability bar. If it cannot measure the inventory, it uses the previous fixed layout. A redesigned HUD, artwork drawn outside a panel or a separate overlay can still need a compatibility update.

Each row compares one companion with all three Quickbuy files. These are package and UI checks.

| Companion reviewed | What to expect |
| --- | --- |
| [Better Builds 1.0.0](https://gamebanana.com/mods/725437) | No shared files. Keeps the fix for a stuck item HUD after closing the build browser. |
| [4x3 Fixes by bytenode 1.0.6H1](https://gamebanana.com/mods/693388) | Separate Quickbuy styles. Keep the companion installed separately. See the [4:3 checklist](4x3-test-instructions.txt). |
| [Settings Plus 5.9](https://gamebanana.com/mods/744116) | The optional old investment bars get extra space. Other HUD rearrangements, including moving the minimap left, are unverified. |
| [Universal Mod Manager](https://gamebanana.com/mods/693642) and [Colorful Upgrades 1.3](https://gamebanana.com/mods/722892) | Neither replaces Quickbuy files. Check for filename collisions before installing. |
| [Clear UI 1.3.4](https://gamebanana.com/mods/744512) and [Deadlock Utils 3.2.0 standalone](https://gamebanana.com/mods/732495) | Both replace the parent HUD and omit the Broker panel. Clear UI can also hide Quickbuy. |
| [QOL Lock 4.1.1](https://gamebanana.com/mods/650634) and [CompLock Addons 2.9.0](https://gamebanana.com/mods/758152) | **Choose one Quickbuy implementation.** Both ship a competing Quickbuy layout. Changing load order can suppress features. |

Companions can conflict with each other. For example, Settings Plus and bytenode replace some of the same HUD styles. The [review notes](REVIEW.txt) identify the exact downloads and overlapping resources.

## Verification status

The previous [Broker fix](https://github.com/ghempy53/EnhancedQuickbuy-Tweaked/pull/4) cleared the Broker in a 2560×1440 Windows playtest. The adaptive version passed package checks and 597 simulated checks using the client **6965** HUD structure. Live repositioning still needs Windows confirmation. See [build and test commands](tools/README.md).

## Credits

[Enhanced QuickBuy](https://gamebanana.com/mods/664041) was created by **Aminsx**. This repository modifies that mod. The unmodified original is not included here; download it from its GameBanana page, which lists its license as [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).

The 4:3 compatibility work targets [4x3 Fixes by bytenode](https://gamebanana.com/mods/693388). None of its files are included here.
