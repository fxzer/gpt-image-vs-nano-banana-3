// gemini_dom_actions.js - Gemini 网页版 (Nano Banana 3) 生图 DOM 封装库

export const GEMINI_QUOTA_PATTERNS = [
  /reached your.*limit/i,
  /image generation limit/i,
  /每天.*上限|已达上限|次数已用完/,
  /请稍后重试|稍后再试|try again later/i
];

export const GEMINI_REFUSAL_PATTERNS = [
  /我无法生成|无法为你生成|无法创建该图片|无法生成此图像/,
  /违反.*政策|安全准则|unable to generate|can't generate|cannot generate|violates/i
];

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 校验并确保处于指定账号的全新 Gemini 对话
 * 优先走 SPA 按钮切换 (< 0.8s)，必要时再整页跳转
 */
export async function openNewGeminiSession(
  page,
  { appUrl = "https://gemini.google.com/app", expectedEmail = "" } = {}
) {
  const curUrl = await page.url().catch(() => "");
  const isRightAccountPage = curUrl.includes("gemini.google.com");

  if (isRightAccountPage) {
    const clickedSpa = await page.evaluate(() => {
      const btn =
        document.querySelector('a[aria-label="发起新对话"]') ||
        document.querySelector('a[href*="/u/4/app"]');
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    }).catch(() => false);

    if (clickedSpa) {
      for (let i = 0; i < 6; i++) {
        await sleep(500);
        const ready = await page.evaluate(() => {
          const editor = document.querySelector('div.ql-editor[aria-label="为 Gemini 输入提示"]');
          const acct = document.querySelector('a[aria-label*="Google 账号"], button[aria-label*="Google 账号"]');
          const oldCleared = document.querySelectorAll("model-response, generated-image").length === 0;
          return {
            hasEditor: !!editor,
            oldCleared,
            acctLabel: acct?.getAttribute("aria-label") || ""
          };
        }).catch(() => ({ hasEditor: false, oldCleared: false, acctLabel: "" }));
        if (ready.hasEditor && ready.oldCleared && (!expectedEmail || ready.acctLabel.includes(expectedEmail))) {
          return true;
        }
      }
    }
  }

  await page.goto(appUrl, { timeout: 25000, waitUntil: "domcontentloaded" });
  const start = Date.now();
  while (Date.now() - start < 20000) {
    await sleep(800);
    const state = await page.evaluate(() => {
      const editor = document.querySelector('div.ql-editor[aria-label="为 Gemini 输入提示"]');
      const acct = document.querySelector('a[aria-label*="Google 账号"], button[aria-label*="Google 账号"]');
      return {
        hasEditor: !!editor,
        acctLabel: acct?.getAttribute("aria-label") || ""
      };
    }).catch(() => ({ hasEditor: false, acctLabel: "" }));

    if (state.hasEditor) {
      if (expectedEmail && state.acctLabel && !state.acctLabel.includes(expectedEmail)) {
        throw new Error(`Gemini 当前登录账号不匹配期望 (${expectedEmail})，实际为: ${state.acctLabel}`);
      }
      return true;
    }
  }
  throw new Error("Gemini 新对话输入框就绪超时");
}

/**
 * 开启 Gemini「制作图片」(Nano Banana 3) 工具开关
 */
export async function enableGeminiImageTool(page) {
  const alreadyActive = await page.evaluate(() => {
    const area = document.querySelector("input-area-v2, .input-area-container");
    return (area?.innerText || "").includes("图片");
  }).catch(() => false);
  if (alreadyActive) return true;

  for (let attempt = 0; attempt < 2; attempt++) {
    await page.click('button[aria-label="上传和工具"]', { label: "open Gemini tools menu" });
    await sleep(600);
    await page.click("text=制作图片", { label: "select Create images tool" }).catch(() => {});
    await sleep(600);

    const active = await page.evaluate(() => {
      const area = document.querySelector("input-area-v2, .input-area-container");
      return (area?.innerText || "").includes("图片");
    }).catch(() => false);
    if (active) return true;
    await page.keyboard.press("Escape").catch(() => {});
    await sleep(300);
  }
  return false;
}

/**
 * 聚焦 Gemini 富文本编辑器，插入 Prompt 并点击发送
 */
export async function inputAndSendGeminiPrompt(page, promptText) {
  await page.click('div.ql-editor[aria-label="为 Gemini 输入提示"]', { label: "focus Gemini prompt box" });
  await sleep(200);
  await page.keyboard.press("Meta+a").catch(() => {});
  await page.keyboard.press("Backspace").catch(() => {});
  await sleep(150);
  await page.keyboard.insertText(promptText);
  await sleep(500);

  const sent = await page.evaluate(() => {
    const btn =
      document.querySelector('button[aria-label="发送"]') ||
      document.querySelector("button.send-button");
    if (btn && !btn.disabled) {
      btn.click();
      return true;
    }
    return false;
  });
  if (!sent) {
    await page.keyboard.press("Enter");
  }
  return true;
}

/**
 * 探测当前 Gemini 页面的生图状态
 * @returns {Promise<{state: "QUOTA_EXHAUSTED"|"REFUSED"|"DONE"|"GENERATING"|"TEXT_ONLY", detail?: string, imgMeta?: Object}>}
 */
export async function checkGeminiState(page, elapsedSec = 0) {
  const dom = await page.evaluate(() => {
    const isVisible = (el) => !!el && (el.offsetParent !== null || el.getClientRects().length > 0);
    const stopBtns = Array.from(document.querySelectorAll('button[aria-label="停止回答"], button[aria-label*="停止"]'));
    const streaming = stopBtns.some(isVisible);

    const imgs = Array.from(
      document.querySelectorAll('model-response img, generated-image img, img[src*="googleusercontent"], img[src^="blob:"], img[src^="data:image"]')
    ).filter((img) => img.complete && img.naturalWidth > 250 && !img.src.includes("avatar") && !(img.alt || "").includes("头像"));

    const lastResp = Array.from(document.querySelectorAll("model-response, message-content")).pop();
    const lastText = (lastResp?.innerText || "").trim();
    const bodyTail = (document.body?.innerText || "").slice(-1200);

    return {
      streaming,
      imgCount: imgs.length,
      imgMeta: imgs.length
        ? { w: imgs[imgs.length - 1].naturalWidth, h: imgs[imgs.length - 1].naturalHeight }
        : null,
      lastText: lastText.slice(0, 600),
      bodyTail
    };
  }).catch(() => ({ streaming: true, imgCount: 0, imgMeta: null, lastText: "", bodyTail: "" }));

  const textToCheck = `${dom.lastText}\n${dom.bodyTail}`;
  for (const p of GEMINI_QUOTA_PATTERNS) {
    const m = textToCheck.match(p);
    if (m) return { state: "QUOTA_EXHAUSTED", detail: m[0] };
  }
  for (const p of GEMINI_REFUSAL_PATTERNS) {
    const m = dom.lastText.match(p);
    if (m && dom.imgCount === 0 && !dom.streaming) {
      return { state: "REFUSED", detail: dom.lastText.slice(0, 200) };
    }
  }

  if (dom.imgCount > 0 && !dom.streaming) {
    return { state: "DONE", imgMeta: dom.imgMeta };
  }
  if (dom.streaming) {
    return { state: "GENERATING" };
  }
  if (elapsedSec >= 18 && dom.imgCount === 0 && dom.lastText.length > 25) {
    return { state: "TEXT_ONLY", detail: dom.lastText.slice(0, 200) };
  }
  return { state: "GENERATING" };
}

/**
 * 通过 Canvas 无弹窗提取 Gemini 页面最后一张生成图的原始分辨率 PNG Buffer
 */
export async function extractGeminiImageBuffer(page) {
  const res = await page.evaluate(() => {
    const imgs = Array.from(
      document.querySelectorAll('model-response img, generated-image img, img[src*="googleusercontent"], img[src^="blob:"], img[src^="data:image"]')
    ).filter((img) => img.complete && img.naturalWidth > 250 && !img.src.includes("avatar") && !(img.alt || "").includes("头像"));
    const img = imgs[imgs.length - 1];
    if (!img) return { error: "未找到有效生成图" };
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return {
        w: c.width,
        h: c.height,
        dataUrl: c.toDataURL("image/png")
      };
    } catch (e) {
      return { error: e.message };
    }
  });

  if (!res?.dataUrl) {
    return { buffer: null, error: res?.error || "Canvas 导出失败" };
  }
  const raw = res.dataUrl.replace(/^data:image\/png;base64,/, "");
  return { buffer: Buffer.from(raw, "base64"), width: res.w, height: res.h };
}
