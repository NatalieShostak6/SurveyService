// Лабораторна робота №2, пункт 2b: крок Test для frontend.
//
// Статика не має бізнес-логіки, тому тестувати тут варто те, що реально
// ламається: розбіжність між шляхами, які запитує браузерний код, і
// локаціями, які описані в nginx.conf. Така помилка не видна ні лінтеру,
// ні при складанні образу — лише у вигляді 404 у рантаймі.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, before } from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let html;
let appJs;
let nginxConf;

before(async () => {
  html = await readFile(join(root, 'public/index.html'), 'utf8');
  appJs = await readFile(join(root, 'public/app.js'), 'utf8');
  nginxConf = await readFile(join(root, 'nginx.conf'), 'utf8');
});

describe('статичні файли', () => {
  it('усі ресурси, на які посилається index.html, існують', () => {
    const referenced = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
      .map((match) => match[1])
      // пропускаємо зовнішні посилання та інлайнові data-URI
      .filter((path) => !/^(https?:|data:|#|\/version\.json)/.test(path));

    assert.ok(referenced.length > 0, 'index.html не посилається на жоден ресурс');

    for (const path of referenced) {
      assert.ok(
        existsSync(join(root, 'public', path)),
        `index.html посилається на «${path}», якого немає в public/`,
      );
    }
  });

  it('усі id, які шукає app.js, присутні в розмітці', () => {
    const ids = [...appJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);

    assert.ok(ids.length > 0, 'app.js не звертається до жодного елемента');

    for (const id of ids) {
      assert.ok(
        html.includes(`id="${id}"`),
        `app.js очікує елемент #${id}, якого немає в index.html`,
      );
    }
  });

  it('app.js підключений як ES-модуль', () => {
    assert.match(html, /<script[^>]+src="app\.js"[^>]+type="module"/);
  });
});

describe('узгодженість app.js і nginx.conf', () => {
  /** Шляхи, які браузерний код запитує в бекенда. */
  function apiPathsFromAppJs() {
    const block = appJs.match(/const API = \{([\s\S]*?)\};/);
    assert.ok(block, 'в app.js не знайдено об’єкт API');

    return [...block[1].matchAll(/'(\/[^']+)'/g)].map((match) => match[1]);
  }

  it('для кожного шляху з API є локація в nginx.conf', () => {
    for (const path of apiPathsFromAppJs()) {
      // version.json — статичний файл, його створює Dockerfile, а не проксі
      if (path === '/version.json') continue;

      assert.ok(
        nginxConf.includes(`location ${path}`) ||
          nginxConf.includes(`location = ${path}`),
        `app.js запитує ${path}, але в nginx.conf немає відповідної локації`,
      );
    }
  });

  it('усі proxy_pass посилаються на описані upstream', () => {
    const upstreams = [...nginxConf.matchAll(/upstream\s+(\w+)\s*\{/g)].map((m) => m[1]);
    const used = [...nginxConf.matchAll(/proxy_pass\s+http:\/\/([\w-]+)/g)].map((m) => m[1]);

    assert.ok(upstreams.length > 0, 'у nginx.conf не описано жодного upstream');

    for (const name of used) {
      assert.ok(
        upstreams.includes(name),
        `proxy_pass посилається на upstream «${name}», якого не описано`,
      );
    }
  });

  it('кожен proxy_pass передає спільні заголовки', () => {
    const proxyCount = (nginxConf.match(/proxy_pass/g) ?? []).length;
    const includeCount = (nginxConf.match(/include \/etc\/nginx\/proxy-common\.conf/g) ?? [])
      .length;

    assert.equal(
      proxyCount,
      includeCount,
      'не всі локації з proxy_pass підключають proxy-common.conf — ' +
        'vote-api не отримає X-Forwarded-For і не розрізнить виборців',
    );
  });

  it('proxy-common.conf передає X-Forwarded-For', async () => {
    const common = await readFile(join(root, 'proxy-common.conf'), 'utf8');
    assert.match(common, /proxy_set_header\s+X-Forwarded-For/);
  });

  it('є окрема проба /healthz, яка не залежить від бекендів', () => {
    const healthz = nginxConf.match(/location = \/healthz \{([\s\S]*?)\}/);

    assert.ok(healthz, 'у nginx.conf немає локації /healthz');
    assert.ok(
      !healthz[1].includes('proxy_pass'),
      'проба /healthz не має звертатися до бекендів',
    );
  });
});
