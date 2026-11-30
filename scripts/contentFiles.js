// src/data/content/ 아래 JSON을 읽어 { '상대경로': data | Error } 형태로 돌려줍니다 (Node 전용).
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import {join, relative} from 'node:path';

export function loadContentFiles(dir) {
  const files = {};
  const walk = current => {
    if (!existsSync(current)) return;
    for (const entry of readdirSync(current, {withFileTypes: true})) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.json')) {
        const name = relative(dir, full).split('\\').join('/');
        try {
          files[name] = JSON.parse(readFileSync(full, 'utf8'));
        } catch (err) {
          files[name] = err;
        }
      }
    }
  };
  walk(dir);
  return files;
}
