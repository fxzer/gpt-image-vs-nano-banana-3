#!/usr/bin/env python3
"""Generate ultra-minimal side-by-side comparison images: top model labels + 2 raw images only."""

import argparse
import glob
import json
import os
from PIL import Image, ImageDraw, ImageFont


def load_font(size: int) -> ImageFont.FreeTypeFont:
    candidates = [
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/System/Library/Fonts/SFNS.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def build_minimal_compare(
    left_path: str,
    right_path: str,
    output_path: str,
    left_label: str = "ChatGPT (GPT Image 2.6)",
    right_label: str = "Gemini (Nano Banana 3)",
):
    img_l = Image.open(left_path).convert("RGB")
    img_r = Image.open(right_path).convert("RGB")

    lw, lh = img_l.size
    rw, rh = img_r.size

    canvas_w = 2048
    pad = 24
    gap = 24
    slot_w = (canvas_w - pad * 2 - gap) // 2

    disp_lh = int(round(lh * (slot_w / lw)))
    disp_rh = int(round(rh * (slot_w / rw)))
    slot_h = max(disp_lh, disp_rh)

    resized_l = img_l.resize((slot_w, disp_lh), Image.Resampling.LANCZOS)
    resized_r = img_r.resize((slot_w, disp_rh), Image.Resampling.LANCZOS)

    label_bar_h = 56
    canvas_h = pad + label_bar_h + slot_h + pad

    # X Articles safety guardrail: ensure H / W <= 1.05 so X never crops top/bottom (> 1.10)
    min_safe_w = int(round(canvas_h / 1.05))
    final_w = max(canvas_w, min_safe_w)
    x_offset = (final_w - canvas_w) // 2

    canvas = Image.new("RGB", (final_w, canvas_h), (255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    font = load_font(32)

    for x0, label in [(x_offset + pad, left_label), (x_offset + pad + slot_w + gap, right_label)]:
        bbox = draw.textbbox((0, 0), label, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = x0 + (slot_w - tw) // 2
        ty = pad + (label_bar_h - 12 - th) // 2 - bbox[1]
        draw.text((tx, ty), label, font=font, fill=(24, 24, 27))

    img_y = pad + label_bar_h
    lx = x_offset + pad
    ly = img_y + (slot_h - disp_lh) // 2
    rx = x_offset + pad + slot_w + gap
    ry = img_y + (slot_h - disp_rh) // 2
    canvas.paste(resized_l, (lx, ly))
    canvas.paste(resized_r, (rx, ry))
    draw.rectangle((lx, ly, lx + slot_w - 1, ly + disp_lh - 1), outline=(226, 232, 240), width=1)
    draw.rectangle((rx, ry, rx + slot_w - 1, ry + disp_rh - 1), outline=(226, 232, 240), width=1)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    ext = os.path.splitext(output_path)[1].lower()
    if ext in (".jpg", ".jpeg"):
        canvas.save(output_path, quality=94, optimize=True)
    else:
        canvas.save(output_path, optimize=True)
    print(f"SAVED: {output_path} ({canvas.width}x{canvas.height})")
    return (lw, lh), (rw, rh)


def find_raw_image(raw_dir: str, prefix: str):
    for ext in ("png", "jpg", "jpeg", "webp"):
        p = os.path.join(raw_dir, f"{prefix}.{ext}")
        if os.path.exists(p) and os.path.getsize(p) > 10240:
            return p
    matches = sorted(glob.glob(os.path.join(raw_dir, f"{prefix}.*")))
    return matches[0] if matches else None


def run_batch(
    base_dir: str,
    force: bool = False,
    left_dir: str = None,
    right_dir: str = None,
    compare_dir: str = None,
    right_results_file: str = None,
    summary_file: str = None,
    left_label: str = "ChatGPT (GPT Image 2.6)",
    right_label: str = "Gemini (Nano Banana 3)",
):
    prompts_path = os.path.join(base_dir, "sources", "prompts.json")
    gpt_results_path = os.path.join(base_dir, "sources", "results.json")
    right_results_path = right_results_file or gpt_results_path
    l_dir = left_dir or os.path.join(base_dir, "assets", "raw")
    r_dir = right_dir or os.path.join(base_dir, "assets", "raw")
    c_dir = compare_dir or os.path.join(base_dir, "assets", "compare")
    summary_path = summary_file or os.path.join(base_dir, "sources", "metrics_summary.md")

    with open(prompts_path, "r", encoding="utf-8") as f:
        prompts = json.load(f)
    gpt_results = {}
    if os.path.exists(gpt_results_path):
        with open(gpt_results_path, "r", encoding="utf-8") as f:
            gpt_results = json.load(f)
    right_results = gpt_results
    if right_results_path != gpt_results_path and os.path.exists(right_results_path):
        with open(right_results_path, "r", encoding="utf-8") as f:
            right_results = json.load(f)

    rows = []
    built = 0
    skipped = 0

    for item in prompts:
        cid = item["id"]
        slug = item["slug"]
        left = find_raw_image(l_dir, f"{cid}_{slug}_gpt")
        right = find_raw_image(r_dir, f"{cid}_{slug}_nb3")
        out = os.path.join(c_dir, f"{cid}_{slug}_compare.jpg")

        gpt_meta = gpt_results.get(cid, {}).get("gpt", {})
        if right_results_path != gpt_results_path:
            gem_meta = right_results.get(cid, {})
        else:
            gem_meta = right_results.get(cid, {}).get("gemini", {})

        lsize = "-"
        rsize = "-"
        if left:
            with Image.open(left) as im:
                lsize = f"{im.width}×{im.height}"
        if right:
            with Image.open(right) as im:
                rsize = f"{im.width}×{im.height}"

        if left and right:
            if force or not os.path.exists(out):
                build_minimal_compare(left, right, out, left_label=left_label, right_label=right_label)
                built += 1
            else:
                skipped += 1

        gpt_t = f"{gpt_meta.get('durationSec', '-')}s" if gpt_meta.get("durationSec") else "-"
        gem_t = f"{gem_meta.get('durationSec', '-')}s" if gem_meta.get("durationSec") else "-"
        gpt_st = gpt_meta.get("status", "ready" if left else "pending")
        gem_st = gem_meta.get("status", "ready" if right else "pending")

        rows.append(
            f"| {cid} | {item['title']} | {gpt_st} ({lsize}, {gpt_t}) | {gem_st} ({rsize}, {gem_t}) | {'✅' if os.path.exists(out) else '⏳'} |"
        )

    md = [
        "# 测试进度与客观指标汇总",
        "",
        f"| # | 题目 | {left_label} | {right_label} | 对比图 |",
        "| :---: | :--- | :--- | :--- | :---: |",
        *rows,
        "",
        f"- 本次新生成对比图: {built} 张，跳过已有: {skipped} 张",
    ]
    with open(summary_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md) + "\n")
    print(f"BATCH DONE: built={built}, skipped={skipped}, summary={summary_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", action="store_true", help="Batch generate all ready pairs")
    parser.add_argument("--base-dir", default=".")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--left-dir")
    parser.add_argument("--right-dir")
    parser.add_argument("--compare-dir")
    parser.add_argument("--right-results")
    parser.add_argument("--summary-file")
    parser.add_argument("--left")
    parser.add_argument("--right")
    parser.add_argument("--out")
    parser.add_argument("--left-label", default="ChatGPT (GPT Image 2.6)")
    parser.add_argument("--right-label", default="Gemini (Nano Banana 3)")
    args = parser.parse_args()

    if args.batch:
        run_batch(
            args.base_dir,
            force=args.force,
            left_dir=args.left_dir,
            right_dir=args.right_dir,
            compare_dir=args.compare_dir,
            right_results_file=args.right_results,
            summary_file=args.summary_file,
            left_label=args.left_label,
            right_label=args.right_label,
        )
    else:
        if not (args.left and args.right and args.out):
            parser.error("Non-batch mode requires --left, --right, and --out")
        build_minimal_compare(
            left_path=args.left,
            right_path=args.right,
            output_path=args.out,
            left_label=args.left_label,
            right_label=args.right_label,
        )
