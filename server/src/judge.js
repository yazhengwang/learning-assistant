// 判分：作答内容先归一化，再与题库中可接受的答案比较
import { meta } from './bank.js';

/** 去掉首尾和中间的空白、全角转半角、去掉千分位逗号、英文不区分大小写 */
export function normalize(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/,/g, '')
    .toLowerCase();
}

export function judge(question, answer) {
  if (question.type === 'judge') {
    return (answer === true || answer === false) && answer === question.answers[0];
  }
  if (answer === undefined || answer === null || answer === '') return false;
  return question.answers.some((accepted) => normalize(accepted) === normalize(answer));
}

/** 标准答案的文字形式，用于结果展示 */
export function displayAnswer(question) {
  const [first] = question.answers;
  if (question.type === 'judge') return first ? '正确' : '错误';
  if (question.type === 'choice') {
    const option = question.options.find((o) => o.key === first);
    return option ? `${option.key}. ${option.text}` : first;
  }
  return String(first);
}

/** 把用户的作答显示成文字 */
export function displayUserAnswer(question, answer) {
  if (question.type === 'judge') return answer === true ? '正确' : answer === false ? '错误' : '未作答';
  if (question.type === 'choice') {
    const option = question.options.find((o) => o.key === answer);
    return option ? `${option.key}. ${option.text}` : '未作答';
  }
  return answer ? String(answer) : '未作答';
}

export const typeName = (type) => meta.typeNames[type] || type;
