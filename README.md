# 30 组生图巅峰对决：GPT Image 2.6 vs Nano Banana 3

![封面](assets/cover.png)

基于 30 组高难度生图与多轮编辑提示词，在独立新会话下完成 **ChatGPT (`GPT Image 2.6`)** 与 **Google `Nano Banana 3`**（**Google AI Studio** 等比例对照 + **Gemini 网页版**对照组）的全量实测产物归档。

![30 组核心指标对比表](assets/benchmark_summary_card.png)

## 实测概览

- **ChatGPT (`GPT Image 2.6`) vs Google AI Studio (`Nano Banana 3` · 2K · Medium · 严格对齐宽高比)**：**23 胜 : 7 胜**（`30/30` 完成，均耗时 `52.0s` vs `29.6s`，均像素 `1.57 MP` vs `4.15 MP`）
- **ChatGPT (`GPT Image 2.6`) vs Gemini 网页版 (`Neon`)**：**21 胜 : 9 胜**（`30/30` 完成，Gemini 网页版均耗时 `70.5s`、均像素 `4.15 MP`）

## 目录结构

```text
├── README.md
├── assets/
│   ├── cover.png                      # 5:2 封面图
│   ├── benchmark_summary_card.png     # 30 组核心指标对比表
│   └── gemini_nb2_hallucination.png   # Gemini 网页版模型对话截图
├── compare/
│   ├── aistudio/                      # GPT Image 2.6 vs AI Studio (Nano Banana 3) 全部对比图
│   └── gemini-web/                    # GPT Image 2.6 vs Gemini 网页版 (Nano Banana 3) 全部对比图
├── data/
│   ├── prompts.json                   # 30 组测试提示词全集（含 2 轮局部精修）
│   ├── results_summary.json           # 三通道耗时、分辨率与状态汇总
│   └── scorecard.md                   # 30 组逐项评分与细节依据
└── scripts/
    ├── make_compare.py                # 极简左右并排对比图拼接脚本
    ├── dual_runner.js                 # ChatGPT + Gemini 网页版并发跑批脚本
    ├── aistudio_runner.js             # Google AI Studio 严格比例跑批脚本
    └── gemini_dom_actions.js          # Gemini 网页版 DOM 交互封装
```

## 30 组对比图索引

| # | 测试题目 | 胜出方 (vs AI Studio) | GPT vs AI Studio | GPT vs Gemini 网页 |
| :---: | :--- | :---: | :---: | :---: |
| **01** | 极简高级时装感角色插画 | **NB3** | [AI Studio 对比](compare/aistudio/01_minimal_fashion_compare.jpg) | [Gemini 网页对比](compare/gemini-web/01_minimal_fashion_compare.jpg) |
| **02** | 等距屋顶花园游戏场景 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/02_isometric_rooftop_compare.jpg) | [Gemini 网页对比](compare/gemini-web/02_isometric_rooftop_compare.jpg) |
| **03** | 澄光维稳精华商业海报 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/03_skincare_poster_compare.jpg) | [Gemini 网页对比](compare/gemini-web/03_skincare_poster_compare.jpg) |
| **04** | 粗粝黑白诺瓦侦探漫画分镜 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/04_noir_comic_panel_compare.jpg) | [Gemini 网页对比](compare/gemini-web/04_noir_comic_panel_compare.jpg) |
| **05** | 蜜蜂 POV 超广角微距穿越花市 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/05_honeybee_pov_compare.jpg) | [Gemini 网页对比](compare/gemini-web/05_honeybee_pov_compare.jpg) |
| **06** | 混合媒介咖啡馆奇观 | **NB3** | [AI Studio 对比](compare/aistudio/06_mixed_media_cafe_compare.jpg) | [Gemini 网页对比](compare/gemini-web/06_mixed_media_cafe_compare.jpg) |
| **07** | 200 km/h 午夜蓝快背跑车贴地追拍 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/07_fastback_200kmh_compare.jpg) | [Gemini 网页对比](compare/gemini-web/07_fastback_200kmh_compare.jpg) |
| **08** | 便利店夏夜街拍 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/08_convenience_store_night_compare.jpg) | [Gemini 网页对比](compare/gemini-web/08_convenience_store_night_compare.jpg) |
| **09** | 建筑比例模型版日式拉面拆解 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/09_architect_dish_model_compare.jpg) | [Gemini 网页对比](compare/gemini-web/09_architect_dish_model_compare.jpg) |
| **10** | TIDELINE 无线台灯广告主图 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/10_tideline_lamp_compare.jpg) | [Gemini 网页对比](compare/gemini-web/10_tideline_lamp_compare.jpg) |
| **11** | The Daily Grind 极简咖啡品牌 Logo | **NB3** | [AI Studio 对比](compare/aistudio/11_daily_grind_logo_compare.jpg) | [Gemini 网页对比](compare/gemini-web/11_daily_grind_logo_compare.jpg) |
| **12** | 山川茶事·山柚观音新品海报 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/12_tea_launch_poster_compare.jpg) | [Gemini 网页对比](compare/gemini-web/12_tea_launch_poster_compare.jpg) |
| **13** | 高密度中文排版压测（茶馆菜单） | **NB3** | [AI Studio 对比](compare/aistudio/13_dense_chinese_menu_compare.jpg) | [Gemini 网页对比](compare/gemini-web/13_dense_chinese_menu_compare.jpg) |
| **14** | 手写中文处方笺 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/14_chinese_prescription_compare.jpg) | [Gemini 网页对比](compare/gemini-web/14_chinese_prescription_compare.jpg) |
| **15** | 世界时间模拟挂钟墙 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/15_world_time_clocks_compare.jpg) | [Gemini 网页对比](compare/gemini-web/15_world_time_clocks_compare.jpg) |
| **16** | 博物志风格中文拆解图（宋代青瓷茶具） | **NB3** | [AI Studio 对比](compare/aistudio/16_museum_disassembly_compare.jpg) | [Gemini 网页对比](compare/gemini-web/16_museum_disassembly_compare.jpg) |
| **17** | 2026 高考数学试卷仿真复刻 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/17_gaokao_math_paper_compare.jpg) | [Gemini 网页对比](compare/gemini-web/17_gaokao_math_paper_compare.jpg) |
| **18** | 手机屏摄微信聊天界面 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/18_wechat_phone_photo_compare.jpg) | [Gemini 网页对比](compare/gemini-web/18_wechat_phone_photo_compare.jpg) |
| **19** | 黑神话：悟空 实机对战画面 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/19_black_myth_wukong_compare.jpg) | [Gemini 网页对比](compare/gemini-web/19_black_myth_wukong_compare.jpg) |
| **20** | 100 格像素道具图标矩阵 | **NB3** | [AI Studio 对比](compare/aistudio/20_pixel_100_items_compare.jpg) | [Gemini 网页对比](compare/gemini-web/20_pixel_100_items_compare.jpg) |
| **21** | 16 宫格动漫角色表情表 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/21_anime_16_expressions_compare.jpg) | [Gemini 网页对比](compare/gemini-web/21_anime_16_expressions_compare.jpg) |
| **22** | 可商用贴纸与透明背景边缘测试 | **NB3** | [AI Studio 对比](compare/aistudio/22_transparent_sticker_compare.jpg) | [Gemini 网页对比](compare/gemini-web/22_transparent_sticker_compare.jpg) |
| **23** | 精准十六进制色号控色测试 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/23_hex_color_control_compare.jpg) | [Gemini 网页对比](compare/gemini-web/23_hex_color_control_compare.jpg) |
| **24** | 连续 2 轮局部精修抗崩坏测试 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/24_multi_turn_lamp_edit_compare.jpg) | [Gemini 网页对比](compare/gemini-web/24_multi_turn_lamp_edit_compare.jpg) |
| **25** | 1:1 雨夜双光源眼镜人像写实 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/25_rainy_window_portrait_compare.jpg) | [Gemini 网页对比](compare/gemini-web/25_rainy_window_portrait_compare.jpg) |
| **26** | 前端 UI 设计：跨端 Liquid Glass 3D 设计系统总览板 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/26_frontend_ui_design_compare.jpg) | [Gemini 网页对比](compare/gemini-web/26_frontend_ui_design_compare.jpg) |
| **27** | 网页端硬件拟物音频母带控制台 UI | **GPT 2.6** | [AI Studio 对比](compare/aistudio/27_waveforge_audio_ui_compare.jpg) | [Gemini 网页对比](compare/gemini-web/27_waveforge_audio_ui_compare.jpg) |
| **28** | 透明探索版旁轴相机悬浮爆炸分解图 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/28_exploded_camera_compare.jpg) | [Gemini 网页对比](compare/gemini-web/28_exploded_camera_compare.jpg) |
| **29** | 透明 PVC 封套黑胶唱片与薄膜反光 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/29_vinyl_pvc_sleeve_compare.jpg) | [Gemini 网页对比](compare/gemini-web/29_vinyl_pvc_sleeve_compare.jpg) |
| **30** | 现代极简混凝土悬崖书屋昼夜双拼剖面 | **GPT 2.6** | [AI Studio 对比](compare/aistudio/30_cliff_library_section_compare.jpg) | [Gemini 网页对比](compare/gemini-web/30_cliff_library_section_compare.jpg) |

## 本地复现拼接

```bash
python3 scripts/make_compare.py --batch --base-dir . \
  --right-dir assets/aistudio_raw \
  --compare-dir compare/aistudio \
  --right-label "AI Studio (Nano Banana 3)"
```

> 详细评测原文与原词拆解：[@star_flow_ai](https://x.com/star_flow_ai)
