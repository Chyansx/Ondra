#!/usr/bin/env node
/**
 * 23 个「有实体、无专属门禁」插件的最小探针共用实现。
 *
 * 目标不是重写插件测试，而是堵住清单里那类最危险的空转：包在磁盘上、patch
 * 里也有行，但主入口坏了 / apply 没注册 / 服务键写错 —— 运行时只会安静降级。
 * 每道探针钉住八件事：包实体、包名、模块可导入、导出名、apply、注册动作、
 * 服务键可见、没有未实现桩；有 Config 的再真调用一次校验器。
 *
 * `root` 参数用于自测：塞一个故意缺注册动作的假插件进去，探针必须变红。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = join(import.meta.dirname, '..');
const STUB_RE = /TODO\s*[:(]|not implemented|未实现|throw new Error\(['"]not implemented/iu;
const REGISTER_RE = /provide\s*\(|\.register\s*\(|install[A-Z]\w*\s*\(/;

export async function probePlugin(id, options = {}) {
  const root = options.root ?? REPO;
  const pkgRoot = join(root, 'plugin-profile', 'node_modules', '@ondra', `cordis-plugin-${id}`);
  const patchPath = options.patchPath ?? join(root, 'plugin-profile', 'cordis.patch.yml');
  const ok = [];
  const fail = [];
  const check = (label, condition, detail = '') => {
    if (condition) ok.push(label);
    else fail.push(detail ? `${label} —— ${detail}` : label);
  };

  const pkgPath = join(pkgRoot, 'package.json');
  check('包实体存在', existsSync(pkgPath), pkgPath);
  if (!existsSync(pkgPath)) return report(id, ok, fail);

  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    check('package.json 名字对得上', pkg.name === `@ondra/cordis-plugin-${id}`, String(pkg.name));
  } catch (error) {
    check('package.json 可解析', false, String(error));
    return report(id, ok, fail);
  }

  const mainRel = typeof pkg.main === 'string' ? pkg.main : 'lib/index.js';
  const mainPath = join(pkgRoot, mainRel);
  check('主入口文件存在', existsSync(mainPath), mainPath);
  if (!existsSync(mainPath)) return report(id, ok, fail);

  let source = '';
  try {
    source = readFileSync(mainPath, 'utf8');
    check('主入口不是空壳', source.trim().length >= 120, `${source.trim().length} 字`);
    check('主入口没有未实现桩', !STUB_RE.test(source));
    check('主入口有注册动作', REGISTER_RE.test(source));
  } catch (error) {
    check('主入口可读', false, String(error));
  }

  let mod;
  try {
    mod = await import(pathToFileURL(mainPath).href);
    check('主入口可以真实导入', true);
    check('导出的插件名对得上', mod.name === id, String(mod.name));
    check('apply 是可调用函数', typeof mod.apply === 'function', typeof mod.apply);
  } catch (error) {
    check('主入口可以真实导入', false, String(error));
  }

  if (mod) {
    const key = options.serviceKey ?? mod.name ?? id;
    const nearby = [source];
    for (const file of options.contractFiles ?? ['types.js', 'service.js']) {
      const p = join(pkgRoot, 'lib', file);
      if (existsSync(p)) nearby.push(readFileSync(p, 'utf8'));
    }
    check('服务键在插件实现里可见', nearby.some(text => text.includes(key)), key);

    if (mod.Config) {
      let result;
      try {
        result = mod.Config['~standard']?.validate({});
        check('Config.validate({}) 有输出', result !== undefined && typeof result === 'object', String(result));
      } catch (error) {
        check('Config.validate({}) 有输出', false, String(error));
      }
    } else {
      check('无 Config 的插件由 apply/installer 承载', REGISTER_RE.test(source));
    }
  }

  if (existsSync(patchPath)) {
    const patch = readFileSync(patchPath, 'utf8');
    const mounted = patch.includes(`'@ondra/cordis-plugin-${id}'`);
    if (options.allowUnpatched) {
      // desktop-bridge 这类由基座 bundle 自带的包不写进 patch；改验种子清单。
      const manifestPath = join(root, 'plugin-profile', 'package.json');
      const snapshot = JSON.parse(readFileSync(manifestPath, 'utf8'))['x-ondra-snapshot'];
      check('基座/种子清单挂载了这个包',
        mounted || (snapshot?.order ?? []).some(name => name.split('/').pop() === `cordis-plugin-${id}`));
    } else {
      check('装配表挂载了这个包', mounted);
    }
  } else {
    check('装配表存在', false, patchPath);
  }

  return report(id, ok, fail);
}

function report(id, ok, fail) {
  const name = `插件探针 ${id}`;
  if (fail.length) {
    console.error(`FAIL ${name}（${fail.length} 项不合规 / ${ok.length} 项通过）`);
    for (const line of fail) console.error(`  · ${line}`);
    return false;
  }
  console.log(`OK ${name} 通过（${ok.length} 项：实体 / 导入 / 导出 / 注册 / 服务键 / 配置）`);
  return true;
}
