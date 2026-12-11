// 题库校验：检查题目文件能否正确加载，并打印题量分布
import { findScope, meta } from '../server/src/bank.js';

for (const scope of meta.scopes) {
  const book = findScope(scope);
  const byType = {};
  const byDifficulty = {};
  for (const q of book.questions) {
    byType[q.type] = (byType[q.type] || 0) + 1;
    byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
  }
  console.log(`${scope.grade}${scope.subject}${scope.book}${scope.term}：共 ${book.questions.length} 题`);
  console.log('  按题型：', byType);
  console.log('  按难度：', byDifficulty);
  for (const unit of scope.units) {
    const count = book.questions.filter((q) => q.unit === unit.id).length;
    console.log(`  第 ${unit.id} 单元 ${unit.name}：${count} 题${count === 0 ? '（暂无题目）' : ''}`);
  }
}
console.log('题库校验通过');
