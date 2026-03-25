// 监听扩展安装或更新事件
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        // 首次安装时，初始化默认配置（新增了雷达语言）
        chrome.storage.sync.set({
            radarThemeColor: '#00FFFF', 
            exportFormat: 'markdown',   
            triggerKey: 'E',
            radarLanguage: 'zh'  // 默认语言为中文
        });
        
        // 自动打开设置面板，给用户 Welcome 体验
        chrome.runtime.openOptionsPage();
    }
});

// 点击浏览器右上角的插件图标时，也打开设置页
chrome.action.onClicked.addListener(() => {
    chrome.runtime.openOptionsPage();
});
// 【新增】监听浏览器的原生全局快捷键
chrome.commands.onCommand.addListener((command) => {
    // 将指令发送给当前用户正在看的标签页
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, { action: command });
        }
    });
});