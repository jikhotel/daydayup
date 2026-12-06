// 云端统一题库（question_bank）：学科定义、按范围/题型/来源抽题、AI 题回写。
// 题库数据源 cn-math-taxonomy（16413 题，grade: 7-9=初中 10-12=高中）。
const { cloud } = require('./cloud');

// 内置 9 科（无"科学"——小学综合科不在需求内）。
const SUBJECTS = [
    { code: 'math', name: '数学', icon: '🧮', color: '#3a7afe' },
    { code: 'chinese', name: '语文', icon: '📖', color: '#eb5757' },
    { code: 'english', name: '英语', icon: '🔤', color: '#22b07d' },
    { code: 'physics', name: '物理', icon: '🔭', color: '#9b51e0' },
    { code: 'chemistry', name: '化学', icon: '🧪', color: '#00b8d4' },
    { code: 'biology', name: '生物', icon: '🌱', color: '#27ae60' },
    { code: 'geography', name: '地理', icon: '🌍', color: '#f2994a' },
    { code: 'history', name: '历史', icon: '🏛️', color: '#b9770e' },
    { code: 'politics', name: '政治', icon: '⚖️', color: '#5d6d7e' },
];

// 年级（题库 grade 字段语义：7-9=初一~初三，10-12=高一~高三）。逐级可选 + 全部。
const GRADES = [
    { key: 'g7', name: '初一', min: 7, max: 7 },
    { key: 'g8', name: '初二', min: 8, max: 8 },
    { key: 'g9', name: '初三', min: 9, max: 9 },
    { key: 'g10', name: '高一', min: 10, max: 10 },
    { key: 'g11', name: '高二', min: 11, max: 11 },
    { key: 'g12', name: '高三', min: 12, max: 12 },
    { key: 'all', name: '全部（初一~高三）', min: 7, max: 12 },
];
const GRADE_ALL = GRADES[GRADES.length - 1];

// 教材版本（题库无版本字段，版本用于 AI 出题语境与试卷页眉）。
const PUBLISHERS = ['人教版', '北师大版', '苏教版', '外研版', '译林版', '自定义'];

// 来源约定（对应 question_bank.source 实际取值）：
// taxonomy=原始题库；zhengti=真题（注意 source='zhengti' 而 origin='zhenti'）；
// qumoni=北京区模拟；xuexiao=重点高中题；shimoni=市模拟（当前无数据）；ai=AI 生成积累。
const SOURCES = [
    { key: 'taxonomy', name: '原始题库', desc: 'cn-math-taxonomy 各学科题库', origin: 'taxonomy' },
    { key: 'zhengti', name: '真题', desc: '北京高考/中考真题', origin: 'zhenti' },
    { key: 'qumoni', name: '北京区模拟', desc: '海淀/西城/东城等区模拟题', origin: 'qumoni' },
    { key: 'xuexiao', name: '重点高中题', desc: '重点中学月考/期中期末', origin: 'xuexiao' },
    { key: 'shimoni', name: '市模拟', desc: '北京市级模拟题（暂无数据）', origin: 'shimoni' },
    { key: 'ai', name: 'AI 生成', desc: '出题时 AI 生成并自动积累', origin: 'ai' },
];

// 扫描试卷来源（非 taxonomy/ai），用于试卷列表查询与「按试卷出题」。
const EXAM_SOURCES = ['zhengti', 'qumoni', 'xuexiao', 'shimoni'];

// origin 维度（语义统一，真题为 'zhenti'），供来源条件筛选使用。
const ORIGINS = [
    { key: 'zhenti', name: '真题', source: 'zhengti' },
    { key: 'qumoni', name: '北京区模拟', source: 'qumoni' },
    { key: 'xuexiao', name: '重点高中题', source: 'xuexiao' },
    { key: 'shimoni', name: '市模拟', source: 'shimoni' },
];

// 地区（来自 question_bank 真实数据统计）。
const REGIONS = ['北京', '海淀', '西城', '东城', '朝阳', '丰台', '昌平', '通州', '房山'];

// source 别名兼容：origin 拼写 'zhenti' -> source 实际值 'zhengti'。
const SOURCE_ALIASES = { zhenti: 'zhengti' };

function safely(executor) {
    return Promise.resolve()
        .then(executor)
        .then((result) => ({ data: result && result.data !== undefined ? result.data : null, error: result && result.error ? result.error : null }))
        .catch((error) => ({ data: null, error: { code: 'CLIENT_EXCEPTION', message: error && error.message ? error.message : '' } }));
}

function parseList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

// 题库行 -> 应用答题格式（choice→single、numeric→blank、short→solve 解答题）。
function toAppQuestion(row) {
    const choices = parseList(row.choices);
    let type = row.type;
    if (type === 'choice') type = 'single';
    if (type === 'numeric') type = 'blank';
    if (type === 'short') type = 'solve';
    return {
        type,
        stem: row.prompt,
        options: choices.map((c) => (c && c.text !== undefined ? String(c.text) : String(c))),
        answer: String(row.answer || ''),
        accepts: parseList(row.accepts),
        knowledgePoint: row.knowledge_point || row.topic_name || '',
        analysis: row.explanation || '',
        subject: row.subject,
        bankId: row.id,
        source: row.source,
        poem: row.topic_name || '',
        // 试卷溯源字段（扫描试卷题才有值；taxonomy/ai 通常为空）
        topicId: row.topic_id || '',
        topicName: row.topic_name || '',
        origin: row.origin || '',
        region: row.region || '',
        semester: row.semester || '',
        year: row.year || null,
        difficulty: row.difficulty || '',
    };
}

function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
}

// 应用题型 -> 题库题型：single→choice，multi→multi（AI 积累行），judge→judge（AI 积累行），
// blank→numeric，solve→short。
function appTypesToBankTypes(types) {
    const set = new Set();
    (types || []).forEach((t) => {
        if (t === 'single') set.add('choice');
        if (t === 'multi') set.add('multi');
        if (t === 'judge') set.add('judge');
        if (t === 'blank') set.add('numeric');
        if (t === 'solve') set.add('short');
    });
    return Array.from(set);
}
const ALL_BANK_TYPES = ['choice', 'multi', 'judge', 'numeric', 'short'];

// 某学科云端题量（不过滤 grade：包含 AI 积累的 grade=null 题）。
function countBySubject(code) {
    return safely(async () => {
        const res = await cloud.database.from('question_bank')
            .select('subject', { count: 'exact', head: true })
            .eq('subject', code);
        return { data: { total: (res && res.count) || 0 }, error: null };
    });
}

// 某学科知识点列表（topic_name 去重，用于出题范围选择；不过滤 grade 以含 AI 积累题）。
function listTopics(code) {
    return safely(async () => {
        const res = await cloud.database.from('question_bank')
            .select('topic_name')
            .eq('subject', code)
            .limit(1000);
        if (res.error) throw res.error;
        const seen = {};
        const topics = [];
        (res.data || []).forEach((r) => {
            const t = r.topic_name || '';
            if (t && !seen[t]) { seen[t] = true; topics.push(t); }
        });
        return { data: topics.sort(), error: null };
    });
}

// 扫描试卷列表：按学科 + 可选 origin/region/year 过滤，按 topic_id 去重汇总。
// 返回 [{ topicId, topicName, origin, region, semester, year, count, sources }]。
function listPapers(config) {
    const cfg = config || {};
    return safely(async () => {
        let query = cloud.database.from('question_bank')
            .select('id, source, subject, topic_id, topic_name, origin, region, semester, year')
            .eq('subject', cfg.subject)
            .in('source', EXAM_SOURCES);
        if (cfg.origin) query = query.eq('origin', cfg.origin);
        if (cfg.region) query = query.eq('region', cfg.region);
        if (cfg.year) query = query.eq('year', Number(cfg.year));
        const res = await query.limit(1000);
        if (res.error) throw res.error;
        const map = {};
        (res.data || []).forEach((r) => {
            const tid = r.topic_id || '';
            if (!tid) return;
            if (!map[tid]) {
                map[tid] = {
                    topicId: tid,
                    topicName: r.topic_name || tid,
                    origin: r.origin || '',
                    region: r.region || '',
                    semester: r.semester || '',
                    year: r.year || null,
                    count: 0,
                    sources: {},
                };
            }
            map[tid].count += 1;
            map[tid].sources[r.source] = (map[tid].sources[r.source] || 0) + 1;
        });
        const papers = Object.keys(map).map((k) => map[k]);
        papers.sort((a, b) => (b.year || 0) - (a.year || 0) || String(a.topicName).localeCompare(String(b.topicName)));
        return { data: papers, error: null };
    });
}

// 抽题：subject + 年级区间 + 知识点范围（可多选）+ 来源（可多选）+ 题型
// + 按试卷 topicId / origin / region / year 溯源过滤（扫描试卷题）。
function drawQuestions(config) {
    const cfg = config || {};
    const subject = cfg.subject;
    // 来源做别名归一：'zhenti'(origin 拼写) -> 'zhengti'(source 实际值)
    const rawSources = Array.isArray(cfg.sources) && cfg.sources.length > 0 ? cfg.sources : SOURCES.map((s) => s.key);
    const sources = rawSources.map((s) => SOURCE_ALIASES[s] || s);
    const count = Math.max(1, Math.min(40, Number(cfg.count) || 10));
    const grade = GRADES.find((g) => g.key === cfg.grade) || GRADE_ALL;
    const topics = Array.isArray(cfg.topics) ? cfg.topics.filter(Boolean) : [];
    const bankTypes = appTypesToBankTypes(cfg.types);
    const topicIds = Array.isArray(cfg.topicIds) ? cfg.topicIds.filter(Boolean) : [];
    const origins = Array.isArray(cfg.origins) ? cfg.origins.filter(Boolean) : [];
    const regions = Array.isArray(cfg.regions) ? cfg.regions.filter(Boolean) : [];
    const years = Array.isArray(cfg.years) ? cfg.years.filter((y) => y !== '' && y != null).map(Number) : [];
    return safely(async () => {
        let query = cloud.database.from('question_bank')
            .select('id, source, subject, topic_id, topic_name, type, difficulty, prompt, choices, answer, accepts, explanation, knowledge_point, origin, region, semester, year')
            .eq('subject', subject)
            .in('source', sources)
            .in('type', bankTypes.length > 0 ? bankTypes : ALL_BANK_TYPES);
        // 「全部」年级不过滤 grade：AI 回写的题 grade 为 null，过滤会把它们全部排除
        if (grade.key !== 'all') {
            query = query.gte('grade', grade.min).lte('grade', grade.max);
        }
        if (topics.length > 0) query = query.in('topic_name', topics);
        if (topicIds.length > 0) query = query.in('topic_id', topicIds);
        if (origins.length > 0) query = query.in('origin', origins);
        if (regions.length > 0) query = query.in('region', regions);
        if (years.length > 0) query = query.in('year', years);
        const res = await query.limit(300);
        if (res.error) throw res.error;
        const pool = shuffle(res.data || []).slice(0, count);
        return { data: pool.map(toAppQuestion), error: null };
    });
}

// djb2 哈希：AI 题确定性 id 去重。
function hashId(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) {
        h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
}

// AI 生成的题回写题库（source='ai'，幂等去重）。
function saveGeneratedToBank(subject, questions) {
    const rows = (questions || []).map((q) => ({
        id: 'ai_' + hashId(subject + '|' + q.stem),
        source: 'ai',
        subject,
        topic_id: '',
        topic_name: q.knowledgePoint || '',
        grade: null,
        type: q.type === 'single' ? 'choice'
            : (q.type === 'multi' ? 'multi'
                : (q.type === 'judge' ? 'judge'
                    : (q.type === 'solve' ? 'short' : 'numeric'))),
        difficulty: 'basic',
        prompt: q.stem,
        choices: Array.isArray(q.options) && q.options.length > 0
            ? JSON.stringify(q.options.map((text, i) => ({ key: ['A', 'B', 'C', 'D', 'E', 'F'][i] || String(i), text })))
            : '',
        answer: q.answer || '',
        accepts: Array.isArray(q.accepts) && q.accepts.length > 0 ? JSON.stringify(q.accepts) : '',
        explanation: q.analysis || '',
        knowledge_point: q.knowledgePoint || '',
    })).filter((r) => r.prompt);
    if (rows.length === 0) return Promise.resolve({ data: { saved: 0 }, error: null });
    return safely(async () => {
        const res = await cloud.database.from('question_bank')
            .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
        return { data: { saved: rows.length }, error: res ? res.error : null };
    });
}

module.exports = {
    SUBJECTS,
    GRADES,
    GRADE_ALL,
    PUBLISHERS,
    SOURCES,
    EXAM_SOURCES,
    ORIGINS,
    REGIONS,
    countBySubject,
    listTopics,
    listPapers,
    drawQuestions,
    appTypesToBankTypes,
    saveGeneratedToBank,
    toAppQuestion,
};
