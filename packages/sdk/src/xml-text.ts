/**
 * Точечная правка XML: находит элемент по пути от корня и возвращает позиции текста
 * его прямых «листовых» потомков. Остальной документ при записи не трогается.
 */
export interface TextSpan {
  start: number;
  end: number;
}

const TAG = /<(\/?)([A-Za-z_][\w:.-]*)[^>]*?(\/?)>/g;

/** path — имена элементов от корня, например ['SaveGame', 'player']. Учитывается первое совпадение. */
export function xmlLeafChildren(text: string, path: string[]): Map<string, TextSpan> | undefined {
  const fields = new Map<string, TextSpan>();
  const stack: { name: string; contentStart: number; hasChildren: boolean }[] = [];
  let target = -1;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(text); m; m = TAG.exec(text)) {
    const [, closing, name, selfClosing] = m;
    if (closing) {
      const el = stack.pop();
      if (!el) return undefined;
      if (target >= 0 && stack.length === target + 1 && !el.hasChildren) {
        if (!fields.has(name!)) fields.set(name!, { start: el.contentStart, end: m.index });
      }
      if (target >= 0 && stack.length === target) return fields;
      continue;
    }
    if (stack.length) stack[stack.length - 1]!.hasChildren = true;
    if (selfClosing) continue;
    stack.push({ name: name!, contentStart: m.index + m[0].length, hasChildren: false });
    if (target < 0 && stack.length === path.length && stack.every((el, i) => el.name === path[i])) target = stack.length - 1;
  }
  return target >= 0 ? fields : undefined;
}

/** Применить замены (позиции — в исходном тексте) */
export function applyTextEdits(text: string, edits: { span: TextSpan; text: string }[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start)) out = out.slice(0, e.span.start) + e.text + out.slice(e.span.end);
  return out;
}
