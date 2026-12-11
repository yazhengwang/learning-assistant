// 题库：启动时读取 data/bank 下的 JSON 文件并建立索引
import fs from 'node:fs';
import path from 'node:path';
import { BANK_DIR } from './config.js';

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(BANK_DIR, file), 'utf8'));

export const meta = readJson('meta.json');

const allowedTypes = new Set(['choice', 'judge', 'fill']);

/** 每个学习范围（年级+学科+教材版本）对应一份题目文件 */
const books = meta.scopes.map((scope) => {
  const questions = readJson(scope.file);
  const unitById = new Map(scope.units.map((u) => [u.id, u]));
  const pointNames = new Set(scope.units.flatMap((u) => u.points.map((p) => p.name)));
  for (const q of questions) {
    if (q.grade !== scope.grade || q.subject !== scope.subject || q.book !== scope.book) {
      throw new Error(`题目 ${q.id} 的年级、学科或教材版本与文件 ${scope.file} 不一致`);
    }
    if (!unitById.has(q.unit)) throw new Error(`题目 ${q.id} 的单元 ${q.unit} 不存在`);
    if (!allowedTypes.has(q.type)) throw new Error(`题目 ${q.id} 的题型 ${q.type} 不支持`);
    if (!Array.isArray(q.answers) || q.answers.length === 0) throw new Error(`题目 ${q.id} 缺少答案`);
    for (const p of q.points) {
      if (!pointNames.has(p)) throw new Error(`题目 ${q.id} 的知识点「${p}」不在单元列表中`);
    }
  }
  return { scope, questions, byId: new Map(questions.map((q) => [q.id, q])) };
});

export function findScope({ grade, subject, book }) {
  return books.find((b) =>
    b.scope.grade === grade && b.scope.subject === subject && b.scope.book === book) || null;
}

export function getQuestion(id) {
  for (const b of books) if (b.byId.has(id)) return b.byId.get(id);
  return null;
}

/** 去掉答案和解析后返回给页面（解析中通常包含答案） */
export function publicQuestion(q) {
  const { answers, analysis, source, ...rest } = q;
  return rest;
}

/**
 * 按条件筛选题目。未填写的条件不参与筛选。
 * cond.unit 单元编号；cond.points 知识点（命中任意一个即可）；cond.types 题型；
 * cond.difficulty 难度（单个数字或数组）；cond.ids 指定题目编号
 */
export function candidates(book, cond = {}) {
  let list = book.questions;
  if (Number.isInteger(cond.unit)) list = list.filter((q) => q.unit === cond.unit);
  if (Array.isArray(cond.points) && cond.points.length) {
    const points = new Set(cond.points);
    list = list.filter((q) => q.points.some((p) => points.has(p)));
  }
  if (Array.isArray(cond.types) && cond.types.length) {
    const types = new Set(cond.types);
    list = list.filter((q) => types.has(q.type));
  }
  const difficulties = [cond.difficulty].flat().filter((d) => Number.isInteger(d));
  if (difficulties.length) {
    const wanted = new Set(difficulties);
    list = list.filter((q) => wanted.has(q.difficulty));
  }
  if (Array.isArray(cond.ids) && cond.ids.length) {
    const ids = new Set(cond.ids);
    list = list.filter((q) => ids.has(q.id));
  }
  return list;
}

/** 每个单元、每个知识点的题目数量，页面用它标出还没有题目的单元 */
export function scopeStats(book) {
  const count = (cond) => candidates(book, cond).length;
  return book.scope.units.map((unit) => ({
    ...unit,
    count: count({ unit: unit.id }),
    points: unit.points.map((p) => ({ ...p, count: count({ unit: unit.id, points: [p.name] }) })),
  }));
}

/** 对外的学习范围信息 */
export function publicMeta() {
  return {
    difficultyNames: meta.difficultyNames,
    typeNames: meta.typeNames,
    commonHints: meta.commonHints,
    scopes: books.map((b) => {
      const { file, ...scope } = b.scope;
      return { ...scope, units: scopeStats(b) };
    }),
  };
}
