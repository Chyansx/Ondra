#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('ondra-evidence-gate') ? 0 : 1;
