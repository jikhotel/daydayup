# DayDayUp 项目导引文件（CONTEXT.md）

> **给未来的我 / 换模型后的我读的第一份文件。**
> 本文件固化项目的全貌、云环境、数据层、功能清单、发布方式与踩坑记录。
> publishableKey / clientId 属前端公开配置（随代码分发），除此不含任何密钥。
>
> 最后更新：2026-12-06 · 当前版本：**v0.2.11**

---

## 0. 快速恢复（无上下文时从这里开始）

1. **确认现状**：`cat VERSION`（0.2.9）；`node output/test-static.js`（静态校验）；
   `node output/test-daydayup.js`（19 项）、`node output/test-exam-papers.js`（6 项，扫描试卷组卷）
   等全部 mock 测试。
2. **继续开发**：读 §2 功能清单 + §3 云环境与数据层 + §6 踩坑记录，避免重复踩坑。
3. **发布预览**：用 sites skill 对本目录做 sites_deploy（复用 applicationId，见 §5）。
4. **推送 GitHub**：见 §4（沿用 Kronos 项目的 get_secret.py 读 token）。

> 本项目是旧「subject-checkin（学科打卡）」推倒重做的 v0.2，只保留云端题库。
> 旧项目在 `/Users/ccb/WorkBuddy/2026-11-17-21-46-03/subject-checkin/`，仅作历史参考，不再维护。

---

## 1. 项目概览

| 项 | 值 |
|---|---|
| 项目本质 | 九学科做题小程序：题库抽题 + AI 一句话出题 → 在线答题 / A4 打印卷（PDF 系统打印）→ 错题本 |
| **主工作目录** | `/Users/ccb/WorkBuddy/daydayup` |
| 学科 | 数/语/英/物/化/生/地/史/政 9 科（小学综合科不在需求内） |
| 页面 | 7 页 3 tab：学科(home) / 出题(setup) / 答题(quiz) / 结果(result) / 错题本(mistakes) / 打印卷(paper) / 我的(profile) |
| GitHub 仓库 | `jikhotel/daydayup`（main） |
| 前身 | subject-checkin v1.x（语文学科打卡），已废弃 |

**版本**：v0.2.0 = 推倒重做第一版 → v0.2.1 = 真机 PDF 修复 → v0.2.2 = 年级逐级可选 → v0.2.3 = 解答题（AI 阅卷）→ v0.2.4 = bug 修复一批 → v0.2.5 = 回退增强 → v0.2.6 = PDF 换根本方案（长图+视口分页，能生成但会把字切两半）→ v0.2.7 = 逐页排版（一行字不跨页）→ v0.2.8 = 去手机登录页，微信静默登录直接进入（保留用户信息）→ v0.2.9 = 接入扫描试卷题（真题/区模拟/重点高中题），出题支持「按整套试卷」与「按来源条件（地区/年份）」两种模式 → v0.2.10 = 按试卷模式去掉题量/题型选项（整卷全出），改「试卷类别 + 年份」两级快速定位；移除市模拟（北京无市级模拟题）→ v0.2.11 = 订正真题 source 拼写 `zhengti`→`zhenti`（真实数据无 g，此前真题 8 套卷查不到），简化按试卷 UI（去掉步骤标签与小字，试卷类别改「真题/区模拟/校级」，默认真题），修复年份/试卷不可选。

---

## 2. 功能清单

| 页面 | 功能 |
|---|---|
**鉴权（v0.2.8）**：无手机登录页。app.ensureSession() 先复用既有会话（含此前手机号登录的
用户与数据），无会话则 `wx.login` → `cloud.auth.signInWithWechat(code, appid)` 静默登录；
失败也匿名进入（数据读写可能受限）。profile 页保留用户信息展示，退出后自动静默重进。
组件 `components/login-panel` 及各页 `onSignedIn` 已删除。

| home（tab·学科） | 9 科网格 + 每科云端题量（`countBySubject`），点学科 → setup |
| setup（出题配置） | **两种模式（v0.2.11）**：「按整套试卷」= 单卡内连贯三选：试卷类型（**真题 / 区模拟 / 校级**，默认真题）→ 年份 → 具体试卷（显示试卷名+题数），无步骤标签/无解释小字；选中后整卷原题全出，**无题量/题型选项**、不触发 AI、忽略年级/知识点；「按来源条件」= 知识点范围 / 年级 / 教材版本（默认人教版）/ 地区 / 年份 / 题量 5–40 / 题型多选（单选·多选·判断·填空·解答）/ 来源多选（原始题库·真题·北京区模拟·重点高中题·AI，无市模拟）；勾 AI 显示一句话描述（如「人教版高一上诗词古文练习，要有古文翻译」）；双出口：在线做题 / 生成打印卷 |
| quiz（在线答题） | 按题型渲染（单选/多选/判断/填空）、翻题、提交判分（云 AI 判分辅助） |
| result（结果） | 得分/用时/错题列表；错题一键生成同类巩固题（AI）；巩固题回写题库 |
| mistakes（tab·错题本） | 错题列表 + 已掌握(mastered)标记 + 隐藏已掌握开关 + 勾选错题 AI 出巩固题 |
| paper（打印卷） | canvas 绘卷 → 长图预览/存相册 → 分页 JPEG → 手写 PDF → `wx.openDocument` 系统打印 |
| profile（tab·我的） | 登录面板 / 退出登录 / 关于 |

**组卷策略（setup.buildPaper）**：题库优先抽题（`drawQuestions`），不足且勾选 AI 时由 LLM 补足；AI 题后台回写题库（source='ai'，djb2 确定性 id 幂等）。

---

## 3. 云环境与数据层

### 3.1 云服务（workbuddy 云开发，对标 Supabase）
- SDK：`@tencent-ai/workbuddy-cloud-sdk/miniprogram`，封装在 `utils/cloud.js`
- endpoint `https://mp-api.app.workbuddy.host`；publishableKey / OAuth clientId 见 `utils/cloud.js`（前端公开配置）
- applicationId：`wbapp_UpqjqB4h7FM0hgMavsaNw8`（贯穿复用，sites_deploy 也用它）

### 3.2 数据表
| 表 | 用途 | 关键列 |
|---|---|---|
| `question_bank` | 全量题库 16413 题（cn-math-taxonomy）+ 扫描试卷题 244 题（北京中高考题库，v0.2.9 接入） | subject / grade(7-9初中 10-12高中) / topic_name / type(choice·numeric·short) / prompt / choices / answer / accepts / explanation / source(taxonomy·ai·zhenti·qumoni·xuexiao) / **origin(zhenti·qumoni·xuexiao·taxonomy·ai) / region / semester / year** |
| `quiz_sessions` | 练习会话 | subject / textbook / questionCount / correctCount / durationSec / source(bank·generate·mistake) |
| `quiz_questions` | 会话题目+作答 | sessionId / type / stem / options / answer / accepts / isCorrect / userAnswer / mastered |

### 3.3 题型映射（应用 ↔ 题库）
`single/multi → choice`；`blank → numeric`；`solve → short`（`bank.appTypesToBankTypes`）。题库 short 行经 `toAppQuestion` 转为应用 `solve`（解答题，AI 阅卷）。

### 3.5 扫描试卷题（v0.2.9 接入，来自 exam-paper-to-qbank skill）
北京中高考题库扫描入库写入**同一张** `question_bank` 表（applicationId 同为 `wbapp_UpqjqB4h7FM0hgMavsaNw8`），共 244 题，v2 新增四维溯源字段。真实数据分布（已用云数据库 SQL group by 确认）：

| origin | source 实际值 | 题数 | 说明 |
|---|---|---|---|
| zhenti | `zhenti` | 132 | 北京高考/中考真题（8 套卷），region=北京，grade=9(中考)/12(高考)；数学 2 套（2023 中考 28 题 / 2019 高考 12 题） |
| qumoni | `qumoni` | 107 | 北京各区模拟（海淀/昌平/朝阳/东城/丰台/西城/通州/房山），grade=12 |
| xuexiao | `xuexiao` | 5 | 重点高中月考/期中/期末（清华附中/八十中），grade=12 |
| ~~shimoni~~ | ~~`shimoni`~~ | 0 | ~~北京市级模拟无数据~~；v0.2.10 已从来源/类别中移除（北京高考各区自命题，无市模拟） |

- ⚠️ **真题拼写坑（v0.2.11 订正）**：此前误以为 `source='zhengti'`/`origin='zhenti'` 拼写不同。**2026-12-06 用 SQL 实测确认真实数据两者均为 `zhenti`（都不带 g）**：`SELECT source,origin,count(*) FROM question_bank WHERE source NOT IN('taxonomy','ai') GROUP BY source,origin` → `zhenti/zhenti=132`。代码 v0.2.9~v0.2.10 用 `zhengti` 查 source，导致 8 套真题卷从来查不到（用户报「真题下不能选年份/试卷」）。v0.2.11 全部改为 `zhenti`，`SOURCE_ALIASES={zhengti:'zhenti'}` 仅兜底历史误写。**以后核查字段以真实 SQL 为准，别信文档里的旧拼写。**
- v0.2.11：来源 chips 与试卷类别 3 类（**真题 / 区模拟 / 校级**），默认真题。`setup.applyPaperFilter()` 按类别（origin）+ 年份过滤试卷；按试卷 UI 去掉步骤标签与解释小字，单卡内连贯三选。`buildPaper()` 按试卷模式整卷原題全出（types=[] 不过滤、count=试卷题数、不触发 AI）。
- 题型仅 choice/numeric/short（无 multi/judge），故扫描题选多选/判断题型时抽不到对应题（属正常）。
- 试卷身份：`topic_id`（如 `zk2023_bj_math`/`qm2027_hd_moni_math`）+ `topic_name`；题目 id = `<topic_id>_q<两位题号>`。
- `listPapers({subject, origin, region, year})` 按 topic_id 去重汇总试卷列表（含每卷题数），供 setup 页试卷 picker。
- `drawQuestions` 新增 `topicIds / origins / regions / years` 过滤；按试卷模式传 `topicIds` 且 grade='all'（试卷自带 grade=9/12，忽略年级筛选），来源强制 `bank.EXAM_SOURCES`。
- 真实抽题验证：zk2023 中考数学 28 题、真题+北京+单选 16 题、区模拟+海淀 10 题、重点高中题 3 题。

### 3.4 全量导入历史（勿重复踩坑）
REST 直连路径 `{endpoint}/.cloud/database/rest/v1/<表>`，鉴权头 `x-wb-webapp-access-key`。
anon 写入要过**两道门**：CREATE POLICY + GRANT，缺一即 42501；导完 DROP policy + REVOKE 收紧。
本地 Node 脚本分批 POST（merge-duplicates）：16413 题 8 秒导完，不流经模型上下文。

---

## 4. GitHub 推送方式（凭据加密）

仓库 `jikhotel/daydayup`（main）。token 用 Kronos 项目的加密凭据库读取：
`python3 /Users/ccb/WorkBuddy/kronos-1.10/tools/get_secret.py get github_token`

⚠️ 平台内置 GitHub connector 是只读的（push 返回 403）；唯一可行通道：**清代理 + URL 内嵌 token + 禁 credential helper**。

```bash
cd /Users/ccb/WorkBuddy/daydayup
TOKEN=$(python3 /Users/ccb/WorkBuddy/kronos-1.10/tools/get_secret.py get github_token)
env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy -u ALL_PROXY -u all_proxy \
  git -c http.version=HTTP/1.1 -c credential.helper= \
  push "https://x-access-token:${TOKEN}@github.com/jikhotel/daydayup.git" main
```

---

## 5. 预览与发布

1. sites skill：`sites_deploy(directory=/Users/ccb/WorkBuddy/daydayup, applicationId=wbapp_UpqjqB4h7FM0hgMavsaNw8)` → 预览面板。
2. 正式发布：用户在预览面板点「分享」走发布流程（发布校验器要求**跨包引用必须相对路径**，见 §6.1）。
3. 小程序账号主体名 dolordoradoex 之类改名：在 mp 平台设置里改，非代码问题。

---

## 6. 踩坑记录（重要）

1. **发布校验器不支持 `/` 绝对路径 require**：跨包引用必须算清相对层数（分包页
   `packages/<pkg>/pages/x/` → 主包 utils 需 `../../../../utils/...`）。本项目当前无分包，
   统一 `../../utils/...`；若将来加分包，import 页要写相对层数。
2. **navigateTo 跳 tabBar 页静默失败**：跨 tab 传参只能 `switchTab` + `globalData`。
   tab 页间传参同样如此（如 home → setup 用 navigateTo 可行，因 setup 非 tab 页）。
3. **42501 anon 写库**：policy 与 grant 两道门缺一不可（§3.4）。
4. **LLM 流式**：`messages[0] 必须 system`；模型经 `cloud.llm.models.list()` 动态选
   （auto → 含 flash → 第一个可用）；`response_format: {type:'json_object'}`。
   模型输出可能带 ```json 围栏，`extractJson` 已兜底。
5. **PDF 方案（v0.2.7 起，逐页排版）**：`layoutPaged` 先把内容拆成「整题块 /
   整行块」，贪心分到 A4 页，放不下就整块移到下一页；**页面边界只落在块之间**，
   一行文字绝不会跨页。`renderPagedJpegs` 每页独立重设 canvas（A4 逻辑 794×1122）
   绘制页眉/内容/页码 → `canvasToTempFilePath`（无裁剪）→ JPEG → `buildPdf(每页一张图)`
   → `wx.openDocument`。答案区强制另起一页。
   ⚠️ v0.2.6 的「长图 + PDF 视口平移」虽能生成 PDF，但页边界按像素切会把一行字截成
   两半，已弃用（函数保留）。
   ⚠️ 旧方案 `exportPageJpegs`（多页 x/y 裁剪）在真机必失败：2d canvas 的
   canvasToTempFilePath 裁剪坐标与离屏 CSS 尺寸不一致；语文应用的"长图能存、PDF 失败"
   也是同一根因。旧函数保留但不再使用。
   ⚠️ 离屏 canvas 的 CSS 尺寸必须用逻辑尺寸（A4_W × totalH），与 drawing buffer
   （A4_W*dpr × totalH*dpr）严格成 dpr 比例，否则导出区域错位。
   ⚠️ 无字体依赖（DCTDecode 直嵌 JPEG）。
   ⚠️ **真机踩坑（v0.2.1 修复）**：
   a. `fs.readFile` 返回的是 **ArrayBuffer**，必须 `new Uint8Array(r.data)` 包一层再进
      `buildPdf`——`TypedArray.set()` 不接受 ArrayBuffer，真机抛 `offset is out of bounds`
      （本地 Node 测试用 Buffer 复现不出来，Buffer 是 Uint8Array 子类）。
   b. `fs.readFile` 返回 ArrayBuffer，任何进 PDF 组装器的图片字节必须
      `new Uint8Array(r.data)`（Node 测试用 Buffer 复现不出真机问题）。
   c. 失败必须弹窗（errorMsg 卡片用户看不到，会误以为「按钮没效果」），
      弹窗文案含 errMsg；makePdf 各步骤有 console.log('[paper]') 打点。
   d. 排查方法论：对已验证链路"修了两次还失败"时，别再微调参数——换掉
      失败机制本身（本次：从"裁剪导出 N 张"换成"一张长图 + PDF 视口分页"）。
6. **grade 语义**：1-6 小学 / 7-9 初中 / 10-12 高中（已 group by 验证）。
7. **WXML 不支持复杂表达式/动态 bindtap**：绑定方法名必须静态存在于 js（`output/test-static.js` 会查）。
8. **AI 题回写幂等**：`ai_` + djb2(subject|stem) 确定性 id + upsert ignoreDuplicates。
9. **AI 积累题可见性（v0.2.4 修）**：saveGeneratedToBank 写 grade=null，任何 grade 过滤
   （gte/lte/in）都会把它们全部排除——drawQuestions 在「全部」年级时**不下发 grade 过滤**，
   countBySubject/listTopics 完全不过滤 grade。
10. **题型映射含 AI 行（v0.2.4 修）**：回写行 type 是 multi/judge 原值，appTypesToBankTypes
   必须映射 multi→multi、judge→judge，否则选多选/判断永远抽不到 AI 积累的题。
11. **quiz 输入光标（v0.2.4 修）**：textarea/input 每次 keying 都 setData 整个题目列表会
   光标跳动——onBlankInput 只更新圆点 answered，切题时再 _refreshView 同步输入值。
12. **只勾 AI 出题（v0.2.4 修）**：setup 只勾 AI 时不能再调 drawQuestions（空 sources 会
   回退成抽全部来源的题库题，AI 被跳过）。
13. **真题 source 拼写（v0.2.11 订正）**：真实数据 `source='zhenti'`、`origin='zhenti'`
   （都不带 g）。v0.2.9~v0.2.10 误记为 `source='zhengti'`（带 g）并用它查库，导致
   8 套真题卷全部 0 命中、用户看到「真题下年份/试卷不可选」。教训：来源 key 必须
   用真实 SQL group by 得到的 source 值，**别信文档里的拼写**；旧误写由
   `SOURCE_ALIASES={zhengti:'zhenti'}` 兜底。新题库接入第一步永远是 SQL 实测。
14. **按试卷抽题的 grade 陷阱（v0.2.9 修）**：扫描题 grade 只有 9/12（中考/高考），
   若沿用 setup 选定年级（如高一=10）做 gte/lte 过滤会全部落空。按试卷模式强制
   `grade='all'`（不下发 grade 过滤），因为试卷本身已限定年级范围。

---

## 7. 测试

| 文件 | 覆盖 |
|---|---|
| `output/test-auth.js` | 6 项：已有会话复用保用户信息 / wx.login 静默换会话带 appid / getSession 报错也静默 / 静默失败匿名进入 / resetSession 重登 |
| `output/test-exam-papers.js` | 9 项：来源注册（真题 key=zhenti 不带 g）/ listPapers 去重与 origin·region·year 过滤 / drawQuestions 按试卷 topicIds 抽题 / 历史误写 zhengti→zhenti 归一 / 溯源过滤下发 / setup 类别+年份定位 / 默认真题可选年份试卷（回归「不能选」）/ 整卷不触发 AI |

（其余测试见下表）

| 文件 | 覆盖 |
|---|---|
| `output/test-static.js` | JSON 合法性 / 7 页四件套完整 / JS 语法 / wxml 绑定↔js 方法一致 / require 路径存在 |
| `output/test-daydayup.js` | 19 项：题型映射 / drawQuestions（含 grade 与 AI 可见性）/ toAppQuestion / AI 回写幂等 / 判分 / LLM JSON / setup.buildPaper |
| `output/test-pdf-pipeline.js` | 3 项：长图→多页 PDF 结构（Count/xref/cm 平移）/ 真机 wx stub 下 buildPaperJpeg 无裁剪导出 + ArrayBuffer 包装 + 真实尺寸 |
| `output/test-pagination.js` | 3 项：多题分页且每页块高≤可用高度 / 答案区另起页 / 每页独立 canvas、无裁剪导出、所有文字坐标在页内（一行不跨页）+ PDF 页数一致 |

mock 方式：require.cache 注入 fake cloud；`global.Page/wx/getApp` stub。

---

## 8. 状态快照（2026-12-06 · v0.2.11）

- 代码：7 页 + 6 utils 全部就位；静态校验 + 6 个测试脚本（19+9+3+3+6 项 + 静态）全过。
- 题库：云端 `question_bank` = 16413 原始题 + 244 扫描试卷题（真题132/区模拟107/
  重点高中5），扫描题按 28 套试卷（topic_id）组织，可用 origin/region/year 多维筛选。
- 出题：setup 两种模式——「按整套试卷」= 单卡连贯三选「试卷类型（真题/区模拟/校级，
  默认真题）→ 年份 → 试卷」→ 整卷原題全出（无题量/题型选项，不触发 AI），真题 source
  拼写已订正为 `zhenti`（8 套卷可正常列出）；「按来源条件」= 地区/年份/题量/题型 +
  来源多选（已移除市模拟），题库不足可勾 AI 补足并回写题库。
- 未验证：真机答题/打印/登录流程（沙盒无法真机跑）；发布需用户在预览面板点「分享」。
- 本机 `cn-math-taxonomy` 静态服务在 8000 端口（后台 task Dy7reW），如不需可停。
