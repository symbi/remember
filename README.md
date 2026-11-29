# remember

箭头解谜 + 日语单词记忆。汉字是棋盘背景，箭头排在笔画里；每飞出一个箭头就朗读一遍单词，清完一关大约读 30 遍。

- 先做网页，之后可能做 App / 微信小程序
- 先做 JLPT N5 词表，男声读音
- 协作方式见 [AGENTS.md](./AGENTS.md)；当前进度见 [docs/STATUS.md](./docs/STATUS.md)；设计见 [docs/DESIGN.md](./docs/DESIGN.md)

## 开发

需要 Node.js 22（CI 使用 22）和 npm。

```sh
npm install       # 安装依赖
npm run dev       # 启动 Vite 开发服务器，打开首页应显示 "remember"
npm run build     # 类型检查 + 生产构建
npm run typecheck # tsc --noEmit（strict）
npm run lint      # ESLint + Prettier 检查
npm test          # Vitest（含 src/core 分层守卫测试）
```
