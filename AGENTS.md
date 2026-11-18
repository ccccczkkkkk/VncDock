# DeskLink 项目开发规范

## 版本号更新规则
- 每轮功能修改或 Bug 修复结束时，除非用户明确指定升级主版本（major）或次版本（minor），否则**默认将版本号最后一位（patch）+1**（例如 `0.2.0` -> `0.2.1`）。
- 升级版本号时，必须同步更新以下三处：
  1. `package.json` 中的 `"version"`
  2. `src-tauri/Cargo.toml` 中的 `version`
  3. `src-tauri/tauri.conf.json` 中的 `"version"`

## Git 提交规则
- 本项目使用本地 Git 仓库进行版本管理。
- **每轮施工结束并在测试/构建验证通过后，默认执行一次 `git add` 与 `git commit`**，提交信息需简洁明确地概括本轮改动及版本号（例如 `fix(window): allow main window destroy on close (v0.2.1)`）。

## 构建与验证
- 前端测试与构建：`npm test`、`npm run build`
- 后端测试（需配置本地工具链环境或使用 `work\cargo`）：`cargo test --manifest-path src-tauri/Cargo.toml`
- 生成独立客户端：`.\scripts\build.ps1`，产物会按 `src-tauri/tauri.conf.json` 中的版本号归档至 `outputs\v<version>\DeskLink.exe`（不覆盖历史版本）。
