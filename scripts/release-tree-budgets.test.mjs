// CI wrapper: runs the 3D framing budget-line tests
// (tools/release-tree/budgets.test.mjs) inside the repository guards gate
// (scripts/run-script-guards.mjs globs scripts/*.test.mjs). The tests
// themselves live with the tool under tools/release-tree/; this file exists
// so the gate picks them up. 0 Python, Node only.

import "../tools/release-tree/budgets.test.mjs";
