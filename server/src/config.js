// 服务端配置：读取 .env，确定数据目录和密钥
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const ROOT = root;
export const PORT = Number(process.env.PORT || 3000);
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
export const BANK_DIR = path.join(DATA_DIR, 'bank');
export const WEB_DIST = path.join(root, 'web', 'dist');

// 大模型接口：三项都配置后才调用；设置 LLM_DISABLED=1 可临时关闭（单元测试使用）
export const LLM = {
  baseUrl: (process.env.LLM_BASE_URL || '').replace(/\/+$/, ''),
  apiKey: process.env.LLM_API_KEY || '',
  model: process.env.LLM_MODEL || '',
  timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 15000, // 超过这个时间改用关键词匹配
};
export const llmEnabled = () => !process.env.LLM_DISABLED && Boolean(LLM.baseUrl && LLM.apiKey && LLM.model);

// 密钥：优先用 SECRET_KEY；未配置时自动生成并保存到 data/.secret，重启后仍然可用
function loadSecret() {
  if (process.env.SECRET_KEY) return process.env.SECRET_KEY;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, '.secret');
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (saved) return saved;
  } catch {
    // 文件不存在时继续生成新密钥
  }
  const created = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, created, { mode: 0o600 });
  return created;
}

const SECRET = loadSecret();
const derive = (use) => crypto.createHash('sha256').update(`learning-assistant:${use}:${SECRET}`).digest();
export const AES_KEY = derive('aes'); // 加密手机号
export const HMAC_KEY = derive('hmac'); // 手机号哈希，用于登录时查找用户
