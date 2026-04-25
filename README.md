# Voice to Claude

iPhone 语音/文字 → Mac 自动粘贴。专为 [Claude Code](https://docs.anthropic.com/en/docs/claude-code) 设计。

## 功能

- **按住说话，松开发送** — 类似微信的语音体验
- **实时转文字** — 说话时文字同步显示
- **追加模式** — 未发送时多次录音自动拼接
- **自动粘贴** — 发送后粘贴到 Mac 当前应用
- **零依赖** — 只需 Node.js，无需 npm install

## 快速开始

### Mac

```bash
git clone https://github.com/你的用户名/voice-to-claude.git
cd voice-to-claude
bash setup.sh
```

### iPhone

1. Safari 打开终端显示的地址
2. 底部 **分享** → **添加到主屏幕**
3. 打开 "To Claude" → **按住麦克风说话，松开发送**

搞定。

## 更多用法

### 开机自启动

系统设置 → 通用 → 登录项与扩展 → 添加 `start.sh`

## 注意事项

- iPhone 和 Mac 需在同一 WiFi
- Mac 首次运行时允许网络连接弹窗
- 可用 Bonjour 地址（`http://Mac名.local:8765`）避免 IP 变化
- 自动粘贴需在 系统设置 → 隐私与安全性 → 辅助功能 中启用终端

## 要求

- Mac: Node.js 18+
- iPhone: iOS 15+

## License

MIT
