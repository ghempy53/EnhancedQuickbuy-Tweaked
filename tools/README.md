# Build and verification tools

These scripts rebuild and check the HUD-count variants. They are not part of any VPK. They need Python 3 and Node.js, and use only standard libraries.

Run them from the repository root.

## Rebuild or verify the 1-item VPK

Start with the previously tested 1-item package from this repository. The command below needs that commit in your local Git history.

```bash
base=$(mktemp)
git show cad9bed62dea6399e6a0a7b3d19aa89e87cc1601:pak07_dir.vpk > "$base"
python3 -I tools/build_compat.py "$base" --check
```

The builder verifies the input SHA-256 and inserts [browser recovery](../src/build_browser.js) and [automatic positioning](../src/quickbuy_position.js) into the existing refresh. Scheduling stays ahead of queue reads. Placement runs after pricing and preview updates. The [private stylesheet](../src/quickbuy_layout.css) contains preview flow rules and the fixed fallback. The builder verifies the script, CSS and archive integrity. Omit `--check` to write the root VPK, then rebuild both variants.

## Rebuild or verify the 2- and 3-item VPKs

```bash
python3 -I tools/build_variants.py --check
```

`--check` rebuilds both variants from the 1-item `pak07_dir.vpk` and confirms they match the committed files byte-for-byte. Without `--check`, it writes `variants/2-items/pak07_dir.vpk` and `variants/3-items/pak07_dir.vpk`.

The build replaces one appended rule in `panorama/styles/eqb_quickbuy.vcss_c`. It fails unless:

- the VPK writer reproduces the base archive exactly
- the stylesheet rebuilder reproduces the unchanged resource exactly
- each output passes CRC32 and MD5 validation when re-read.

## Run the HUD tests

```bash
python3 -I tools/extract_test_inputs.py /tmp/eqb-test
```

```bash
node tools/hud_test.js /tmp/eqb-test
```

The test runs the packaged script against a mocked Panorama panel tree. It resolves visibility, spacing, dimensions and flow by selector matching, specificity and source order. The suite covers the following cases.

- gameplay bounds and shop alignment at 16:9, 21:9, 16:10 and 4:3 with and without the Settings Plus investment bars
- queue sizes 0–6
- the Items shown setting, unset or 1–5
- gameplay, shop open, dead, and HUD-items-off states
- the documented price examples, with and without a queued sale
- a simulated Better Builds popup closing, hiding, reopening and losing panels during refresh
- recovery from injected stale item HUD classes, with controls for a native browser, normal close, actual editing, conflicting state, missing panels and a disabled mod.

The 24 fixed-layout cases use the reported frame and client 6965 styles to estimate occupied regions in 1080-high HUD units. Another 42 cases supply mock panel measurements. They cover all three variants, shifted origins, different scales, seasonal removal, wider inventories, a changing ability boundary, nearby obstacles, panel replacement and cleanup after measurement failures. They cannot verify live scaling, animation, clipping or other HUD transforms.

The browser tests use the shared script once, with the 1-item CSS and two native visibility rules. They simulate the observed panel structure and inject the stale state. They cannot establish that the live client enters that state.

To include the original mod as a reference run, pass its VPK to the extract step with `--original <path>`. It is not included in this repository. The script checks it against the SHA-256 recorded in `REVIEW.txt`.

## Inspect a VPK

```bash
python3 -I tools/vpk.py variants/3-items/pak07_dir.vpk
```

This lists entries and validates CRC32 and MD5 values. Add a directory argument to extract them.
