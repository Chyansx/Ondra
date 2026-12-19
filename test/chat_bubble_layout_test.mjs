import assert from 'node:assert/strict';
import test from 'node:test';
import { Rhythm } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-rhythm/lib/service.js';
import { completeConfig, normalizeUserLayer } from '../plugin-profile/node_modules/@ondra/cordis-plugin-ondra-rhythm/lib/settings.js';

function rhythm(config = {}) {
    return new Rhythm({
        settings: completeConfig(config), now: () => 0,
        clock: () => undefined, express: () => undefined, log: {},
    });
}

test('旧版和新版聊天节奏配置经过内核校验与配置分层后仍按同一组偏好分条', () => {
    const old = { 'max-messages': 4, 'chars-per-second': 8, 'reply-wait': 'patient' };
    const current = { maxMessages: 2, charsPerSecond: 12, replyWait: 'immediate' };
    const text = '甲\n乙\n丙\n丁';
    for (const [profile, count, speed, wait] of [
        [old, 4, 8, 'patient'],
        [{ ...old, ...current }, 2, 12, 'immediate'],
        [{ ...current, ...old }, 2, 12, 'immediate'],
    ]) {
        for (const config of [profile, normalizeUserLayer(profile)]) {
            const settings = completeConfig(config);
            assert.equal(settings.replyWait, wait);
            assert.equal(settings.charsPerSecond, speed);
            const parts = rhythm(config).chatBubbles(text);
            assert.equal(parts.length, count);
            assert.equal(parts.join(''), text);
        }
    }
});

test('a question stands alone while adjacent statements share a bubble and original spacing survives', () => {
    const planner = rhythm();
    assert.deepEqual(planner.chatBubbles('到啦。你在哪？'), ['到啦。', '你在哪？']);
    const text = '“到了！”\r\n  嗯？\n🍞在这。还有咖啡。  等等我。';
    const parts = planner.chatBubbles(text);
    assert.deepEqual(parts, ['“到了！”', '\r\n  嗯？', '\n🍞在这。还有咖啡。  等等我。']);
    assert.equal(parts.join(''), text);
    const lines = '甲\n乙\n丙\n丁\n戊';
    assert.deepEqual(planner.chatBubbles(lines), ['甲', '\n乙', '\n丙\n丁\n戊']);
    assert.deepEqual(rhythm({ maxMessages: 4 }).chatBubbles(lines), ['甲', '\n乙', '\n丙', '\n丁\n戊']);
    assert.deepEqual(rhythm({ maxMessages: 1 }).chatBubbles(lines), [lines]);
});

test('a slightly long sentence stays intact at the default pace without changing explicit caps or non-chat plans', () => {
    const first = '整理旧书的时候，从一本翻卷了边的词典里掉出来一张车票，背面居然还有我小时候画的鸭子。';
    const planner = rhythm();
    const text = first + '你看像吗？';
    assert.deepEqual(planner.chatBubbles(text), [first, '你看像吗？']);
    const plan = planner.plan({ text, chatLayout: true });
    assert.equal(plan.overflowCount, 1);
    assert.equal(plan.messages[0].overflow, true);
    assert.ok(planner.plan({ text: first }).messages.length > 1);
    const tight = rhythm({ maxCharsPerMessage: 25 }).chatBubbles(first);
    assert.ok(tight.length > 1);
    assert.equal(tight.join(''), first);
    assert.ok(tight.every(part => [...part].length <= 25));
});

test('single replies, disabled rhythm and fenced code keep their text', () => {
    assert.deepEqual(rhythm().chatBubbles('在呢'), ['在呢']);
    assert.deepEqual(rhythm({enable: false}).chatBubbles('好。走吧。'), ['好。走吧。']);
    const text = '可以这样写。\n```js\n  greet();\n```';
    assert.deepEqual(rhythm().chatBubbles(text), [text]);
});
