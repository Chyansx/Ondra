#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('ondra-multimodal-memory') ? 0 : 1;
