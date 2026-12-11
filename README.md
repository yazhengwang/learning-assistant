# 学习助手

按教材单元和知识点出题的学习网页：选择年级、学科、教材版本后，可以通过自定义要求、按单元、学期综合测试、知识点强化四种方式出题。题型为选择、判断、填空，提交后自动判分，并给出鼓励语、答案和解析。用手机号登录后保存学习记录，答错的题自动收进错题本。

需求见 [docs/学习助手 PRD](docs/学习助手-PRD-v1.0.md)，架构见 [docs/学习助手 架构设计](docs/学习助手-架构设计.md)。

## 运行

需要 Node.js 22.7 或更高版本（使用自带的 `node:sqlite`，不需要安装数据库）。

```bash
npm install
npm run build     # 构建页面
npm start         # 启动服务，打开 http://localhost:3000
```

开发时用 `npm run dev`，会同时启动服务（3000 端口）和前端开发服务（http://localhost:5173，修改代码后自动刷新）。

## 配置

复制 `.env.example` 为 `.env`，按需填写：

| 配置 | 说明 |
|---|---|
| `PORT` | 服务端口，默认 3000 |
| `SECRET_KEY` | 用于加密手机号和生成登录凭证。不填时首次启动自动生成，保存在 `data/.secret` |
| `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` | 大模型接口，需要兼容 `chat/completions` 格式。三项都填了才会调用，否则提示文案只用关键词匹配 |

大模型只用于「自定义要求」中把输入的文字转成出题提示，题目本身全部来自题库。

## 题库

题库在 `data/bank` 目录，修改后重启服务生效。

- `meta.json`：学习范围（年级、学科、教材版本）、单元、知识点、常用提示词、难度名称。
- 每个学习范围一份题目文件，文件名在 `meta.json` 的 `scopes[].file` 中指定。

每道题的字段：

| 字段 | 说明 |
|---|---|
| `id` | 唯一编号，建议按「教材-册-单元-序号」命名 |
| `grade`、`subject`、`book`、`term` | 必须与所属学习范围一致 |
| `unit` | 单元编号，对应 `meta.json` 中的 `units[].id` |
| `points` | 知识点数组，名称必须在该单元的 `points[].name` 中存在 |
| `type` | `choice` 选择、`judge` 判断、`fill` 填空 |
| `difficulty` | 1 到 5 |
| `stem` | 题干 |
| `options` | 选择题的选项，判断题和填空题不填 |
| `answers` | 所有可接受的答案。选择题填选项字母，判断题填 `true` 或 `false`，填空题把等价写法都列出，第一个用于展示 |
| `analysis` | 解析 |

修改题库后运行检查，会报告格式错误并打印题量分布：

```bash
npm run check-bank
```

填空题判分前会统一格式：去掉空格、全角转半角、去掉数字中的千分位逗号、英文不区分大小写。

## 测试

```bash
npm test
```

## 数据与备份

运行时数据都在 `data` 目录：

- `data/app.db`：用户、登录凭证、答题记录、错题、换题反馈。
- `data/.secret`：未配置 `SECRET_KEY` 时自动生成的密钥。丢失后已保存的手机号无法解密，需要重新注册。

备份数据库：

```bash
sqlite3 data/app.db ".backup backup/app-备份日期.db"
```

## 目录结构

```
data/bank/        题库
server/src/       服务端：接口、抽题、判分、提示文案、登录
server/test/      单元测试
web/src/          页面：App.jsx 首页与登录，Quiz.jsx 答题，Wrongbook.jsx 错题本
scripts/          题库检查脚本
```
