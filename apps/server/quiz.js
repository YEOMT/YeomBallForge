import {DEFAULT_BANK_TEXT,DEFAULT_BANK_NAME,DEFAULT_PRACTICE_QUESTIONS} from '../../packages/content/default-quiz.js';
import { randomInt, randomUUID } from 'node:crypto';
import { ensure } from '../../packages/protocol/index.js';

const sample = DEFAULT_BANK_TEXT;

export function shuffle(items, draw = randomInt) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function parseBank(text, filename = '예시 문제은행') {
  ensure(typeof text === 'string' && Buffer.byteLength(text) <= 100_000, '문제은행 크기는 100 KB 이하여야 합니다.');
  const errors = [], items = [], seen = new Set();
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  ensure(lines.length <= 1500, '문제 파일은 1,500줄 이하여야 합니다.');
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    const fields = line.split('|').map(field => field.trim());
    const [question, ...answers] = fields;
    let message;
    if (fields.length !== 5) message = '문제와 보기 4개를 |로 구분하세요.';
    else if (fields.some(field => !field || field.length > 500)) message = '각 칸에 1~500자의 내용을 입력하세요.';
    else if (new Set(answers).size !== 4) message = '보기가 중복됩니다.';
    else if (seen.has(question)) message = '문제가 중복됩니다.';
    if (message) errors.push({ line: index + 1, message });
    else {
      seen.add(question);
      items.push({ id: randomUUID(), text: question, answers: answers.map(text => ({ id: randomUUID(), text })) });
    }
  });
  return { filename: String(filename).slice(0, 120), count: items.length, errors, items };
}
const explanations = DEFAULT_PRACTICE_QUESTIONS.map(q=>q[3]);
export function defaultBank() {
  const bank = parseBank(sample, DEFAULT_BANK_NAME);
  bank.isDefault = true;
  bank.items.forEach((q, i) => { q.explanation = explanations[i]; });
  return bank;
}
export function bankPreview(bank, offset = 0) {
  return { filename: bank.filename, count: bank.count, errors: bank.errors,
    preview: bank.items.slice(offset, offset + 20).map(q => ({ text: q.text, answers: q.answers.map(a => a.text), correctText: q.answers[0].text })) };
}
export function assignQuestions(items) {
  return shuffle(items).map(q => ({ id: q.id, attemptId: randomUUID(), text: q.text,
    answers: shuffle(q.answers), correctAnswer: q.answers[0], explanation: q.explanation }));
}
export function publicQuestion(q) {
  if (!q) return null;
  return { id: q.id, attemptId: q.attemptId, text: q.text, answers: q.answers };
}
