document.addEventListener('DOMContentLoaded', () => {
    // 页面加载时，读取配置（包含语言）
    chrome.storage.sync.get(['radarThemeColor', 'exportFormat', 'triggerKey', 'radarLanguage'], (result) => {
        document.getElementById('themeColor').value = result.radarThemeColor || '#00FFFF';
        document.getElementById('exportFormat').value = result.exportFormat || 'markdown';
        document.getElementById('triggerKey').value = result.triggerKey || 'E';
        document.getElementById('radarLanguage').value = result.radarLanguage || 'zh';
    });

    // 点击保存按钮时，写入配置
    document.getElementById('saveBtn').addEventListener('click', () => {
        const color = document.getElementById('themeColor').value;
        const format = document.getElementById('exportFormat').value;
        const lang = document.getElementById('radarLanguage').value;
        let key = document.getElementById('triggerKey').value.toUpperCase();
        if (!key || !/^[A-Z]$/.test(key)) key = 'E'; // 默认回退为 E

        chrome.storage.sync.set({
            radarThemeColor: color,
            exportFormat: format,
            triggerKey: key,
            radarLanguage: lang
        }, () => {
            const toast = document.getElementById('toast');
            toast.style.display = 'block';
            setTimeout(() => toast.style.display = 'none', 2000);
        });
    });
});