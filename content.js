(function() {
    'use strict';

    // ==========================================
    // 1. 全局状态与性能缓存
    // ==========================================
    let currentLang = localStorage.getItem('ai_radar_lang') || 'zh';
    let userConfig = { themeColor: '#00FFFF', exportFormat: 'markdown', triggerKey: 'E' };
    
    // 交互与动画状态
    let isHovering = false; 
    let currentWheelIndex = -1;
    let isScanning = false;
    let updateRAF = null;
    let idleTimer = null;
    const GHOST_DELAY = 2500; // 闲置 2.5 秒进入幽灵模式

    // ⚡ 脏检查缓存变量 (性能优化的核心)
    let lastMsgCount = 0;
    let lastScrollHeight = 0;
    let lastWindowWidth = window.innerWidth;
    window.forceRadarUpdate = true; 

    const hostEl = document.createElement('div');
    hostEl.id = 'ai-radar-host';
    hostEl.style.cssText = 'all: initial; position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647; overflow: visible; pointer-events: none;';
    document.body.appendChild(hostEl);
    const shadow = hostEl.attachShadow({ mode: 'closed' });

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get(['radarThemeColor', 'exportFormat', 'triggerKey', 'radarLanguage'], (result) => {
            if (result.radarThemeColor) userConfig.themeColor = result.radarThemeColor;
            if (result.exportFormat) userConfig.exportFormat = result.exportFormat;
            if (result.triggerKey) userConfig.triggerKey = result.triggerKey;
            if (result.radarLanguage) {
                currentLang = result.radarLanguage;
                localStorage.setItem('ai_radar_lang', currentLang);
                if (typeof renderStaticUI === 'function') renderStaticUI();
            }
            hostEl.style.setProperty('--theme-color', userConfig.themeColor);
        });
    } else {
        hostEl.style.setProperty('--theme-color', userConfig.themeColor);
    }

    const siteConfigs = {
        gemini: { host: 'gemini.google.com', platformName: 'Gemini', allMessagesSelector: 'user-query, model-response', userQuerySelector: 'user-query', aiResponseSelector: 'model-response', extractText: (msg) => msg.textContent.trim().replace(/^you said[\s\n:]*/i, '').trim() },
        chatgpt: { host: 'chatgpt.com', platformName: 'ChatGPT', allMessagesSelector: '[data-message-author-role="user"], [data-message-author-role="assistant"]', userQuerySelector: '[data-message-author-role="user"]', aiResponseSelector: '[data-message-author-role="assistant"]', extractText: (msg) => msg.textContent.trim() }
    };

    const currentHost = window.location.hostname; let config = null;
    if (currentHost.includes(siteConfigs.gemini.host)) config = siteConfigs.gemini;
    else if (currentHost.includes(siteConfigs.chatgpt.host)) config = siteConfigs.chatgpt;
    if (!config) return;

    // ==========================================
    // 2. 国际化文案与指南
    // ==========================================
    const helpHtmlZh = `
        <div class="panel-title">✨ AI Radar 终极使用指南</div>
        <div class="panel-scroll-area">
            <div class="panel-section"><div class="panel-subtitle">1. 👁️ 基础：雷达轨道导航</div><div class="panel-desc">页面最右侧的垂直轨迹，浓缩了当前整个长篇对话。<br>• <span style="color:var(--theme-color, #00FFFF);font-weight:bold;">青色光点</span>：代表你的提问。<br>• <span style="color:#B464FF;font-weight:bold;">紫色区域</span>：代表 AI 的长篇回答。<br>• <strong>悬停透视</strong>：鼠标移到光点上预览大纲。<br>• <strong>左键空降</strong>：点击瞬间滚动定位！<br>• <strong>滚轮微操</strong>：悬停时滚动滚轮，可精准逐个选中光点。</div></div>
            <div class="panel-section"><div class="panel-subtitle">2. ⭐ 核心：零感萃取知识</div><div class="panel-desc">遇到精妙的回答不用再辛苦复制！<br>• <strong>右键点击</strong> 光点，它会变为 <strong style="color:#FFD700">★ 金星</strong>。<br>• 瞬间将 <strong>问题+AI原文</strong> 抓取存入本地。</div></div>
            <div class="panel-section"><div class="panel-subtitle">3. 🌌 管理：跨平台星海枢纽</div><div class="panel-desc">点击 <strong>[🌌 知识库]</strong> 打开全局中枢：<br>• <strong>📋 复制 / 📥 下载</strong>：导出为 Markdown。<br>• <strong>💎 写入 Obsidian</strong>：瞬间唤醒电脑里的 Obsidian，按 <code>Ctrl+V</code> 完美入库！<br>• <strong>🚀 传送</strong>：穿梭回原始网页。</div></div>
            <div class="panel-section"><div class="panel-subtitle">4. 🔍 高阶：检索与深度扫描</div><div class="panel-desc">• <strong>聚焦检索</strong>：输入关键词，精准狙击节点。<br>• <strong>↑ 深度扫描</strong>：如果找不到太久远的历史记录，点击强制展开所有被折叠的对话！</div></div>
        </div>
        <button id="radar-lang-toggle" class="panel-action-btn" style="margin-top:12px; color:#aaa; border-color:#555;">🌐 Switch to English</button>
    `;

    const helpHtmlEn = `
        <div class="panel-title">✨ AI Radar User Guide</div>
        <div class="panel-scroll-area">
            <div class="panel-section"><div class="panel-subtitle">1. 👁️ Navigation</div><div class="panel-desc">• <span style="color:var(--theme-color, #00FFFF);font-weight:bold;">Cyan Dots</span>: Your prompts.<br>• <span style="color:#B464FF;font-weight:bold;">Purple Zones</span>: AI's responses.<br>• <strong>Hover</strong> to preview. <strong>Left-Click</strong> to jump!<br>• <strong>Jog Dial</strong>: Use mouse wheel while hovering to iterate precisely.</div></div>
            <div class="panel-section"><div class="panel-subtitle">2. ⭐ Instant Extraction</div><div class="panel-desc">• <strong>Right-Click</strong> any dot to turn it into a <strong style="color:#FFD700">★ Golden Star</strong> to save the full Q&A into database!</div></div>
            <div class="panel-section"><div class="panel-subtitle">3. 🌌 Global Hub</div><div class="panel-desc">Click <strong>[🌌 Hub]</strong> above:<br>• <strong>📋 Copy / 📥 Download</strong>: Export as Markdown.<br>• <strong>💎 Obsidian</strong>: Wakes up Obsidian, press <code>Ctrl+V</code>!<br>• <strong>🚀 Jump</strong>: Teleport back to original URL.</div></div>
            <div class="panel-section"><div class="panel-subtitle">4. 🔍 Pro Features</div><div class="panel-desc">• <strong>Fuzzy Search</strong>: Find specific dots.<br>• <strong>↑ Deep Scan</strong>: Auto-scroll to reveal hidden history!</div></div>
        </div>
        <button id="radar-lang-toggle" class="panel-action-btn" style="margin-top:12px; color:#aaa; border-color:#555;">🌐 切换为中文</button>
    `;

    const i18n = {
        zh: {
            searchPlaceholder: '模糊检索...', scanBtn: '↑ 深度扫描', scanBtnLoading: '扫描中...', scanBtnDone: '✅ 扫描完毕',
            hubBtn: '🌌 知识库', fabTitle: 'AI Radar 终极指南',
            hubTitle: '🌌 跨域知识库 (Global Hub)', hubSearch: '检索你在所有平台打过的星标...', hubEmpty: '📭 知识库空空如也。在网页右侧雷达上右键点击，将高光时刻化为金星吧！',
            copy: '📋 复制', download: '📥 下载', obsidian: '💎 Obsidian', jump: '🚀 传送',
            toastCopy: '✅ 锚点内容已复制', toastJump: '🚀 已精准空降至历史锚点', toastUnrender: '⚠️ 目标尚未渲染，请尝试点击【↑ 深度扫描】', toastTrack: '🚀 正在启动追踪...', toastLock: '🎯 目标锁定！空降成功！', toastFolded: '⚠️ 历史过于久远，已放弃扫描', 
            toastDownload: '✅ 文件已开始下载', toastObsidian: '🚀 Obsidian 已唤醒！\n⚠️ 请点击【下方的空白区】后按 Ctrl+V 粘贴！', toastAutoScan: '⚠️ 目标潜藏较深，自动启动深度扫描...', toastAutoCache: '✨ 完美！缺失原文已自动捕捉存入知识库',
            helpPanel: helpHtmlZh
        },
        en: {
            searchPlaceholder: 'Fuzzy Search...', scanBtn: '↑ Deep Scan', scanBtnLoading: 'Scanning...', scanBtnDone: '✅ Scan complete',
            hubBtn: '🌌 Hub', fabTitle: 'AI Radar Guide',
            hubTitle: '🌌 Global Knowledge Hub', hubSearch: 'Search your starred items...', hubEmpty: '📭 Hub is empty. Right-click on radar dots to add stars!',
            copy: '📋 Copy', download: '📥 DL .md', obsidian: '💎 Obsidian', jump: '🚀 Jump',
            toastCopy: '✅ Content copied', toastJump: '🚀 Jumped to historical anchor', toastUnrender: '⚠️ Target not rendered, click [Deep Scan]', toastTrack: '🚀 Tracking...', toastLock: '🎯 Target locked!', toastFolded: '⚠️ History too deep, aborted.', 
            toastDownload: '✅ Downloading...', toastObsidian: '🚀 Obsidian opened!\n⚠️ Click BLANK AREA below then press Ctrl+V!', toastAutoScan: '⚠️ Searching deep history...', toastAutoCache: '✨ Missing text auto-cached.',
            helpPanel: helpHtmlEn
        }
    };
    function t(key) { return i18n[currentLang][key] || key; }

    // ==========================================
    // 3. 终极双擎容灾架构
    // ==========================================
    const STORAGE_KEY = 'ai_radar_global_hub'; let globalBookmarks = []; 
    
    function initStorage() {
        let webData = [];
        try { const localStr = localStorage.getItem(STORAGE_KEY); if (localStr) webData = JSON.parse(localStr); } catch(e) {}
        
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) { 
            chrome.storage.local.get([STORAGE_KEY], (result) => { 
                let chromeData = result[STORAGE_KEY] || [];
                if (chromeData.length >= webData.length) {
                    globalBookmarks = chromeData;
                    if (chromeData.length > 0) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(chromeData)); } catch(e){} }
                } else {
                    globalBookmarks = webData;
                    try { chrome.storage.local.set({ [STORAGE_KEY]: webData }); } catch(e){}
                }
                updateMarkers(); 
            }); 
        } else { 
            globalBookmarks = webData; updateMarkers(); 
        }
    }
    initStorage();

    const isBookmarked = (text) => globalBookmarks.some(b => b.text === text);

    function toggleBookmarkData(text, aiText = '') {
        if (!text) return; const existingIndex = globalBookmarks.findIndex(b => b.text === text);
        if (existingIndex > -1) { globalBookmarks.splice(existingIndex, 1); } 
        else { globalBookmarks.push({ id: 'bm_' + Date.now().toString(36), text: text, aiText: aiText, url: window.location.href, platform: config.platformName, timestamp: Date.now() }); }
        
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) { 
            try { chrome.storage.local.set({ [STORAGE_KEY]: globalBookmarks }); } catch(e) { showToast("⚠️ 插件后台已断开，请按 F5 刷新当前网页以保存！"); } 
        } 
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(globalBookmarks)); } catch(e) {}
        
        if(shadow.getElementById('gemini-radar-hub') && shadow.getElementById('gemini-radar-hub').classList.contains('show')) renderHubList();
    }

    // ==========================================
    // 4. 核心样式重构 (包含去滚动条、隐形桥梁、滚轮微操、幽灵模式)
    // ==========================================
    const toolbarRightPosition = config.platformName === 'ChatGPT' ? '120px' : '250px';
    const style = document.createElement('style');
    style.textContent = `
        * { box-sizing: border-box; }
        
        /* 🛠️ 全局清理难看的蓝色滚动条 */
        ::-webkit-scrollbar { width: 4px; height: 0px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(180, 100, 255, 0.3); border-radius: 2px; }

        #gemini-marker-track { position: fixed; top: 0; right: 12px; width: 24px; height: 100vh; pointer-events: auto; }
        #gemini-marker-track.is-syncing::before { content: '⚡ SYNCING...'; position: absolute; top: 12px; right: 28px; color: var(--theme-color, #00FFFF); font-size: 10px; font-weight: bold; letter-spacing: 1px; animation: pulse-text 1s infinite alternate; pointer-events: none; white-space: nowrap; font-family: monospace; }
        @keyframes pulse-text { from { opacity: 0.2; text-shadow: none; } to { opacity: 1; text-shadow: 0 0 8px rgba(0, 255, 255, 0.8); } }

        /* 🛠️ 幽灵模式 (Ghost Mode) 样式 */
        #gemini-marker-track.is-idle .gemini-marker-dot,
        #gemini-marker-track.is-idle .gemini-ai-zone { transition: opacity 1s ease, box-shadow 1s ease; }
        #gemini-marker-track.is-idle .gemini-marker-dot { opacity: 0.1 !important; box-shadow: none !important; }
        #gemini-marker-track.is-idle .gemini-ai-zone { opacity: 0.15 !important; }
        #gemini-marker-track.is-idle .gemini-marker-dot.is-bookmarked { opacity: 0.6 !important; box-shadow: 0 0 4px rgba(255, 215, 0, 0.3) !important; }

        .gemini-marker-dot { position: absolute; right: 4px; width: 16px; height: 4px; background-color: var(--theme-color, #00FFFF); border-radius: 4px; cursor: pointer; transform: translateY(-50%); box-shadow: 0 0 8px rgba(0,255,255,0.6); opacity: 0.5; transition: all 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275); z-index: 5; }
        
        /* 🛠️ 滚轮微操：is-virtual-focus */
        .gemini-marker-dot:hover, .gemini-marker-dot.is-virtual-focus { height: 16px; border-radius: 50%; opacity: 1; transform: translateY(-50%) scale(1.2); z-index: 100 !important; }
        .gemini-marker-dot.is-dimmed { opacity: 0.1 !important; transform: translateY(-50%) scale(0.6) !important; box-shadow: none !important; z-index: 1 !important; pointer-events: none; }
        .gemini-marker-dot.is-match { height: 16px; border-radius: 50%; background-color: #FF0055 !important; opacity: 1 !important; transform: translateY(-50%) scale(1.2); box-shadow: 0 0 16px rgba(255,0,85,1) !important; z-index: 10; }
        .gemini-marker-dot.is-bookmarked { height: 16px; border-radius: 50%; background-color: #FFD700 !important; opacity: 1 !important; box-shadow: 0 0 12px rgba(255, 215, 0, 0.9) !important; z-index: 50; }
        .gemini-marker-dot.is-bookmarked::after { content: '★'; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -46%); color: #333; font-size: 11px; }

        .gemini-ai-zone { position: absolute; right: 10px; width: 4px; background: rgba(180, 100, 255, 0.15); border-radius: 2px; cursor: pointer; z-index: 2; transition: all 0.2s ease; }
        .gemini-ai-zone:hover, .gemini-ai-zone.is-virtual-focus { background: rgba(180, 100, 255, 0.5); width: 8px; right: 8px; z-index: 99 !important; }
        .gemini-marker-dot.is-reading { background-color: #fff !important; opacity: 1 !important; transform: translateY(-50%) scale(1.5) !important; box-shadow: 0 0 12px rgba(255, 255, 255, 0.9) !important; z-index: 80; }
        .gemini-ai-zone.is-reading { background: rgba(180, 100, 255, 0.7) !important; width: 6px; right: 9px; box-shadow: 0 0 12px rgba(180, 100, 255, 0.6); z-index: 80; }

        /* 🛠️ 隐形桥梁与 0.3秒延迟消失修复 */
        .gemini-marker-label { 
            position: absolute; right: 28px; top: 50%; 
            transform: translateY(-50%) translateX(10px); 
            background: rgba(30, 30, 30, 0.95); color: #fff; 
            border: 1px solid var(--theme-color, #00FFFF); 
            padding: 10px 14px; border-radius: 8px; font-size: 13px; font-family: sans-serif; 
            width: max-content; max-width: 360px; line-height: 1.5; 
            box-shadow: 0 4px 12px rgba(0, 255, 255, 0.2); 
            opacity: 0; visibility: hidden; 
            transition: opacity 0.3s ease, transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275), visibility 0s 0.3s; 
            max-height: 70vh; overflow-y: auto; overflow-x: hidden;
        }

        .gemini-marker-label::after {
            content: ''; position: absolute; right: -30px; top: -10%; width: 30px; height: 120%; background: transparent;
        }

        .gemini-marker-dot:hover .gemini-marker-label, 
        .gemini-marker-dot.is-match .gemini-marker-label, 
        .gemini-marker-dot.is-bookmarked:hover .gemini-marker-label, 
        .gemini-ai-zone:hover .gemini-marker-label,
        .gemini-marker-label:hover,
        .gemini-marker-dot.is-virtual-focus .gemini-marker-label,
        .gemini-ai-zone.is-virtual-focus .gemini-marker-label { 
            opacity: 1; visibility: visible; transform: translateY(-50%) translateX(0); 
            pointer-events: auto; 
            transition: opacity 0.2s ease, transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275), visibility 0s 0s; 
            z-index: 105;
        }

        .gemini-marker-dot.is-match .gemini-marker-label { border-color: #FF0055; box-shadow: 0 4px 12px rgba(255,0,85,0.4); }
        .gemini-marker-dot.is-bookmarked .gemini-marker-label { border-color: #FFD700; }
        .gemini-marker-dot.is-bookmarked .gemini-marker-label > div { color: #FFD700 !important; }
        .gemini-ai-zone .gemini-marker-label { border-color: #B464FF; box-shadow: 0 4px 12px rgba(180, 100, 255, 0.2); }
        
        .gemini-toc-item { font-size: 12px; cursor: pointer; padding: 5px 8px; border-radius: 4px; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: all 0.2s ease; border-left: 2px solid transparent; }
        .gemini-toc-item.is-heading { color: #e2caff; }
        .gemini-toc-item.is-heading:hover { color: #fff; background: rgba(180, 100, 255, 0.2); border-left: 2px solid #B464FF; }
        .gemini-toc-item.is-code { color: #a3d8d8; font-family: 'Consolas', monospace; font-size: 11px; background: rgba(0, 255, 255, 0.05); border-left: 2px solid rgba(0, 255, 255, 0.3); }
        .gemini-toc-item.is-code:hover { color: #fff; background: rgba(0, 255, 255, 0.2); border-left: 2px solid var(--theme-color, #00FFFF); text-shadow: 0 0 8px rgba(0, 255, 255, 0.6); }

        #gemini-radar-toolbar { position: fixed; top: 20px; right: ${toolbarRightPosition}; display: flex; align-items: center; gap: 12px; pointer-events: auto; z-index: 10001; }
        #gemini-radar-fab { width: 34px; height: 34px; border-radius: 50%; background: rgba(20, 20, 25, 0.9); border: 1px solid rgba(0, 255, 255, 0.4); font-size: 16px; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 0 15px rgba(0, 255, 255, 0.2); transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); backdrop-filter: blur(8px); user-select: none; flex-shrink: 0; }
        #gemini-radar-fab:hover, #gemini-radar-fab.active { transform: scale(1.1); background: rgba(0, 255, 255, 0.15); box-shadow: 0 0 20px rgba(0, 255, 255, 0.6); border-color: var(--theme-color, #00FFFF); }

        .toolbar-btn { height: 34px; padding: 0 16px; background: rgba(30, 30, 30, 0.8); border: 1px dashed; border-radius: 17px; font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: center; opacity: 0.8; transition: all 0.2s; backdrop-filter: blur(4px); user-select: none; white-space: nowrap; flex-shrink: 0; font-weight: bold; }
        .toolbar-btn:hover { opacity: 1; border-style: solid; }
        .hub-style { color: #e2caff; border-color: rgba(180, 100, 255, 0.5); }
        .hub-style:hover { box-shadow: 0 0 8px rgba(180, 100, 255, 0.4); border-color: #B464FF; }
        .scan-style { color: var(--theme-color, #00FFFF); border-color: rgba(0, 255, 255, 0.5); }
        .scan-style:hover { box-shadow: 0 0 8px rgba(0,255,255,0.4); border-color: var(--theme-color, #00FFFF); }
        .scan-style.is-loading { animation: pulse-cyan 1.5s infinite; color: #FF0055; border-color: #FF0055; background: rgba(255,0,85,0.1); border-style: solid; }

        #gemini-marker-search { width: 160px; height: 34px; padding: 0 16px; background: rgba(20, 20, 20, 0.6); border: 1px solid rgba(0, 255, 255, 0.3); color: var(--theme-color, #00FFFF); border-radius: 17px; font-size: 12px; outline: none; opacity: 0.6; backdrop-filter: blur(4px); transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); flex-shrink: 0; }
        #gemini-marker-search:focus { opacity: 1; width: 240px; background: rgba(20, 20, 20, 0.9); border: 1px solid var(--theme-color, #00FFFF); box-shadow: 0 0 15px rgba(0, 255, 255, 0.3); }

        #gemini-radar-panel { position: fixed; top: 64px; right: ${toolbarRightPosition}; width: 360px; background: rgba(20, 20, 25, 0.95); border: 1px solid rgba(180, 100, 255, 0.4); border-radius: 12px; padding: 20px; box-shadow: 0 10px 40px rgba(0,0,0,0.6); pointer-events: none; opacity: 0; transform: translateY(-10px); transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); backdrop-filter: blur(12px); font-family: sans-serif; z-index: 100000; }
        #gemini-radar-panel.show { opacity: 1; pointer-events: auto; transform: translateY(0); }
        .panel-title { color: #fff; font-size: 16px; font-weight: bold; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 10px; text-align: center; letter-spacing: 1px; }
        .panel-scroll-area { max-height: 55vh; overflow-y: auto; padding-right: 6px; overflow-x: hidden; }
        .panel-section { margin-bottom: 16px; }
        .panel-subtitle { font-size: 13px; color: #b464ff; font-weight: bold; margin-bottom: 6px; }
        .panel-desc { font-size: 12px; color: #ccc; line-height: 1.6; }
        .panel-desc code { background: rgba(255,255,255,0.1); padding: 2px 4px; border-radius: 4px; color: var(--theme-color, #00FFFF); }
        .panel-action-btn { width: 100%; padding: 8px; background: rgba(255, 255, 255, 0.05); border: 1px dashed rgba(255, 255, 255, 0.2); border-radius: 6px; cursor: pointer; transition: all 0.2s; font-size: 11px; }
        .panel-action-btn:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }

        #gemini-radar-toast { position: fixed; top: -100px; left: 50%; transform: translateX(-50%); background: rgba(30, 30, 30, 0.95); color: #fff; border: 1px solid #B464FF; padding: 16px 28px; border-radius: 12px; font-size: 14px; font-weight: bold; box-shadow: 0 8px 24px rgba(180, 100, 255, 0.5); pointer-events: none; opacity: 0; transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); backdrop-filter: blur(4px); font-family: sans-serif; z-index: 100005; white-space: pre-wrap; text-align: center; line-height: 1.6; }
        #gemini-radar-toast.show { top: 30px; opacity: 1; }

        #gemini-radar-hub-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.5); z-index: 99999; opacity: 0; pointer-events: none; transition: opacity 0.3s; backdrop-filter: blur(4px); }
        #gemini-radar-hub-overlay.show { opacity: 1; pointer-events: auto; }
        
        #gemini-radar-hub { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -40%); width: 680px; max-width: 90vw; height: 70vh; max-height: 800px; background: rgba(20, 20, 25, 0.9); backdrop-filter: blur(20px); border: 1px solid rgba(180, 100, 255, 0.4); border-radius: 16px; box-shadow: 0 20px 50px rgba(0,0,0,0.7); display: flex; flex-direction: column; opacity: 0; pointer-events: none; transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275); font-family: sans-serif; z-index: 100000; }
        #gemini-radar-hub.show { transform: translate(-50%, -50%); opacity: 1; pointer-events: auto; }
        
        .hub-header { padding: 20px; border-bottom: 1px solid rgba(255,255,255,0.1); display: flex; align-items: center; justify-content: space-between; }
        .hub-header h2 { margin: 0; font-size: 18px; color: #fff; display: flex; align-items: center; gap: 8px; }
        .hub-close { cursor: pointer; font-size: 24px; color: #888; transition: color 0.2s; padding: 0 10px; }
        .hub-close:hover { color: #FF0055; }
        .hub-search-box { padding: 16px 20px; background: rgba(0,0,0,0.2); }
        .hub-search-box input { width: 100%; padding: 12px 16px; background: rgba(30, 30, 35, 0.8); border: 1px solid rgba(180, 100, 255, 0.5); color: #fff; border-radius: 8px; font-size: 14px; outline: none; box-sizing: border-box; }
        .hub-search-box input:focus { border-color: #B464FF; box-shadow: 0 0 12px rgba(180, 100, 255, 0.3); }
        .hub-list { flex: 1; overflow-y: auto; padding: 10px 20px; overflow-x: hidden; }
        
        .hub-item { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); border-radius: 8px; padding: 16px; margin-bottom: 12px; transition: all 0.2s; }
        .hub-item:hover { background: rgba(255,255,255,0.06); border-color: rgba(180, 100, 255, 0.4); transform: translateY(-2px); }
        .hub-item-text { color: #eee; font-size: 14px; line-height: 1.5; margin-bottom: 16px; white-space: pre-wrap; word-break: break-word; }
        .hub-item-meta { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #888; border-top: 1px dashed rgba(255,255,255,0.1); padding-top: 12px; flex-wrap: wrap; gap: 10px; }
        .platform-tag { padding: 2px 8px; border-radius: 10px; font-weight: bold; font-size: 10px; }
        .platform-tag.gemini { background: rgba(0, 255, 255, 0.1); color: var(--theme-color, #00FFFF); }
        .platform-tag.chatgpt { background: rgba(16, 163, 127, 0.1); color: #10a37f; }
        
        .hub-actions { display: flex; gap: 6px; flex-wrap: wrap; }
        .hub-btn { background: rgba(255,255,255,0.1); border: none; color: #fff; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 12px; transition: all 0.2s; display: flex; align-items: center; gap: 4px; font-weight: bold; }
        .hub-btn:hover { background: rgba(180, 100, 255, 0.5); }
        .hub-btn.btn-obsi { background: rgba(142, 101, 230, 0.15); color: #c4a1ff; }
        .hub-btn.btn-obsi:hover { background: rgba(142, 101, 230, 0.4); color: #fff; }
        .hub-btn.btn-jump { background: rgba(0, 255, 255, 0.15); color: var(--theme-color, #00FFFF); }
        .hub-btn.btn-jump:hover { background: rgba(0, 255, 255, 0.4); color: #fff; }
        .hub-empty { text-align: center; padding: 40px; color: #666; font-size: 14px; }
    `;
    shadow.appendChild(style);

    const track = document.createElement('div'); track.id = 'gemini-marker-track'; shadow.appendChild(track);
    const toastBox = document.createElement('div'); toastBox.id = 'gemini-radar-toast'; shadow.appendChild(toastBox);
    const toolbar = document.createElement('div'); toolbar.id = 'gemini-radar-toolbar'; shadow.appendChild(toolbar);
    
    const fabBtn = document.createElement('div'); fabBtn.id = 'gemini-radar-fab'; fabBtn.title = t('fabTitle'); fabBtn.textContent = '🛰️'; toolbar.appendChild(fabBtn);
    const hubBtn = document.createElement('div'); hubBtn.id = 'gemini-hub-btn'; hubBtn.className = 'toolbar-btn hub-style'; toolbar.appendChild(hubBtn);
    const scanBtn = document.createElement('div'); scanBtn.id = 'gemini-deep-scan'; scanBtn.className = 'toolbar-btn scan-style'; toolbar.appendChild(scanBtn);
    const searchInput = document.createElement('input'); searchInput.id = 'gemini-marker-search'; searchInput.type = 'text'; toolbar.appendChild(searchInput);

    const helpPanel = document.createElement('div'); helpPanel.id = 'gemini-radar-panel'; shadow.appendChild(helpPanel);
    const hubOverlay = document.createElement('div'); hubOverlay.id = 'gemini-radar-hub-overlay'; shadow.appendChild(hubOverlay);
    const hubModal = document.createElement('div'); hubModal.id = 'gemini-radar-hub'; shadow.appendChild(hubModal);

    // ==========================================
    // 5. 交互逻辑与 UI 绑定
    // ==========================================
    function showToast(message, duration = 3500) {
        toastBox.textContent = message; toastBox.classList.add('show');
        setTimeout(() => toastBox.classList.remove('show'), duration);
    }

    function renderStaticUI() {
        searchInput.placeholder = t('searchPlaceholder');
        if (!isScanning) scanBtn.textContent = t('scanBtn');
        hubBtn.textContent = t('hubBtn');
        fabBtn.title = t('fabTitle');
        helpPanel.innerHTML = t('helpPanel');
        
        hubModal.innerHTML = `
            <div class="hub-header"><h2>${t('hubTitle')}</h2><span class="hub-close" id="hub-close-btn">&times;</span></div>
            <div class="hub-search-box"><input type="text" id="hub-inner-search" placeholder="${t('hubSearch')}"></div>
            <div class="hub-list" id="hub-list-container"></div>
        `;

        shadow.getElementById('radar-lang-toggle').addEventListener('click', () => {
            currentLang = currentLang === 'zh' ? 'en' : 'zh';
            localStorage.setItem('ai_radar_lang', currentLang);
            renderStaticUI(); 
            if(hubModal.classList.contains('show')) renderHubList(); 
        });
    }
    renderStaticUI(); 

    fabBtn.addEventListener('click', (e) => {
        e.stopPropagation(); const isShown = helpPanel.classList.contains('show');
        helpPanel.classList.toggle('show');
        if(!isShown) fabBtn.classList.add('active'); else fabBtn.classList.remove('active');
    });
    
    document.addEventListener('click', (e) => {
        const path = e.composedPath();
        if (!path.includes(helpPanel) && !path.includes(fabBtn)) {
            helpPanel.classList.remove('show'); fabBtn.classList.remove('active');
        }
    });

    function toggleHub() {
        const isShown = hubModal.classList.contains('show');
        if (isShown) { 
            hubModal.classList.remove('show'); hubOverlay.classList.remove('show');
        } else { 
            hubModal.classList.add('show'); hubOverlay.classList.add('show');
            shadow.getElementById('hub-inner-search').value = ''; renderHubList(); setTimeout(() => shadow.getElementById('hub-inner-search').focus(), 100); 
        }
    }

    hubBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleHub(); });
    hubOverlay.addEventListener('click', (e) => { e.stopPropagation(); toggleHub(); });

    hubModal.addEventListener('click', (e) => { 
        e.stopPropagation(); 
        if (e.target.closest('.hub-close')) { e.preventDefault(); toggleHub(); return; } 
        const targetBtn = e.target.closest('.hub-btn');
        if (!targetBtn) return;
        
        const bId = targetBtn.getAttribute('data-id');
        const bData = globalBookmarks.find(b => b.id === bId);
        if (!bData) return;

        const dateStrCompact = new Date().toISOString().slice(0,10).replace(/-/g,'') + '_' + Date.now().toString().slice(-4);
        const hasAiText = bData.aiText && !bData.aiText.includes("未缓存原文");
        const bodyContent = hasAiText ? bData.aiText : '> (未缓存原文，请点击[传送]回原网页，插件会自动为您补全原文)';
        const mdContent = `# 🌟 AI Radar 知识萃取\n*时间: ${new Date(bData.timestamp).toLocaleString()}*\n\n### 💡 Q: ${bData.text}\n\n**🤖 A:**\n${bodyContent}\n`;

        if (targetBtn.classList.contains('btn-copy')) { 
            navigator.clipboard.writeText(mdContent).then(() => showToast(t('toastCopy'))); 
        } 
        else if (targetBtn.classList.contains('btn-down')) {
            const blob = new Blob([mdContent], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `AI_Radar_${dateStrCompact}.md`;
            shadow.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
            showToast(t('toastDownload'));
        }
        else if (targetBtn.classList.contains('btn-obsi')) {
            navigator.clipboard.writeText(mdContent).catch(()=>{});
            const obsidianUrl = `obsidian://new?file=AI_Radar_${dateStrCompact}`;
            const a = document.createElement('a'); a.href = obsidianUrl;
            shadow.appendChild(a); a.click(); a.remove();
            showToast(t('toastObsidian'), 6000); 
        }
        else if (targetBtn.classList.contains('btn-jump')) {
            const urlStr = bData.url; const targetUrl = new URL(urlStr); const currentUrl = new URL(window.location.href);
            toggleHub(); 
            if (targetUrl.pathname === currentUrl.pathname) { initiateJumpTracking(bData.text); } 
            else { targetUrl.hash = 'radar-jump=' + encodeURIComponent(bData.text); window.open(targetUrl.href, '_blank'); }
        }
    });

    shadow.addEventListener('input', (e) => { if(e.target.id === 'hub-inner-search') renderHubList(e.target.value); });

    function renderHubList(query = '') {
        const hubListContainer = shadow.getElementById('hub-list-container');
        hubListContainer.innerHTML = ''; const q = query.toLowerCase().trim();
        const filtered = globalBookmarks.filter(b => b.text.toLowerCase().includes(q));

        if (filtered.length === 0) { hubListContainer.innerHTML = `<div class="hub-empty">${t('hubEmpty')}</div>`; return; }

        filtered.sort((a,b) => b.timestamp - a.timestamp).forEach(b => {
            const dateStr = new Date(b.timestamp).toLocaleString();
            const platformClass = b.platform.toLowerCase().includes('gemini') ? 'gemini' : 'chatgpt';
            const item = document.createElement('div'); item.className = 'hub-item';
            item.innerHTML = `
                <div class="hub-item-text">${b.text}</div>
                <div class="hub-item-meta">
                    <div><span class="platform-tag ${platformClass}">${b.platform}</span><span style="margin-left: 8px;">🕒 ${dateStr}</span></div>
                    <div class="hub-actions"><button class="hub-btn btn-copy" data-id="${b.id}">${t('copy')}</button><button class="hub-btn btn-down" data-id="${b.id}">${t('download')}</button><button class="hub-btn btn-obsi" data-id="${b.id}">${t('obsidian')}</button><button class="hub-btn btn-jump" data-id="${b.id}">${t('jump')}</button></div>
                </div>
            `;
            hubListContainer.appendChild(item);
        });
    }

    function findAndScrollToText(targetText) {
        const allUserMsgs = document.querySelectorAll(config.userQuerySelector);
        for (let msg of allUserMsgs) {
            let text = config.extractText(msg); let preview = text.substring(0, 100) + (text.length > 100 ? '...' : '');
            if (preview === targetText) {
                msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
                const originalBoxShadow = msg.style.boxShadow; const originalTransition = msg.style.transition;
                msg.style.transition = 'box-shadow 0.4s ease'; msg.style.boxShadow = '0 0 24px 6px rgba(255, 215, 0, 0.8)';
                setTimeout(() => { msg.style.boxShadow = originalBoxShadow; msg.style.transition = originalTransition; }, 2500);
                return true;
            }
        }
        return false;
    }

    function autoCacheAiResponse(targetText) {
        const bIndex = globalBookmarks.findIndex(b => b.text === targetText);
        if (bIndex > -1 && (!globalBookmarks[bIndex].aiText || globalBookmarks[bIndex].aiText.includes("未缓存原文"))) {
            const allUserMsgs = document.querySelectorAll(config.userQuerySelector);
            for (let msg of allUserMsgs) {
                let text = config.extractText(msg); let preview = text.substring(0, 100) + (text.length > 100 ? '...' : '');
                if (preview === targetText) {
                    let aiText = ''; const allMsgs = Array.from(document.querySelectorAll(config.allMessagesSelector));
                    const idx = allMsgs.indexOf(msg);
                    if (idx > -1 && idx + 1 < allMsgs.length && allMsgs[idx+1].matches(config.aiResponseSelector)) {
                        aiText = allMsgs[idx+1].innerText || allMsgs[idx+1].textContent;
                        globalBookmarks[bIndex].aiText = aiText;
                        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) { try { chrome.storage.local.set({ [STORAGE_KEY]: globalBookmarks }); } catch(e){} }
                        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(globalBookmarks)); } catch(e){}
                        showToast(t('toastAutoCache'));
                    }
                    break;
                }
            }
        }
    }

    function initiateJumpTracking(targetText) {
        showToast(t('toastTrack'));
        let attempts = 0; let scanTriggered = false;
        const jumpInterval = setInterval(() => {
            if (findAndScrollToText(targetText)) {
                clearInterval(jumpInterval); showToast(t('toastLock'));
                if (window.location.hash.startsWith('#radar-jump=')) {
                    const cleanUrl = window.location.pathname + window.location.search;
                    history.replaceState(history.state, '', cleanUrl);
                }
                if (isScanning) { isScanning = false; const sBtn = shadow.getElementById('gemini-deep-scan'); if (sBtn) { sBtn.textContent = t('scanBtn'); sBtn.classList.remove('is-loading'); } }
                setTimeout(() => autoCacheAiResponse(targetText), 500);
            } else {
                attempts++;
                if (attempts > 8 && !scanTriggered) { scanTriggered = true; showToast(t('toastAutoScan')); const deepScanBtn = shadow.getElementById('gemini-deep-scan'); if (deepScanBtn) deepScanBtn.click(); }
                if (attempts > 40) { clearInterval(jumpInterval); showToast(t('toastFolded')); if (isScanning) isScanning = false; }
            }
        }, 500);
    }

    function checkHashJump() {
        const hash = window.location.hash;
        if (hash.startsWith('#radar-jump=')) { const targetText = decodeURIComponent(hash.substring(12)); initiateJumpTracking(targetText); }
    }
    setTimeout(checkHashJump, 1500);

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); searchInput.focus(); }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); toggleHub(); }
        if (e.key === 'Escape') {
            if (shadow.getElementById('gemini-radar-hub').classList.contains('show')) { toggleHub(); }
            if (helpPanel.classList.contains('show')) { helpPanel.classList.remove('show'); fabBtn.classList.remove('active'); }
            if (shadow.activeElement === searchInput) { searchInput.value = ''; currentSearchTerm = ''; searchInput.dispatchEvent(new Event('input')); searchInput.blur(); }
        }
    });

    function fuzzyMatch(query, text) {
        if (!query) return true; if (text.includes(query)) return true;
        const words = query.split(/\s+/).filter(Boolean);
        if (words.length > 1 && words.every(w => text.includes(w))) return true;
        if (/^[a-z]+$/.test(query)) {
            let qIdx = 0;
            for (let i = 0; i < text.length; i++) { if (text[i].toLowerCase() === query[qIdx]) qIdx++; if (qIdx === query.length) return true; }
        }
        return false;
    }

    searchInput.addEventListener('input', (e) => {
        let currentSearchTerm = e.target.value.toLowerCase().trim();
        const dots = shadow.querySelectorAll('.gemini-marker-dot');
        dots.forEach(dot => {
            if (!currentSearchTerm) { dot.classList.remove('is-match', 'is-dimmed'); } 
            else {
                if (fuzzyMatch(currentSearchTerm, (dot._previewText || "").toLowerCase())) { dot.classList.add('is-match'); dot.classList.remove('is-dimmed'); } 
                else { dot.classList.add('is-dimmed'); dot.classList.remove('is-match'); }
            }
        });
    });

    // ==========================================
    // 6. 高级 UX 引擎：滚轮微操 (Jog Dial) 与 幽灵模式
    // ==========================================
    function wakeUpRadar() {
        track.classList.remove('is-idle');
        clearTimeout(idleTimer);
        if (!isHovering) idleTimer = setTimeout(() => track.classList.add('is-idle'), GHOST_DELAY);
    }

    track.addEventListener('mousemove', () => {
        if (currentWheelIndex !== -1) {
            const nodes = track.querySelectorAll('.gemini-marker-dot, .gemini-ai-zone');
            nodes.forEach(n => n.classList.remove('is-virtual-focus'));
            currentWheelIndex = -1;
        }
    });

    track.addEventListener('wheel', (e) => {
        e.preventDefault(); wakeUpRadar();
        const nodes = Array.from(track.querySelectorAll('.gemini-marker-dot, .gemini-ai-zone'));
        if (nodes.length === 0) return;
        
        if (currentWheelIndex === -1) {
            let closestDist = Infinity;
            nodes.forEach((node, index) => {
                const rect = node.getBoundingClientRect();
                const dist = Math.abs(rect.top + (rect.height / 2) - e.clientY);
                if (dist < closestDist) { closestDist = dist; currentWheelIndex = index; }
            });
        } else {
            if (e.deltaY > 0) currentWheelIndex = Math.min(nodes.length - 1, currentWheelIndex + 1);
            else currentWheelIndex = Math.max(0, currentWheelIndex - 1);
        }

        nodes.forEach(n => n.classList.remove('is-virtual-focus'));
        if (nodes[currentWheelIndex]) nodes[currentWheelIndex].classList.add('is-virtual-focus');
    }, { passive: false });

    track.addEventListener('mouseenter', () => { isHovering = true; wakeUpRadar(); });
    track.addEventListener('mouseleave', () => { 
        isHovering = false; currentWheelIndex = -1; 
        track.querySelectorAll('.is-virtual-focus').forEach(n => n.classList.remove('is-virtual-focus'));
        wakeUpRadar(); 
    });

    track.addEventListener('click', (e) => {
        const tocItem = e.target.closest('.gemini-toc-item');
        if (tocItem) { e.stopPropagation(); const targetId = tocItem.getAttribute('data-target-id'); const targetNode = document.querySelector(`[data-radar-id="${targetId}"]`); if (targetNode) targetNode.scrollIntoView({ behavior: 'smooth', block: tocItem.classList.contains('is-code') ? 'center' : 'start' }); return; }
        const element = e.target.closest('.gemini-marker-dot') || e.target.closest('.gemini-ai-zone');
        if (element && element._targetMsg) { element._targetMsg.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });

    track.addEventListener('contextmenu', (e) => {
        const dot = e.target.closest('.gemini-marker-dot');
        if (dot && dot._previewText) { 
            e.preventDefault(); dot.classList.toggle('is-bookmarked');
            let aiText = '';
            if (dot._targetMsg) {
                const allMsgs = Array.from(document.querySelectorAll(config.allMessagesSelector));
                const idx = allMsgs.indexOf(dot._targetMsg);
                if (idx > -1 && idx + 1 < allMsgs.length && allMsgs[idx+1].matches(config.aiResponseSelector)) { aiText = allMsgs[idx+1].innerText || allMsgs[idx+1].textContent; }
            }
            toggleBookmarkData(dot._previewText, aiText); 
        }
    });

    // ==========================================
    // 7. 核心渲染与性能引擎 (脏检查 + 极简监视器)
    // ==========================================
    function getScrollContainer(element) {
        if(!element) return document.documentElement; let parent = element.parentElement;
        while (parent && parent !== document.body && parent !== document.documentElement) {
            const style = window.getComputedStyle(parent);
            if ((style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') && parent.scrollHeight > parent.clientHeight) { return parent; }
            parent = parent.parentElement;
        }
        return document.documentElement;
    }

    scanBtn.addEventListener('click', async () => {
        if (isScanning) { isScanning = false; return; }
        const allMessages = document.querySelectorAll(config.allMessagesSelector);
        if (allMessages.length === 0) return;
        const scrollContainer = getScrollContainer(allMessages[0]);
        isScanning = true; scanBtn.textContent = t('scanBtnLoading'); scanBtn.classList.add('is-loading');
        let lastHeight = scrollContainer.scrollHeight; let retries = 0;

        while(isScanning && retries < 3) {
            scrollContainer.scrollTop = 0;
            await new Promise(r => setTimeout(r, 1500)); 
            if (scrollContainer.scrollHeight > lastHeight) { lastHeight = scrollContainer.scrollHeight; retries = 0; } 
            else { retries++; }
        }
        isScanning = false; scanBtn.textContent = t('scanBtn'); scanBtn.classList.remove('is-loading'); window.forceRadarUpdate = true; updateMarkers(); showToast(t('scanBtnDone'));
    });

    const viewportObserver = new IntersectionObserver((entries) => {
        let changed = false;
        entries.forEach(entry => { 
            if (entry.isIntersecting) { entry.target.classList.add('radar-is-reading'); changed = true; } 
            else { if (entry.target.classList.contains('radar-is-reading')) { entry.target.classList.remove('radar-is-reading'); changed = true; } } 
        });
        if (changed) { window.forceRadarUpdate = true; updateMarkers(); }
    }, { root: null, rootMargin: '-30% 0px -40% 0px', threshold: 0 });

    function updateMarkers() {
        if (isHovering || window.isRadarStreaming) return; 
        const allMessagesList = document.querySelectorAll(config.allMessagesSelector);
        if (allMessagesList.length === 0) return;
        const scrollContainer = getScrollContainer(allMessagesList[0]); 
        const scrollHeight = scrollContainer.scrollHeight;

        // ⚡ 核心脏检查拦截网
        let isDirty = (
            allMessagesList.length !== lastMsgCount || 
            Math.abs(scrollHeight - lastScrollHeight) > 50 || 
            window.innerWidth !== lastWindowWidth ||
            window.forceRadarUpdate
        );

        if (!isDirty) return; 

        // 更新缓存
        lastMsgCount = allMessagesList.length;
        lastScrollHeight = scrollHeight;
        lastWindowWidth = window.innerWidth;
        window.forceRadarUpdate = false;

        let containerRectTop = 0; let scrollTop = 0;
        if (scrollContainer === document.documentElement || scrollContainer === document.body) { scrollTop = window.scrollY; } else { containerRectTop = scrollContainer.getBoundingClientRect().top; scrollTop = scrollContainer.scrollTop; }

        const renderData = []; 
        allMessagesList.forEach((msg) => {
            if (!msg._radarObserved) { viewportObserver.observe(msg); msg._radarObserved = true; }
            const isReading = msg.classList.contains('radar-is-reading'); 
            let absoluteY = (msg.getBoundingClientRect().top - containerRectTop) + scrollTop;
            let percentage = Math.max(1, Math.min(99, (absoluteY / scrollHeight) * 100));

            if (msg.matches(config.userQuerySelector)) {
                let text = config.extractText(msg); if (text.length > 100) text = text.substring(0, 100) + '...';
                const isBookmarkedFlag = isBookmarked(text);
                renderData.push({ type: 'user', msg, percentage, text: text || "（空消息）", isBookmarked: isBookmarkedFlag, isReading });
            } 
            else if (msg.matches(config.aiResponseSelector)) {
                let heightPct = Math.max(0.5, (msg.offsetHeight / scrollHeight) * 100);
                let headings = Array.from(msg.querySelectorAll('h1, h2, h3, h4, h5, h6'));
                let strongs = Array.from(msg.querySelectorAll('p > strong, li > strong, div > strong, p > b, li > b, div > b')).filter(s => {
                    let text = s.textContent.trim(); if (text.length < 2 || text.length > 50) return false; 
                    let parent = s.parentNode; let textBefore = ""; for (let child of parent.childNodes) { if (child === s) break; textBefore += child.textContent; }
                    if (!/^[\s\d\.\(\)\[\]\-、]*$/.test(textBefore)) return false;
                    let textAfter = parent.textContent.trim().substring(textBefore.trim().length + text.length).trim();
                    if (textAfter.length === 0 || /[:：\-—]$/.test(text) || /^[:：\-—]/.test(textAfter) || /^(\d+\.|[一二三四五六七八九十]+、|\(\d+\)|[a-zA-Z]\.)/.test((textBefore + text).trim())) return true; return false; 
                });
                let codes = Array.from(msg.querySelectorAll('pre'));
                let allExtracts = [...headings, ...strongs, ...codes].filter(el => { return ![...headings, ...strongs, ...codes].some(other => other !== el && other.contains(el)); }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

                const tocData = [];
                allExtracts.forEach(el => {
                    if (!el.hasAttribute('data-radar-id')) { el.setAttribute('data-radar-id', 'radar-node-' + Math.random().toString(36).substr(2, 9)); }
                    if (el.tagName === 'PRE') {
                        let lines = el.textContent.split('\n').map(l => l.trim()).filter(l => l.length > 0); let previewText = lines.length > 0 ? lines[0] : '代码片段';
                        if (previewText.length > 35) previewText = previewText.substring(0, 35) + '...'; tocData.push({ type: 'code', text: previewText, id: el.getAttribute('data-radar-id'), level: 2 });
                    } else {
                        let elText = el.textContent.trim();
                        if (el.tagName === 'STRONG' || el.tagName === 'B') { let textBefore = ""; for (let child of el.parentNode.childNodes) { if (child === el) break; textBefore += child.textContent; } elText = (textBefore + elText).trim(); }
                        let text = elText.replace(/^#+/g, '').replace(/\*+/g, '').replace(/[:：\-\*]+$/, '').trim();
                        if (!text || text.toLowerCase().includes('gemini said') || text.toLowerCase().includes('you said')) return;
                        tocData.push({ type: 'heading', text: text, id: el.getAttribute('data-radar-id'), level: el.tagName.match(/H\d/) ? parseInt(el.tagName[1]) : 2 });
                    }
                });
                renderData.push({ type: 'ai', msg, percentage, heightPct, toc: tocData, isReading });
            }
        });

        if (updateRAF) cancelAnimationFrame(updateRAF); 
        updateRAF = requestAnimationFrame(() => {
            track.innerHTML = ''; const fragment = document.createDocumentFragment(); 
            renderData.forEach((data) => {
                const el = document.createElement('div'); el._targetMsg = data.msg; el.style.top = data.percentage + '%';
                const label = document.createElement('div'); label.className = 'gemini-marker-label';
                if (data.type === 'user') {
                    el.className = 'gemini-marker-dot'; if (data.isBookmarked) el.classList.add('is-bookmarked'); if (data.isReading) el.classList.add('is-reading'); el._previewText = data.text;
                    const queryDiv = document.createElement('div'); queryDiv.textContent = data.text; queryDiv.style.whiteSpace = 'pre-wrap'; queryDiv.style.wordBreak = 'break-word'; label.appendChild(queryDiv);
                } else if (data.type === 'ai') {
                    el.className = 'gemini-ai-zone'; if (data.isReading) el.classList.add('is-reading'); el.style.height = data.heightPct + '%';
                    if (data.toc && data.toc.length > 0) {
                        data.toc.forEach(item => {
                            const tocItem = document.createElement('div'); tocItem.className = 'gemini-toc-item ' + (item.type === 'heading' ? 'is-heading' : 'is-code');
                            if (item.type === 'heading') { tocItem.textContent = `⚬ ${item.text}`; tocItem.style.marginLeft = `${Math.max(0, (item.level - 1) * 10)}px`; } else { tocItem.textContent = `</> ${item.text}`; tocItem.style.marginLeft = '12px'; }
                            tocItem.setAttribute('data-target-id', item.id); label.appendChild(tocItem);
                        }); el.appendChild(label); 
                    }
                }
                if (data.type === 'user') { el.appendChild(label); } fragment.appendChild(el);
            });
            track.appendChild(fragment);
            const searchInputObj = shadow.getElementById('gemini-marker-search'); if(searchInputObj && searchInputObj.value) searchInputObj.dispatchEvent(new Event('input'));
        });
    }

    // ⚡ 极简轻量级监视器
    window.isRadarStreaming = false;
    const observer = new MutationObserver((mutations) => {
        let shouldUpdate = false;
        for (let m of mutations) {
            if (m.target === hostEl || hostEl.contains(m.target)) continue;
            // 只在有真实 DOM 节点新增时才触发重算，无视单字符跳动
            if (m.addedNodes.length > 0) { shouldUpdate = true; break; }
        }
        if (shouldUpdate) { 
            track.classList.add('is-syncing'); 
            window.isRadarStreaming = true; 
            clearTimeout(window.markerUpdateTimeout); 
            window.markerUpdateTimeout = setTimeout(() => { 
                window.isRadarStreaming = false;
                window.forceRadarUpdate = true; 
                updateMarkers(); 
                track.classList.remove('is-syncing'); 
            }, 2000); 
        }
    });
    // 删除了 characterData: true 监听，大幅降低 CPU 开销
    observer.observe(document.body, { childList: true, subtree: true });

    // 全局事件重绘触发点
    window.addEventListener('resize', () => { window.forceRadarUpdate = true; clearTimeout(window.markerUpdateTimeout); window.markerUpdateTimeout = setTimeout(updateMarkers, 300); });
    window.addEventListener('scroll', wakeUpRadar, { passive: true });

    // 初始化调用
    wakeUpRadar();
    setInterval(() => { window.forceRadarUpdate = true; updateMarkers(); }, 3000); // 兜底定时刷新
})();