#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('ondra-organ-gate') ? 0 : 1;
