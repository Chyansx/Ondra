#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('ondra-memory-heal') ? 0 : 1;
