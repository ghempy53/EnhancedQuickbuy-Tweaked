"""Rebuild the one-item VPK from cad9bed with browser recovery and HUD placement."""
import argparse
import hashlib
from pathlib import Path
import struct
import sys
import textwrap

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import res  # noqa: E402
import vpk  # noqa: E402

BASE_SHA256 = "8e2e447b22269fa449acfa80b32aaceb9e0abda0a0977b13d8ad6ce7ac66a4cc"
SCRIPT = "panorama/scripts/hud_quickbuy_total_summary.vjs_c"
STYLE = "panorama/styles/eqb_quickbuy.vcss_c"


def replace_script(resource, source):
    """Version 4 stores plain JS in the final DATA block."""
    version, blocks = res.blocks(resource)
    assert version == 4 and [b["type"] for b in blocks] == ["RED2", "DATA"]
    data = blocks[-1]
    assert data["off"] + data["size"] == len(resource)
    result = bytearray(resource[:data["off"]]) + source
    struct.pack_into("<I", result, 0, len(result))
    struct.pack_into("<I", result, data["entry_pos"] + 8, len(source))
    return bytes(result)


def patch(source):
    helper = (ROOT / "src/build_browser.js").read_text(encoding="utf8")
    helper += "\n" + (ROOT / "src/quickbuy_position.js").read_text(encoding="utf8")
    insert = "\tconst scheduleNextQuickbuyUpdate = () => {"
    start = "\t\tconst quickbuyTotalCostLabel = "
    end = "\t\tupdateUpcomingPreviewSlots(queueEntries);\n\t\tscheduleNextQuickbuyUpdate();"
    assert source.count(insert) == source.count(start) == source.count(end) == 1
    # Schedule before reading volatile queue rows. A destroyed child must
    # not prevent the next refresh after the browser closes.
    source = source.replace(insert, textwrap.indent(helper, "\t") + "\n" + insert)
    source = source.replace(end, (
        "\t\tupdateUpcomingPreviewSlots(queueEntries);\n"
        "\t\tupdateQuickbuyPosition(contextPanel);"
    ))
    before_queue = (
        "\t\tif (contextPanel.IsValid && !contextPanel.IsValid()) return;\n"
        "\t\tscheduleNextQuickbuyUpdate();\n"
        "\t\tupdateBrowserHud(contextPanel);\n\n"
    )
    return source.replace(start, before_queue + start)


def build(base):
    if hashlib.sha256(base).hexdigest() != BASE_SHA256:
        raise ValueError("expected the original one-item pak07_dir.vpk from cad9bed")
    files, info = vpk.parse(base)
    assert vpk.write(files, info["order"]) == base
    resource = files[SCRIPT]
    source = res.script_text(resource)
    assert replace_script(resource, source) == resource
    updated = patch(source.decode("utf8")).encode("utf8")
    files[SCRIPT] = replace_script(resource, updated)

    resource = files[STYLE]
    css = res.css_text(resource)
    assert res.rebuild_css(resource, css) == resource
    shop = b"/* Fit the two-card summary beside the 4:3 shop"
    assert css.count(shop) == 1
    layout = (ROOT / "src/quickbuy_layout.css").read_bytes()
    css = css.replace(shop, layout + b"\n" + shop)
    files[STYLE] = res.rebuild_css(resource, css)

    result = vpk.write(files, info["order"])
    checked, _ = vpk.parse(result)
    assert checked == files and res.script_text(checked[SCRIPT]) == updated
    assert res.css_text(checked[STYLE]) == css
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path, help="unmodified cad9bed one-item VPK")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = build(args.base.read_bytes())
    dest = ROOT / "pak07_dir.vpk"
    if args.check:
        if output != dest.read_bytes():
            sys.exit("DIFF pak07_dir.vpk")
    else:
        dest.write_bytes(output)
    print(f"{'OK' if args.check else 'wrote'} {dest.name}  {len(output)} bytes  sha256={hashlib.sha256(output).hexdigest()}")
