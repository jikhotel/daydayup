const bank = require('../../utils/bank');
const ai = require('../../utils/ai');
const store = require('../../utils/store');

const TYPE_OPTIONS = [
    { key: 'single', name: '单选题', checked: true },
    { key: 'multi', name: '多选题', checked: false },
    { key: 'judge', name: '判断题', checked: false },
    { key: 'blank', name: '填空题', checked: false },
    { key: 'solve', name: '解答题', checked: false },
];

// 来源 chips：与 question_bank.source 实际取值对应（真题 source=origin='zhenti'，不带 g）。
// 北京无市级模拟题，故不注册 shimoni。
const SOURCE_OPTIONS = [
    { key: 'taxonomy', name: '原始题库', checked: true },
    { key: 'zhenti', name: '真题', checked: false },
    { key: 'qumoni', name: '北京区模拟', checked: false },
    { key: 'xuexiao', name: '重点高中题', checked: false },
    { key: 'ai', name: 'AI 生成', checked: false },
];

const PAPER_MODES = [
    { key: 'source', name: '按来源条件' },
    { key: 'paper', name: '按整套试卷' },
];

// 试卷类别（对应 origin）：真题 / 区模拟 / 校级。北京无市模拟。
const PAPER_CATEGORIES = bank.ORIGINS.map((o) => ({ key: o.key, name: o.name }));

Page({
    data: {
        authState: 'checking',
        subject: '',
        subjectName: '',
        topics: [],
        topicIndex: 0,
        grades: bank.GRADES.map((g) => g.name),
        gradeIndex: bank.GRADES.length - 1,     // 默认全部
        publishers: bank.PUBLISHERS,
        publisherIndex: 0,      // 默认人教版
        questionCount: 10,
        typeOptions: TYPE_OPTIONS,
        sourceOptions: SOURCE_OPTIONS,
        paperModes: PAPER_MODES,
        paperMode: 'source',                 // 'source'=按来源条件 / 'paper'=按整套试卷
        paperCategories: PAPER_CATEGORIES,
        paperCategoryIndex: 0,               // 默认「真题」（数据最全，进入即可选年份/试卷）
        papers: [],                          // 当前类别+年份过滤后的试卷（第 0 项为「全部试卷」占位）
        paperLabels: [],                     // picker 显示文本
        paperIndex: 0,
        paperYearOptions: ['全部年份'],
        paperYearIndex: 0,
        regionOptions: ['全部地区'].concat(bank.REGIONS),
        regionIndex: 0,
        yearOptions: ['全部年份'],
        yearIndex: 0,
        aiChecked: false,                    // 来源 chips 中 AI 是否勾选
        prompt: '',
        generating: false,
        errorMsg: '',
    },

    onLoad(options) {
        this.setData({
            subject: options.subject || 'math',
            subjectName: options.name ? decodeURIComponent(options.name) : '数学',
        });
        wx.setNavigationBarTitle({ title: this.data.subjectName + ' · 出题' });
    },

    onShow() { this.restore(); },

    async restore() {
        this.setData({ authState: 'checking', errorMsg: '' });
        const result = await getApp().ensureSession();
        // 无登录页：静默登录失败（匿名）也直接进入程序
        const session = result && result.data;
        this.setData({ authState: 'signed-in' });
        if (!session) console.warn('[auth] 匿名模式进入（数据读写可能受限）');
        await Promise.all([this.loadTopics(), this.loadPapers()]);
    },

    // 知识点列表（题库 topic_name 去重）。
    async loadTopics() {
        const res = await bank.listTopics(this.data.subject);
        const topics = ['全部知识点'].concat(res.error ? [] : (res.data || []));
        this.setData({ topics });
    },

    // 扫描试卷列表（真题/区模拟/重点高中题等），按学科加载并存全量，供类别+年份过滤。
    async loadPapers() {
        const res = await bank.listPapers({ subject: this.data.subject });
        this._allPapers = res.error ? [] : (res.data || []);
        this.applyPaperFilter();
    },

    // 按当前类别 + 年份过滤试卷，生成 picker 数据。
    applyPaperFilter() {
        const cat = this.data.paperCategories[this.data.paperCategoryIndex];
        const yearSel = this.data.paperYearOptions[this.data.paperYearIndex];
        let pool = (this._allPapers || []).filter((p) => p.origin === cat.key);
        const yearValues = Array.from(new Set(pool.map((p) => p.year).filter(Boolean))).sort((a, b) => b - a);
        const paperYearOptions = ['全部年份'].concat(yearValues.map(String));
        if (yearSel && yearSel !== '全部年份') {
            pool = pool.filter((p) => String(p.year) === yearSel);
        }
        const placeholder = { topicId: '', topicName: '全部试卷', origin: '', region: '', semester: '', year: null, count: 0 };
        this.setData({
            papers: [placeholder].concat(pool),
            paperLabels: [placeholder.topicName].concat(pool.map((p) => p.topicName + '（' + p.count + '题）')),
            paperYearOptions,
            paperIndex: 0,
        });
    },

    onTopicChange(e) { this.setData({ topicIndex: Number(e.detail.value) }); },
    onGradeChange(e) { this.setData({ gradeIndex: Number(e.detail.value) }); },
    onPublisherChange(e) { this.setData({ publisherIndex: Number(e.detail.value) }); },
    onCountChange(e) { this.setData({ questionCount: Number(e.detail.value) }); },
    onPaperChange(e) { this.setData({ paperIndex: Number(e.detail.value) }); },
    onRegionChange(e) { this.setData({ regionIndex: Number(e.detail.value) }); },
    onYearChange(e) { this.setData({ yearIndex: Number(e.detail.value) }); },
    onPaperModeChange(e) { this.setData({ paperMode: e.currentTarget.dataset.mode }); },
    onPaperCategoryChange(e) {
        this.setData({ paperCategoryIndex: Number(e.currentTarget.dataset.index), paperYearIndex: 0, paperIndex: 0 },
            () => this.applyPaperFilter());
    },
    onPaperYearChange(e) {
        this.setData({ paperYearIndex: Number(e.detail.value), paperIndex: 0 }, () => this.applyPaperFilter());
    },

    countMinus() { this.setData({ questionCount: Math.max(5, this.data.questionCount - 5) }); },
    countPlus() { this.setData({ questionCount: Math.min(40, this.data.questionCount + 5) }); },

    toggleType(e) {
        const key = e.currentTarget.dataset.key;
        this.setData({
            typeOptions: this.data.typeOptions.map((o) => o.key === key ? Object.assign({}, o, { checked: !o.checked }) : o),
        });
    },
    toggleSource(e) {
        const key = e.currentTarget.dataset.key;
        const sourceOptions = this.data.sourceOptions.map((o) => o.key === key ? Object.assign({}, o, { checked: !o.checked }) : o);
        this.setData({
            sourceOptions,
            aiChecked: sourceOptions.some((o) => o.key === 'ai' && o.checked),
        });
    },
    onPromptInput(e) { this.setData({ prompt: e.detail.value }); },
    useSample() {
        this.setData({ prompt: '人教版' + this.data.gradeName() + '同步练习，侧重基础与易错点，解析要详细' });
    },

    gradeName() {
        const name = this.data.grades[this.data.gradeIndex] || '中学';
        return name.indexOf('全部') === 0 ? '中学' : name;   // 「全部」在示例 prompt 里说「中学」
    },

    // 组卷：题库优先，AI 补足。支持「按来源条件」与「按整套试卷」两种模式。
    async buildPaper() {
        const subjectName = this.data.subjectName;
        const byPaper = this.data.paperMode === 'paper';
        const types = this.data.typeOptions.filter((o) => o.checked).map((o) => o.key);
        const sources = this.data.sourceOptions.filter((o) => o.checked).map((o) => o.key);
        // 整套试卷是原题整卷，不做 AI 补足；AI 只在「按来源条件」模式生效。
        const useAI = !byPaper && sources.indexOf('ai') >= 0;
        if (!byPaper && types.length === 0) throw new Error('请至少选择一种题型');
        if (!byPaper && sources.length === 0) throw new Error('请至少选择一个题目来源');
        if (useAI && !this.data.prompt.trim()) throw new Error('勾选了 AI 生成，请写一句话描述出题要求');

        const count = this.data.questionCount;
        const grade = bank.GRADES[this.data.gradeIndex];
        const publisher = bank.PUBLISHERS[this.data.publisherIndex];
        const topic = this.data.topics[this.data.topicIndex];

        let paperName = '';
        let selectedPaper = null;
        if (byPaper) {
            selectedPaper = this.data.papers[this.data.paperIndex];
            if (!selectedPaper || !selectedPaper.topicId) throw new Error('请选择一个具体试卷（不要选「全部试卷」）');
            paperName = selectedPaper.topicName;
        }
        const textbook = byPaper
            ? paperName
            : (publisher === '自定义' ? '自定义教材' : publisher) + '·' + subjectName + '·' + grade.name;

        let bankQuestions = [];
        if (byPaper) {
            // 整套试卷：出该卷全部原题，不选题型/题量/年级/来源，按 topicId 精确抽。
            const drawRes = await bank.drawQuestions({
                subject: this.data.subject,
                grade: 'all',                       // 试卷自带 grade（9/12），忽略年级筛选
                topics: [],
                types: [],                          // 空 → 不过滤题型（choice/numeric/short 全出）
                sources: bank.EXAM_SOURCES,         // 强制扫描试卷来源
                topicIds: [selectedPaper.topicId],
                count: Math.max(1, selectedPaper.count || 40),
            });
            if (drawRes.error) throw new Error(drawRes.error.message || '整卷抽题失败');
            bankQuestions = drawRes.data || [];
        } else {
            const bankSources = sources.filter((s) => s !== 'ai');
            // 只勾 AI 时不再抽题库（空 sources 会回退抽全部来源的题库题）
            if (bankSources.length > 0) {
                const drawCfg = {
                    subject: this.data.subject,
                    grade: grade.key,
                    topics: topic && topic !== '全部知识点' ? [topic] : [],
                    types,
                    sources: bankSources,
                    count,
                };
                const region = this.data.regionOptions[this.data.regionIndex];
                const year = this.data.yearOptions[this.data.yearIndex];
                if (region && region !== '全部地区') drawCfg.regions = [region];
                if (year && year !== '全部年份') drawCfg.years = [year];
                const drawRes = await bank.drawQuestions(drawCfg);
                if (drawRes.error) throw new Error(drawRes.error.message || '题库抽题失败');
                bankQuestions = drawRes.data || [];
            }
        }

        let aiQuestions = [];
        const aiCount = count - bankQuestions.length;
        if (aiCount > 0 && useAI) {
            const topicText = topic && topic !== '全部知识点' ? ('知识点范围：' + topic + '。') : '';
            const paperText = paperName ? ('试卷范围：' + paperName + '。') : '';
            aiQuestions = await ai.generateByConfig({
                subject: subjectName,
                textbook,
                types,
                questionCount: aiCount,
                prompt: paperText + topicText + this.data.prompt.trim(),
            });
        }

        const questions = bankQuestions.concat(aiQuestions);
        if (questions.length === 0) {
            throw new Error(byPaper
                ? '该试卷暂无可用题目：请换一套试卷'
                : '该条件下没有可用题目：换宽范围/换题型，或勾选「AI 生成」');
        }
        const sourceLabel = byPaper ? ('试卷《' + paperName + '》') : '';
        return {
            questions,
            aiQuestions,
            usedBank: bankQuestions.length > 0,
            usedAI: aiQuestions.length > 0,
            subject: subjectName,
            textbook,
            paperName,
            sourceLabel,
        };
    },

    async startQuiz() {
        if (this.data.generating) return;
        this.setData({ generating: true, errorMsg: '' });
        wx.showLoading({ title: '组卷中…', mask: true });
        try {
            const paper = await this.buildPaper();
            const sessionRes = await store.createSession({
                subject: paper.subject,
                textbook: paper.textbook,
                questionType: Array.from(new Set(paper.questions.map((q) => q.type))).join(','),
                questionCount: paper.questions.length,
                prompt: (paper.sourceLabel || (paper.usedBank ? '题库' : ''))
                    + (paper.usedBank && paper.usedAI ? '+' : '')
                    + (paper.usedAI ? 'AI' : '') + ' 组卷'
                    + (this.data.prompt ? '：' + this.data.prompt.trim() : ''),
                source: paper.usedBank ? 'bank' : 'generate',
            });
            if (sessionRes.error || !sessionRes.data) throw new Error((sessionRes.error && sessionRes.error.message) || '创建答题失败');
            const sessionId = sessionRes.data.id;
            const qRes = await store.createQuestions(sessionId, paper.questions, { subject: paper.subject, textbook: paper.textbook });
            if (qRes.error) throw new Error(qRes.error.message || '保存题目失败');

            // AI 题回写题库（source='ai'），不阻塞答题
            if (paper.aiQuestions.length > 0) bank.saveGeneratedToBank(this.data.subject, paper.aiQuestions);

            wx.hideLoading();
            this.setData({ generating: false });
            wx.navigateTo({ url: '/pages/quiz/quiz?sessionId=' + sessionId + '&source=' + (paper.usedBank ? 'bank' : 'generate') });
        } catch (err) {
            wx.hideLoading();
            this.setData({ generating: false, errorMsg: err && err.message ? err.message : '出题失败，请重试' });
        }
    },

    async makePaper() {
        if (this.data.generating) return;
        this.setData({ generating: true, errorMsg: '' });
        wx.showLoading({ title: '组卷中…', mask: true });
        try {
            const paper = await this.buildPaper();
            const app = getApp();
            app.globalData.pendingPaper = {
                questions: paper.questions,
                subject: paper.subject,
                textbook: paper.textbook,
            };
            wx.hideLoading();
            this.setData({ generating: false });
            wx.navigateTo({ url: '/pages/paper/paper?from=setup' });
        } catch (err) {
            wx.hideLoading();
            this.setData({ generating: false, errorMsg: err && err.message ? err.message : '组卷失败，请重试' });
        }
    },
});
