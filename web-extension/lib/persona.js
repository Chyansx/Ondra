import PERSONA_JSON from './persona-data.js';

/** 与仓根 shared/persona/ondra-persona.json 同源的人格数据。 */
export const PERSONA = PERSONA_JSON;

export function buildSystemPrompt(memories = []) {
  const lines = [PERSONA.prompt.trim()];
  const active = memories.filter((item) => item && item.status === 'active' && item.text);
  if (active.length > 0) {
    lines.push('\n以下是本机记忆里仍然有效的事实（按相关度与最近使用排序，最多 8 条）：');
    for (const item of active.slice(0, PERSONA.memoryContract?.maxFacts ?? 8)) {
      lines.push(`- [${item.category ?? 'note'}] ${String(item.text).trim()}`);
    }
    lines.push('引用时自然接上，不要把字段名或「数据库」说出口。');
  }
  return lines.join('\n');
}

export function firstTurnGreeting() {
  return `嗨，我是${PERSONA.name}。${PERSONA.slogan}。`;
}
