// 抽题：先按条件筛选，再按难度筛选，优先抽没做过的题
import { candidates, publicQuestion } from './bank.js';

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function asList(value) {
  return [value].flat().filter((d) => Number.isInteger(d));
}

/**
 * @returns {{questions: object[], repeated: boolean, adjusted: boolean} | {error: 'noQuestion'}}
 * repeated 为 true 表示该条件下没有没做过的题了，返回的是做过的题
 * adjusted 为 true 表示指定难度下没有题，返回的是最接近难度的题
 */
export function drawQuestions(book, { cond = {}, count = 1, exclude = [], done = [] } = {}) {
  // 先不看难度，筛出符合条件的题，再在结果中按难度挑选
  const { difficulty, ...other } = cond;
  const list = candidates(book, other);
  if (list.length === 0) return { error: 'noQuestion' };

  const wanted = asList(difficulty);
  let pool = wanted.length ? list.filter((q) => wanted.includes(q.difficulty)) : list;
  let adjusted = false;
  if (pool.length === 0) {
    // 指定难度没有题：取与指定难度相差最小的题
    const target = Math.min(...wanted);
    let smallest = Infinity;
    pool = [];
    for (const q of list) {
      const distance = Math.abs(q.difficulty - target);
      if (distance < smallest) {
        smallest = distance;
        pool = [q];
      } else if (distance === smallest) {
        pool.push(q);
      }
    }
    adjusted = true;
  }

  const skip = new Set([...exclude, ...done]);
  const fresh = pool.filter((q) => !skip.has(q.id));
  const repeated = fresh.length === 0;
  const picked = shuffle(repeated ? pool : fresh).slice(0, count);

  return {
    questions: picked.map(publicQuestion),
    repeated,
    adjusted,
  };
}
