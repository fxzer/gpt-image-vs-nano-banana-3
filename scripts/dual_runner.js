// dual_runner.js - ChatGPT + Gemini 双端并发生图对比调度器
import fs from "node:fs/promises";
import path from "node:path";
import {
  focusAndInputPrompt,
  clickSendButton,
  checkGenerationState,
  extractLastAssistantImageBuffer,
  verifyImageBuffer,
  nudgeModelToDraw
} from "./chatgpt_dom_actions.js";
import { ensureFxzerAccount } from "./account_manager.js";
import {
  openNewGeminiSession,
  enableGeminiImageTool,
  inputAndSendGeminiPrompt,
  checkGeminiState,
  extractGeminiImageBuffer,
  sleep
} from "./gemini_dom_actions.js";

const BASE_DIR = ".";
const PROMPTS_PATH = path.join(BASE_DIR, "sources", "prompts.json");
const RESULTS_PATH = path.join(BASE_DIR, "sources", "results.json");
const RAW_DIR = path.join(BASE_DIR, "assets", "raw");

async function fileExistsValid(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.size > 50 * 1024;
  } catch {
    return false;
  }
}

async function loadResults() {
  try {
    const txt = await fs.readFile(RESULTS_PATH, "utf-8");
    return JSON.parse(txt);
  } catch {
    return {};
  }
}

async function saveResults(results) {
  await fs.writeFile(RESULTS_PATH, JSON.stringify(results, null, 2), "utf-8");
}

/**
 * 快速开启全新 ChatGPT 对话（优先 SPA 点击，严格校验旧消息清空后再返回，失败则整页刷新）
 */
async function openNewChatGPTSessionFast(page) {
  const isCleanNewChat = async () => {
    return await page.evaluate(() => {
      const noConvPath = !location.pathname.includes("/c/");
      const noAssistant = document.querySelectorAll('[data-message-author-role="assistant"], [data-testid="generated-image-gallery"]').length === 0;
      const hasEditor = !!document.querySelector("div.ProseMirror");
      return noConvPath && noAssistant && hasEditor;
    }).catch(() => false);
  };

  const curUrl = await page.url().catch(() => "");
  if (curUrl.includes("chatgpt.com")) {
    const clicked = await page.evaluate(() => {
      const a = document.querySelector('nav a[href="/"]');
      if (a) { a.click(); return true; }
      const btns = Array.from(document.querySelectorAll("nav button, aside button"));
      const newBtn = btns.find(b => (b.innerText || "").includes("新聊天") || b.getAttribute("aria-label") === "新聊天");
      if (newBtn) { newBtn.click(); return true; }
      return false;
    }).catch(() => false);

    if (clicked) {
      for (let i = 0; i < 6; i++) {
        await sleep(500);
        if (await isCleanNewChat()) return true;
      }
    }
  }

  await page.goto("https://chatgpt.com/", { timeout: 25000, waitUntil: "domcontentloaded" });
  const start = Date.now();
  while (Date.now() - start < 20000) {
    await sleep(700);
    if (await isCleanNewChat()) return true;
  }
  throw new Error("ChatGPT 新聊天输入框未就绪");
}

function getExtFromFormat(format) {
  if (format === "jpeg") return "jpg";
  if (format === "webp") return "webp";
  return "png";
}

async function findExistingSideFile(prefix) {
  for (const ext of ["png", "jpg", "webp"]) {
    const p = path.join(RAW_DIR, `${prefix}.${ext}`);
    if (await fileExistsValid(p)) return p;
  }
  return null;
}

export async function runDualBatch({ fromId = 2, toId = 6, spaceId = null, maxWaitSec = 240 } = {}) {
  await fs.mkdir(RAW_DIR, { recursive: true });
  const prompts = JSON.parse(await fs.readFile(PROMPTS_PATH, "utf-8"));
  const results = await loadResults();

  const targets = prompts.filter(p => Number(p.id) >= fromId && Number(p.id) <= toId);
  if (targets.length === 0) {
    console.log("NO TARGETS IN RANGE", { fromId, toId });
    return;
  }

  // 初始化或复用 ego-browser TaskSpace (默认 fxzer Profile)
  const list = await profiles();
  const fxzer = list.find(p => p.name === "fxzer");
  const allSpaces = await listTaskSpaces();
  const existingSpace = spaceId
    ? allSpaces.find(s => s.id === spaceId)
    : allSpaces.find(s => s.name === "gpt-vs-nb3-benchmark");
  const task = !existingSpace
    ? await taskSpace("gpt-vs-nb3-benchmark", fxzer ? { profileId: fxzer.id } : {})
    : existingSpace.ownership === "agentDelegatedToUser"
      ? await takeOverTaskSpace(existingSpace.id)
      : existingSpace.ownership === "user"
        ? await claimTaskSpace(existingSpace.id)
        : await taskSpace(existingSpace.id);
  console.log("ACTIVE SPACE_ID:", task.spaceId, "OWNERSHIP_WAS:", existingSpace?.ownership || "new");

  const tabs = await task.tabs();
  let gptTab = tabs.find(t => t.url.includes("chatgpt.com"));
  let gemTab = tabs.find(t => t.url.includes("gemini.google.com"));

  const pGpt = gptTab
    ? (gptTab.label ? task.page(gptTab.label) : await task.adopt(gptTab.page))
    : task.page("p1");
  const pGem = gemTab
    ? (gemTab.label ? task.page(gemTab.label) : await task.adopt(gemTab.page))
    : await task.newPage();

  if (!gptTab) {
    await pGpt.goto("https://chatgpt.com/", { timeout: 25000, waitUntil: "domcontentloaded" });
  }
  if (!gemTab) {
    await pGem.goto("https://gemini.google.com/app", { timeout: 25000, waitUntil: "domcontentloaded" });
  }

  let gptTier = "plus";
  let gptBlockedAll = false;
  let gemBlocked = false;

  for (const item of targets) {
    const { id, slug, title, prompt } = item;
    console.log(`\n========== [${id}] ${title} ==========`);

    const existingGpt = await findExistingSideFile(`${id}_${slug}_gpt`);
    const existingGem = await findExistingSideFile(`${id}_${slug}_nb3`);

    let needGpt = !existingGpt && !gptBlockedAll;
    let needGem = !existingGem && !gemBlocked;

    if (!needGpt && !needGem) {
      console.log(`[${id}] 两端原图已存在，跳过`);
      continue;
    }

    if (!results[id]) {
      results[id] = { id, slug, title, gpt: {}, gemini: {} };
    }
    if (existingGpt) results[id].gpt = { status: "done", path: existingGpt, ...(results[id].gpt || {}) };
    if (existingGem) results[id].gemini = { status: "done", path: existingGem, ...(results[id].gemini || {}) };

    let gptStart = 0;
    let gemStart = 0;

    // 1. 双端开新会话并同时提交 Prompt
    if (needGpt) {
      await openNewChatGPTSessionFast(pGpt);
      await focusAndInputPrompt(pGpt, prompt);
      gptStart = Date.now();
      await clickSendButton(pGpt);
      console.log(`[${id}] ChatGPT 已发送`);
    }

    if (needGem) {
      await openNewGeminiSession(pGem, { appUrl: "https://gemini.google.com/app", expectedEmail: "" });
      const toolOk = await enableGeminiImageTool(pGem);
      if (!toolOk) console.log(`[${id}] 警告: Gemini 未检测到图片工具标签，继续提交`);
      gemStart = Date.now();
      await inputAndSendGeminiPrompt(pGem, prompt);
      console.log(`[${id}] Gemini 已发送`);
    }

    // 2. 双端并发轮询，谁先出图谁先提取落盘
    let gptDone = !needGpt;
    let gemDone = !needGem;
    let gptNudged = false;
    const pollStart = Date.now();

    while ((!gptDone || !gemDone) && (Date.now() - pollStart) / 1000 < maxWaitSec) {
      await sleep(3000);

      if (!gptDone) {
        const elapsedGpt = (Date.now() - gptStart) / 1000;
        const st = await checkGenerationState(pGpt, 0, elapsedGpt);

        if (st.state === "QUOTA_EXHAUSTED") {
          console.log(`[${id}] ChatGPT 限流触发: ${st.quotaInfo?.reason}`);
          if (gptTier === "plus") {
            console.log(`[${id}] 尝试切换 ChatGPT 免费备用账号 (fxzer-pro)...`);
            const switched = await ensureFxzerAccount(pGpt, "free").catch(() => false);
            if (switched) {
              gptTier = "free";
              await openNewChatGPTSessionFast(pGpt);
              await focusAndInputPrompt(pGpt, prompt);
              gptStart = Date.now();
              await clickSendButton(pGpt);
              continue;
            }
          }
          gptBlockedAll = true;
          gptDone = true;
          results[id].gpt = { status: "quota_exhausted", error: st.quotaInfo?.reason || "quota", url: await pGpt.url() };
        } else if (st.state === "GENERATION_ERROR") {
          console.log(`[${id}] ChatGPT 服务端报错: ${st.errorMsg}`);
          gptDone = true;
          results[id].gpt = { status: "error", error: st.errorMsg, durationSec: Number(elapsedGpt.toFixed(1)), url: await pGpt.url() };
        } else if (st.state === "TEXT_ONLY") {
          const txt = st.bodyText || "";
          const isRefusal = /无法生成|不能生成|content policy|safety|sorry|i can't|cannot generate/i.test(txt);
          if (isRefusal) {
            console.log(`[${id}] ChatGPT 安全拦截/拒绝生成`);
            gptDone = true;
            results[id].gpt = { status: "refused", error: txt.slice(0, 200), durationSec: Number(elapsedGpt.toFixed(1)), url: await pGpt.url() };
          } else if (!gptNudged) {
            console.log(`[${id}] ChatGPT 仅回复文字，触发一次催画唤醒...`);
            gptNudged = true;
            await nudgeModelToDraw(pGpt);
          } else {
            gptDone = true;
            results[id].gpt = { status: "text_only", error: txt.slice(0, 200), durationSec: Number(elapsedGpt.toFixed(1)), url: await pGpt.url() };
          }
        } else if (st.state === "DONE") {
          const buf = await extractLastAssistantImageBuffer(pGpt);
          const check = verifyImageBuffer(buf, 40 * 1024);
          if (check.valid) {
            const ext = getExtFromFormat(check.format);
            const outPath = path.join(RAW_DIR, `${id}_${slug}_gpt.${ext}`);
            await fs.writeFile(outPath, buf);
            const dur = Number(elapsedGpt.toFixed(1));
            console.log(`[${id}] ChatGPT 完成 (${dur}s, ${check.size} bytes) -> ${outPath}`);
            results[id].gpt = { status: "done", durationSec: dur, bytes: check.size, path: outPath, url: await pGpt.url() };
          } else {
            console.log(`[${id}] ChatGPT 图像校验失败: ${check.error}`);
            results[id].gpt = { status: "extract_failed", error: check.error, durationSec: Number(elapsedGpt.toFixed(1)), url: await pGpt.url() };
          }
          gptDone = true;
        }
      }

      if (!gemDone) {
        const elapsedGem = (Date.now() - gemStart) / 1000;
        const gst = await checkGeminiState(pGem, elapsedGem);

        if (gst.state === "QUOTA_EXHAUSTED") {
          console.log(`[${id}] Gemini 限流触发: ${gst.detail}`);
          gemBlocked = true;
          gemDone = true;
          results[id].gemini = { status: "quota_exhausted", error: gst.detail, url: await pGem.url() };
        } else if (gst.state === "REFUSED") {
          console.log(`[${id}] Gemini 安全拦截/拒绝: ${gst.detail}`);
          gemDone = true;
          results[id].gemini = { status: "refused", error: gst.detail, durationSec: Number(elapsedGem.toFixed(1)), url: await pGem.url() };
        } else if (gst.state === "TEXT_ONLY") {
          console.log(`[${id}] Gemini 仅输出文本: ${gst.detail}`);
          gemDone = true;
          results[id].gemini = { status: "text_only", error: gst.detail, durationSec: Number(elapsedGem.toFixed(1)), url: await pGem.url() };
        } else if (gst.state === "DONE") {
          const extRes = await extractGeminiImageBuffer(pGem);
          const check = verifyImageBuffer(extRes.buffer, 40 * 1024);
          if (check.valid) {
            const outPath = path.join(RAW_DIR, `${id}_${slug}_nb3.png`);
            await fs.writeFile(outPath, extRes.buffer);
            const dur = Number(elapsedGem.toFixed(1));
            console.log(`[${id}] Gemini 完成 (${dur}s, ${extRes.width}x${extRes.height}, ${check.size} bytes) -> ${outPath}`);
            results[id].gemini = {
              status: "done",
              durationSec: dur,
              width: extRes.width,
              height: extRes.height,
              bytes: check.size,
              path: outPath,
              url: await pGem.url()
            };
          } else {
            console.log(`[${id}] Gemini 提取校验失败: ${extRes.error || check.error}`);
            results[id].gemini = { status: "extract_failed", error: extRes.error || check.error, durationSec: Number(elapsedGem.toFixed(1)), url: await pGem.url() };
          }
          gemDone = true;
        }
      }
    }

    if (!gptDone) {
      results[id].gpt = { status: "timeout", durationSec: maxWaitSec, url: await pGpt.url().catch(() => "") };
      console.log(`[${id}] ChatGPT 超时 (${maxWaitSec}s)`);
    }
    if (!gemDone) {
      const lastGemCheck = await checkGeminiState(pGem, maxWaitSec).catch(() => ({}));
      results[id].gemini = { status: "timeout", durationSec: maxWaitSec, lastState: lastGemCheck, url: await pGem.url().catch(() => "") };
      console.log(`[${id}] Gemini 超时 (${maxWaitSec}s):`, JSON.stringify(lastGemCheck));
    }

    await saveResults(results);

    // 拟人化短间隔流控 (8-12s)
    if (item !== targets[targets.length - 1] && (!gptBlockedAll || !gemBlocked)) {
      const waitMs = 8000 + Math.floor(Math.random() * 4000);
      await sleep(waitMs);
    }
  }

  console.log("\n=== BATCH FINISHED ===", { fromId, toId, spaceId: task.spaceId, gptBlockedAll, gemBlocked });
  return { spaceId: task.spaceId, gptBlockedAll, gemBlocked };
}
