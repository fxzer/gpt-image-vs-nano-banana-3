// aistudio_runner.js - Google AI Studio (gemini-nano-banana-3) 严格比例批量生图调度器
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { verifyImageBuffer } from "./chatgpt_dom_actions.js";

const BASE_DIR = ".";
const PROMPTS_PATH = path.join(BASE_DIR, "sources", "prompts.json");
const RESULTS_PATH = path.join(BASE_DIR, "sources", "aistudio_results.json");
const RAW_DIR = path.join(BASE_DIR, "assets", "aistudio_raw");
const AISTUDIO_URL = "https://aistudio.google.com/prompts/new_chat";

// 严格对齐 ChatGPT 实测输出比例的 24 组 Aspect Ratio 映射
export const RATIO_MAP = {
  "01": "9:16",
  "02": "1:1",
  "03": "4:5",
  "04": "3:2",
  "05": "16:9",
  "06": "3:2",
  "07": "16:9",
  "08": "16:9",
  "09": "16:9",
  "10": "3:2",
  "11": "21:9",
  "12": "3:4",
  "13": "3:4",
  "14": "1:1",
  "15": "16:9",
  "16": "3:2",
  "17": "4:3",
  "18": "3:4",
  "19": "16:9",
  "20": "1:1",
  "21": "1:1",
  "22": "1:1",
  "23": "1:1",
  "24": "3:2",
  "25": "1:1",
  "26": "16:9",
  "27": "16:9",
  "28": "16:9",
  "29": "1:1",
  "30": "3:2"
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

async function fileExistsValid(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.size > 40 * 1024;
  } catch {
    return false;
  }
}

async function loadResults() {
  try {
    return JSON.parse(await fs.readFile(RESULTS_PATH, "utf-8"));
  } catch {
    return {};
  }
}

async function saveResults(results) {
  await fs.writeFile(RESULTS_PATH, JSON.stringify(results, null, 2), "utf-8");
}

export async function openCleanAiStudioChat(page) {
  const isClean = async () => {
    return await page.evaluate(() => {
      const turns = document.querySelectorAll("ms-chat-turn").length;
      const hasInput = !!document.querySelector('textarea[aria-label="Enter a prompt"]');
      const modelTxt = document.querySelector(".model-selector-card")?.innerText || "";
      return turns === 0 && hasInput && modelTxt.includes("Nano Banana 3");
    }).catch(() => false);
  };

  if (await isClean()) return true;

  const clickedNew = await page.evaluate(() => {
    const btn = document.querySelector('button[aria-label="New chat"]');
    if (btn) { btn.click(); return true; }
    return false;
  }).catch(() => false);

  if (clickedNew) {
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      if (await isClean()) return true;
    }
  }

  await page.goto(AISTUDIO_URL, { timeout: 30000, waitUntil: "domcontentloaded" });
  const start = Date.now();
  while (Date.now() - start < 25000) {
    await sleep(800);
    if (await isClean()) return true;
    // 若模型掉成别的，尝试检查是否需要用户选回
    const modelTxt = await page.evaluate(() => document.querySelector(".model-selector-card")?.innerText || "").catch(() => "");
    if (modelTxt && !modelTxt.includes("Nano Banana 3")) {
      console.log("WARN: Model changed to:", modelTxt.slice(0, 80));
    }
  }
  throw new Error("AI Studio 新对话未就绪或模型非 Nano Banana 3");
}

export async function setAspectRatio(page, ratio) {
  const cur = await page.evaluate(() => document.querySelector('mat-select[aria-label="Aspect ratio"]')?.innerText?.trim()).catch(() => "");
  if (cur === ratio) return true;

  await page.click('mat-select[aria-label="Aspect ratio"]', { label: `open Aspect ratio (${ratio})` });
  await sleep(400);
  await page.click(`mat-option:text-is("${ratio}")`, { label: `select ratio ${ratio}` }).catch(async () => {
    await page.click(`mat-option:has-text("${ratio}")`, { label: `select ratio fallback ${ratio}` });
  });
  await sleep(400);
  const after = await page.evaluate(() => document.querySelector('mat-select[aria-label="Aspect ratio"]')?.innerText?.trim()).catch(() => "");
  return after === ratio;
}

export async function setBackgroundMode(page, mode = "Auto") {
  await page.evaluate((targetMode) => {
    const btns = Array.from(document.querySelectorAll("button.toggle-button"));
    const target = btns.find((b) => {
      const t = (b.innerText || "").trim();
      return t.endsWith(targetMode) && (t.includes("Auto") || t.includes("Opaque") || t.includes("Transparent"));
    });
    if (target) target.click();
  }, mode);
  await sleep(300);
}

export async function runPromptAndExtract(page, promptText, prevHash = "", maxWaitSec = 180) {
  const prevTurnCount = await page.evaluate(() => document.querySelectorAll("ms-chat-turn").length).catch(() => 0);

  await page.click('textarea[aria-label="Enter a prompt"]', { label: "focus AI Studio prompt box" });
  await sleep(200);
  await page.keyboard.press("Meta+a").catch(() => {});
  await page.keyboard.press("Backspace").catch(() => {});
  await sleep(150);
  await page.keyboard.insertText(promptText);
  await sleep(400);

  const t0 = Date.now();
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const runBtn = btns.find((b) => (b.innerText || "").includes("Run") && !b.disabled);
    if (runBtn) runBtn.click();
  });

  let diag = { imgCount: 0, error: "" };
  while ((Date.now() - t0) / 1000 < maxWaitSec) {
    await sleep(2500);
    diag = await page.evaluate((prevC) => {
      const isVis = (el) => !!el && (el.offsetParent !== null || el.getClientRects().length > 0);
      const btns = Array.from(document.querySelectorAll("button"));
      const stopBtn = btns.find((b) => {
        if (!isVis(b)) return false;
        const t = (b.innerText || "").trim();
        return t === "Stop" || t.endsWith(" Stop") || t.includes("progress_activity") ||
          (b.classList.contains("ctrl-enter-submits") && t.includes("Stop"));
      });
      const turns = Array.from(document.querySelectorAll("ms-chat-turn")).slice(prevC);
      const modelTurns = turns.filter((turn) =>
        turn.classList.contains("agent-turn") || !!turn.querySelector('[data-turn-role="Model"]')
      );
      const imgs = [];
      let textContent = "";
      let errText = "";
      for (const turn of modelTurns) {
        if (!turn.classList.contains("thought-activity-host")) {
          textContent += " " + (turn.innerText || "");
        }
        const errEl = turn.querySelector(".error-message, .error, [class*='error']");
        if (errEl) errText += " " + (errEl.innerText || "");
        for (const img of turn.querySelectorAll("img")) {
          if (img.complete && img.naturalWidth > 300 && !img.src.includes("avatar")) {
            imgs.push(img);
          }
        }
      }
      return {
        isRunning: !!stopBtn,
        imgCount: imgs.length,
        errText: errText.trim(),
        textTail: textContent.trim().slice(0, 400)
      };
    }, prevTurnCount);

    const hasImageToolbar = diag.textTail.includes("Upscale") || diag.textTail.includes("download");
    if (!diag.isRunning && (diag.imgCount > 0 || diag.errText || (!hasImageToolbar && (Date.now() - t0) > 25000 && diag.textTail.length > 100))) {
      break;
    }
  }

  const dur = Number(((Date.now() - t0) / 1000).toFixed(1));
  if (diag.imgCount === 0) {
    return { status: diag.errText ? "error" : "no_image", error: diag.errText || diag.textTail || "timeout", durationSec: dur };
  }

  const extRes = await page.evaluate((prevC) => {
    const turns = Array.from(document.querySelectorAll("ms-chat-turn")).slice(prevC);
    const imgs = [];
    for (const turn of turns) {
      for (const img of turn.querySelectorAll("img")) {
        if (img.complete && img.naturalWidth > 300 && !img.src.includes("avatar")) imgs.push(img);
      }
    }
    const img = imgs[imgs.length - 1];
    if (!img) return { error: "no img element" };
    if (img.src.startsWith("data:image")) {
      return { dataUrl: img.src, w: img.naturalWidth, h: img.naturalHeight };
    }
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      return { dataUrl: c.toDataURL("image/png"), w: c.width, h: c.height };
    } catch (e) {
      return { error: e.message };
    }
  }, prevTurnCount);

  if (!extRes?.dataUrl) {
    return { status: "extract_failed", error: extRes?.error || "canvas failed", durationSec: dur };
  }

  const raw = extRes.dataUrl.replace(/^data:image\/[^;]+;base64,/, "");
  const buf = Buffer.from(raw, "base64");
  const chk = verifyImageBuffer(buf, 40 * 1024);
  const h = sha256(buf);
  if (!chk.valid) {
    return { status: "invalid_image", error: chk.error, durationSec: dur };
  }
  if (prevHash && h === prevHash) {
    return { status: "duplicate_image", error: "matched previous hash", durationSec: dur };
  }

  return { status: "done", buffer: buf, hash: h, width: extRes.w, height: extRes.h, bytes: chk.size, durationSec: dur };
}

export async function runAiStudioBatch({ fromId = 1, toId = 12, spaceId = 26, maxWaitSec = 180 } = {}) {
  await fs.mkdir(RAW_DIR, { recursive: true });
  const prompts = JSON.parse(await fs.readFile(PROMPTS_PATH, "utf-8"));
  const results = await loadResults();

  const targets = prompts.filter((p) => Number(p.id) >= fromId && Number(p.id) <= toId);

  const list = await profiles();
  const fxzer = list.find((p) => p.name === "fxzer");
  const allSpaces = await listTaskSpaces();
  const existing = spaceId ? allSpaces.find((s) => s.id === spaceId) : allSpaces.find((s) => s.name === "aistudio-nb3-benchmark");
  const task = !existing
    ? await taskSpace("aistudio-nb3-benchmark", fxzer ? { profileId: fxzer.id } : {})
    : existing.ownership === "agentDelegatedToUser"
      ? await takeOverTaskSpace(existing.id)
      : existing.ownership === "user"
        ? await claimTaskSpace(existing.id)
        : await taskSpace(existing.id);

  console.log("AI STUDIO SPACE_ID:", task.spaceId);
  const tabs = await task.tabs();
  const aiTab = tabs.find((t) => t.url.includes("aistudio.google.com"));
  const page = aiTab
    ? (aiTab.label ? task.page(aiTab.label) : await task.adopt(aiTab.page))
    : task.page("p1");
  if (!aiTab) {
    await page.goto(AISTUDIO_URL, { timeout: 30000, waitUntil: "domcontentloaded" });
    await sleep(3000);
  }

  let prevHash = "";

  for (const item of targets) {
    const { id, slug, title, mode, prompt, followups } = item;
    const outPath = path.join(RAW_DIR, `${id}_${slug}_nb3.png`);

    if (await fileExistsValid(outPath)) {
      console.log(`[${id}] 已存在有效文件，跳过 -> ${outPath}`);
      if (!results[id]) {
        results[id] = { id, slug, title, ratio: RATIO_MAP[id], status: "done", path: outPath };
        await saveResults(results);
      }
      continue;
    }

    const ratio = RATIO_MAP[id] || "1:1";
    console.log(`\n========== AI STUDIO [${id}] ${title} (Ratio: ${ratio}) ==========`);

    await openCleanAiStudioChat(page);
    await setAspectRatio(page, ratio);
    await setBackgroundMode(page, id === "22" ? "Transparent" : "Auto");

    if (mode === "multi_turn" && Array.isArray(followups)) {
      // Case 24: 3 轮同对话连续局部修改
      const allPrompts = [prompt, ...followups];
      const turnsLog = [];
      let finalRes = null;

      for (let t = 0; t < allPrompts.length; t++) {
        console.log(`[${id}] Turn ${t}...`);
        const res = await runPromptAndExtract(page, allPrompts[t], prevHash, maxWaitSec);
        if (res.status === "done") {
          prevHash = res.hash;
          const tPath = t < allPrompts.length - 1
            ? path.join(RAW_DIR, `${id}_turn${t}_nb3.png`)
            : outPath;
          await fs.writeFile(tPath, res.buffer);
          console.log(`[${id}] Turn ${t} DONE (${res.durationSec}s, ${res.width}x${res.height}) -> ${tPath}`);
          turnsLog.push({ turn: t, status: "done", durationSec: res.durationSec, width: res.width, height: res.height, bytes: res.bytes, path: tPath });
          finalRes = turnsLog[turnsLog.length - 1];
        } else {
          console.log(`[${id}] Turn ${t} FAILED:`, res);
          turnsLog.push({ turn: t, ...res });
          finalRes = res;
          break;
        }
        await sleep(3000);
      }

      results[id] = { id, slug, title, ratio, ...finalRes, url: await page.url(), turns: turnsLog };
      await saveResults(results);
    } else {
      // 单轮新会话，提示词末尾加严格比例要求确保构图匹配
      const alignedPrompt = `${prompt}\n\nTarget aspect ratio: ${ratio}.`;
      const res = await runPromptAndExtract(page, alignedPrompt, prevHash, maxWaitSec);
      if (res.status === "done") {
        prevHash = res.hash;
        await fs.writeFile(outPath, res.buffer);
        console.log(`[${id}] DONE (${res.durationSec}s, ${res.width}x${res.height}, ${res.bytes} bytes) -> ${outPath}`);
        results[id] = {
          id, slug, title, ratio,
          status: "done",
          durationSec: res.durationSec,
          width: res.width,
          height: res.height,
          bytes: res.bytes,
          path: outPath,
          url: await page.url()
        };
      } else {
        console.log(`[${id}] FAILED:`, res);
        results[id] = { id, slug, title, ratio, ...res, url: await page.url() };
      }
      await saveResults(results);
    }

    if (item !== targets[targets.length - 1]) {
      await sleep(5000 + Math.floor(Math.random() * 3000));
    }
  }

  console.log("\n=== AI STUDIO BATCH COMPLETE ===", { fromId, toId, spaceId: task.spaceId });
  return { spaceId: task.spaceId };
}
