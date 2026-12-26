---
"@onrails/docgen": patch
---

Declare `typescript6` as a dependency. The build imports it at run time, but 2.0.5 listed it only for development, so `import` and `require` of `@onrails/docgen` failed with `ERR_MODULE_NOT_FOUND`.
