import { CONFIG_SECTION, CONFIG_SECTION_ID, completeConfig, isRecord, normalizeUserLayer, valuesToConfigShape, } from './settings.js';
import { RelationshipService } from './service.js';
import { RELATIONSHIP_SERVICE_KEY } from './types.js';
export { RELATIONSHIP_SERVICE_KEY, CONFIG_SECTION_ID, STAGE_ZH } from './types.js';
export { CONFIG_SECTION, DEFAULT_CONFIG, FIELD_SPECS, completeConfig } from './settings.js';
export { RelationshipService } from './service.js';
/** Cordis 函数插件名。与 `package.json` 的 `name` 完全一致。 */
export const name = 'ondra-relationship';
/**
 * 注册配置段。失败返回 false，退回实例配置。
 *
 * 用 `console.warn` 而不是 `ctx.logger()`：装载早期 logger 的 exporter 还没挂，
 * `log.warn` 会被静默丢掉，于是一个「配置段没登记」的错误看起来像没事。
 */
function registerSection(ctx, schema) {
    try {
        ctx.effect(() => schema.register(CONFIG_SECTION), 'ondra-relationship: 注册配置段');
        return true;
    }
    catch (error) {
        console.warn('[ondra-relationship] 注册配置段失败，退回插件实例配置：' + String(error));
        return false;
    }
}
/** 插件入口。 */
export function apply(ctx, config = {}) {
    const raw = isRecord(config) ? config : {};
    const build = (scoped) => {
        let effective = valuesToConfigShape(normalizeUserLayer(raw));
        const schema = scoped.get('ondra-config-schema');
        if (schema !== undefined && registerSection(scoped, schema)) {
            try {
                const resolved = schema.resolve(CONFIG_SECTION_ID, { user: normalizeUserLayer(raw) });
                effective = valuesToConfigShape(resolved.values);
            }
            catch (error) {
                console.warn('[ondra-relationship] 配置合并失败，退回实例配置：' + String(error));
            }
        }
        const settings = completeConfig(effective);
        const store = scoped.get('ondra-store-sqlite');
        const log = scoped.logger ? scoped.logger('ondra.relationship') : console;
        const activePersona = () => {
            const core = scoped.get('ondra-persona-core');
            if (core?.available === false)
                return undefined;
            return core?.resolveId?.() ?? scoped.get('ondra-persona-loader')?.activeId?.();
        };
        const service = new RelationshipService({ store, log, settings, activePersona });
        service.ensure();
        scoped.effect(() => scoped.provide(RELATIONSHIP_SERVICE_KEY, service), '注册统一关系服务');
    };
    // 绑定到存储服务的生命周期，重启存储时释放旧实例。
    if (typeof ctx.inject === 'function')
        ctx.inject(['ondra-store-sqlite'], build);
    else
        build(ctx);
}
