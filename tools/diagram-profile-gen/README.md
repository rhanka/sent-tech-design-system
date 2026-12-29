# Regenerating the BPMN read profile

Use the [bpmn-moddle 10.3.1 package](https://registry.npmjs.org/bpmn-moddle/-/bpmn-moddle-10.3.1.tgz).
Unpack it outside the checkout and pass the directory containing its
`LICENSE` and `resources/` to the generator from the repository root.

```sh
node tools/diagram-profile-gen/bpmn.mjs /path/to/package --check
```

The generator checks the SHA-256 of `resources/bpmn/json/bpmn.json` against
`ae16ae96f24115f461ac6f57133546b88306fb37542f2d70c49f67b14d9400e7`.
Omit `--check` to rewrite the TypeScript declaration and its MIT notice.

The M3 and all-profile registries expose the profile synchronously.
Consumers that bundle those registries include the descriptor (about 4.5 KB
gzipped in isolation). The default registry retains its four legacy IDs.
