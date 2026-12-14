// #region snippet
import { fromNullable } from "../../maybe/src/index.js";
import { user } from "./fixtures.js";

// fp-ts Option-style: walk nullable fields safely, then supply a default.
// No optional-chaining soup, no scattered null checks.
export const label = fromNullable(user.address)
  .flatMap((addr) => fromNullable(addr.city))
  .map((c) => c.name.toUpperCase())
  .unwrapOr("UNKNOWN");
// #endregion snippet
