#!/usr/bin/env node
import { probePlugin } from './plugin_probe.mjs';

process.exitCode = await probePlugin('desktop-bridge', { allowUnpatched: true }) ? 0 : 1;
