import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createInstance } from 'i18next';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormProvider, useForm } from 'react-hook-form';
import { I18nextProvider } from 'react-i18next';
import ts from 'typescript';
import { routingOptions } from '../config/routing-policy.ts';
import { comparePreviewChannels } from '../features/models/data/routing-preview.ts';

// Load the real form fields and select triggers with the same aliases as Vite.
const src = new URL('../', import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) {
      for (const ext of ['.ts', '.tsx']) {
        const url = new URL(specifier.slice(2) + ext, src);
        if (existsSync(url)) return { url: url.href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(src.href) || !url.endsWith('.tsx')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      fileName: url,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});
const { RoutingPolicyFields, RoutingPolicyOverrides } = await import('./routing-policy.tsx').finally(() => hooks.deregister());

test('system and overrides keep their distinct wire values and identical strategies', () => {
  const system = routingOptions('system');
  const values = (options) => options.map((option) => option.value);
  assert.deepEqual(values(system.strategy), ['adaptive', 'failover', 'circuit-breaker', 'round-robin']);
  assert.deepEqual(values(system.reuse), ['PREFER_PREVIOUS_CHANNEL', 'DISABLED']);
  for (const scope of ['model', 'profile']) {
    const options = routingOptions(scope);
    assert.equal(options.strategy[0].value, 'default');
    assert.deepEqual(options.strategy.slice(1), system.strategy);
    assert.deepEqual(values(options.reuse), ['default', 'prefer_previous_channel', 'disabled']);
    assert.notEqual(options.strategy[0].description, options.reuse[0].description);
  }
});

function Overrides({ profile, defaultValues }) {
  const form = useForm({ defaultValues });
  return h(FormProvider, form, h(RoutingPolicyOverrides, { profile }));
}

for (const lng of ['en', 'zh-CN']) {
  const translations = Object.assign({}, ...['system', 'models', 'apikeys'].map(file =>
    JSON.parse(readFileSync(new URL(`locales/${lng}/${file}.json`, src), 'utf8'))
  ));
  const i18n = createInstance();
  await i18n.init({ lng, keySeparator: false, fallbackLng: false, resources: { [lng]: { translation: translations } } });
  const render = (child) => renderToStaticMarkup(h(I18nextProvider, { i18n }, child)).replaceAll('&#x27;', "'");

  test(`${lng} offers inline guidance for every choice without an extra settings query`, () => {
    for (const scope of ['system', 'profile', 'model']) {
      const options = routingOptions(scope);
      for (const { label, summary, description } of [...options.strategy, ...options.reuse]) {
        for (const key of [label, summary, description]) assert.ok(translations[key]?.trim(), key);
      }
    }
    const html = render(h(RoutingPolicyFields, {
      scope: 'system',
      strategy: { value: 'round-robin', onChange: assert.fail },
      reuse: { value: 'PREFER_PREVIOUS_CHANNEL', onChange: assert.fail },
      readOnly: true,
    }));
    assert.match(html, /id="load-balancer-strategy"/);
    assert.match(html, /aria-describedby="trace-sticky-mode-hint"/);
    assert.ok(html.includes(translations['system.retry.loadBalancerStrategy.documentation.round-robin']));
    assert.ok(html.includes(translations['system.retry.traceStickyMode.description']));
    assert.ok(html.includes(translations['system.retry.traceStickyMode.roundRobin']));
    assert.doesNotMatch(html, /<ol[^>]*hidden/);
    assert.doesNotMatch(html, /(?:system\.retry|apikeys\.profiles|models\.fields)\./);
  });

  test(`${lng} explains when the current retry settings prevent failover`, () => {
    for (const automaticSwitching of [true, false]) {
      for (const value of ['failover', 'circuit-breaker']) {
        const html = render(h(RoutingPolicyFields, {
          scope: 'system',
          automaticSwitching,
          strategy: { value, onChange: assert.fail },
          reuse: { value: 'DISABLED', onChange: assert.fail },
        }));
        assert.equal(html.includes(translations['system.retry.loadBalancerStrategy.noSwitch']), !automaticSwitching);
        assert.equal(html.includes(translations['system.retry.traceStickyMode.roundRobin']), false);
      }
    }
  });

  test(`${lng} reads model, template and indexed profile fields independently`, () => {
    const model = render(h(Overrides, { defaultValues: { loadBalancerStrategy: 'failover', traceStickyMode: 'default' } }));
    assert.ok(model.includes(translations['system.retry.loadBalancerStrategy.documentation.failover']));
    assert.ok(model.includes(translations['models.fields.reuseInheritanceDescription']));
    const profile = { loadBalanceStrategy: 'default', traceStickyMode: 'disabled' };
    const template = render(h(Overrides, { profile: 'profile', defaultValues: { profile } }));
    assert.ok(template.includes(translations['apikeys.profiles.loadBalancerStrategyDescription']));
    assert.ok(template.includes(translations['system.retry.traceStickyMode.disabledDescription']));
    const key = render(h(Overrides, {
      profile: 'profiles.1',
      defaultValues: { profiles: [profile, { loadBalanceStrategy: 'circuit-breaker', traceStickyMode: 'prefer_previous_channel' }] },
    }));
    assert.ok(key.includes(translations['system.retry.loadBalancerStrategy.documentation.circuit-breaker']));
    assert.ok(key.includes(translations['system.retry.traceStickyMode.description']));
  });
}

test('static previews order by tier and priority, leave disabled channels last and avoid suggesting a weight-based tie break', () => {
  const entry = (name, routingTier, priority, orderingWeight, status = 'enabled') => ({
    channel: { name, policies: { routingTier }, orderingWeight, status },
    priority,
  });
  const preview = [
    entry('fallback', 'fallback', 0, 100),
    entry('disabled', 'preferred', 0, 100, 'disabled'),
    entry('standard', 'standard', 0, 100),
    entry('b', 'preferred', 1, 100),
    entry('a', 'preferred', 1, 0),
    entry('z', 'preferred', 0, 1),
  ];
  assert.deepEqual(preview.sort(comparePreviewChannels).map(row => row.channel.name), ['z', 'a', 'b', 'standard', 'fallback', 'disabled']);
});
