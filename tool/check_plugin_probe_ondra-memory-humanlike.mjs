#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('ondra-memory-humanlike') ? 0 : 1;
