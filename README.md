# 🍅 番茄钟（Pomodoro Timer）

一个简洁优雅的网页番茄钟，帮助你在专注与休息之间保持最佳节奏。

## ✨ 功能

- **25 分钟专注 + 5 分钟休息**：经典的番茄工作法节奏
- **多个预设时长**：15 / 25 / 45 / 60 分钟，一键切换
- **开始 / 暂停 / 重置**：完整的计时控制
- **环形进度条**：直观展示剩余时间
- **专注记录**：为任务计时，查看最近七天的专注分钟数和今日目标，导出 JSON。
- **恢复进度**：自动休息 5 分钟，下一轮由你开始。后台挂起或重新打开页面时按截止时间恢复。浏览器禁用存储时仅保留本次页面的记录。

## 🚀 使用方式

直接打开 **在线版**：

👉 [lifelonglearneradam.github.io/pomodoro](https://lifelonglearneradam.github.io/pomodoro/)

也可以把 `index.html`、`desk.css`、`clock.js` 和 `desk.js` 放在同一目录，打开 `index.html`。用 `node --test clock.test.cjs` 验证计时。

## 🛠 技术栈

纯原生 HTML + CSS + JavaScript，零依赖，开箱即用。
