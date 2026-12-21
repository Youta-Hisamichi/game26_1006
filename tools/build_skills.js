// docs/card_skills.json（名前・AP・SP・文章）と tools/effects.js（効果データ）から js/skills.js を作る
// 使い方: node tools/build_skills.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const cards = JSON.parse(fs.readFileSync(path.join(root, 'docs/card_skills.json'), 'utf8'));
const fx = require('./effects.js');
const out = {};
for (const c of cards) {
  const e = fx[c.id];
  if (!e) throw new Error('effects missing: ' + c.id);
  out[c.id] = {
    skills: c.skills.map((s, i) => Object.assign({ name: s.name, ap: s.ap, sp: s.sp, text: s.text }, { fx: e.s[i] || {} })),
    passive: Object.assign({ text: c.passive }, e.p || {}),
  };
}
const src = `/* 自動生成: node tools/build_skills.js （docs/card_skills.json + tools/effects.js）。手で編集しないこと */
(function (root) {
  'use strict';
  const R5 = root.R5;
  const D = ${JSON.stringify(out)};
  for (const c of R5.CARDS) {
    const d = D[c.id];
    if (!d) continue;
    c.skills = d.skills; c.passive = d.passive;
    d.skills.forEach((s, i) => { if (s.ap !== c.ap[i]) throw new Error('AP mismatch ' + c.name + ' skill' + (i + 1)); });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
fs.writeFileSync(path.join(root, 'js/skills.js'), src);
console.log('js/skills.js written', src.length, 'bytes');
