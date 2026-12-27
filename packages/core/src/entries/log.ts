/** Adds `scale="log"` to `<chart-axis>`. */
import './index.ts';
import { log } from '../scale/log.ts';
import { defineScale } from '../scale/named.ts';

defineScale('log', log);
