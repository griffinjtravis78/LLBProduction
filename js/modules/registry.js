// Every LLB module, in the order the customer walks through them.
// To add a module: write its definition in js/modules/defs/, import it here,
// and add it to public.module_catalog with a migration. No new HTML page needed.
//
// IMPORTANT: `number` is the module_number saved in the database and each
// field `key` is the name saved in payload. Never rename either once customers
// have saved data. Labels and help text can change freely.
//
// minTier follows the Technical Functional Roadmap tier matrix (1..5).
import m1 from './defs/m1.js';
import m2_1 from './defs/m2_1.js';
import m2_2 from './defs/m2_2.js';
import m3 from './defs/m3.js';
import m4 from './defs/m4.js';
import m5 from './defs/m5.js';
import m6 from './defs/m6.js';
import m7 from './defs/m7.js';

export const MODULES = [m1, m2_1, m2_2, m3, m4, m5, m6, m7];

export const findModule = code => MODULES.find(m => m.code === code);

// TEMPORARY until Wave 4 (Stripe + plan selection): accounts that haven't
// picked a paid plan yet (tier 0) are treated as Tier 1. The database function
// private.can_write_module applies the same rule. Remove both together.
export const effectiveTier = tier => Math.max(Number(tier) || 0, 1);
