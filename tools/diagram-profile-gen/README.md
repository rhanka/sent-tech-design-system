# Regenerating the BPMN profiles

Use the [bpmn-moddle 10.3.1 package](https://registry.npmjs.org/bpmn-moddle/-/bpmn-moddle-10.3.1.tgz).
Unpack it outside the checkout and pass the directory containing its
`LICENSE` and `resources/` to the generator from the repository root.

```sh
node tools/diagram-profile-gen/bpmn.mjs /path/to/package --check
```

The generator checks the SHA-256 of `resources/bpmn/json/bpmn.json` against
`ae16ae96f24115f461ac6f57133546b88306fb37542f2d70c49f67b14d9400e7`.
Omit `--check` to rewrite the TypeScript declaration and its MIT notice.

The M3 and all-profile registries expose the descriptor catalogue as `bpmn@2`
and the editable model as `bpmn@3`. The editable profile uses the same descriptor
and declares its [relation roles](../../packages/diagram-core/src/profiles/bpmn3.ts)
in code. The default registry retains its four legacy IDs.
