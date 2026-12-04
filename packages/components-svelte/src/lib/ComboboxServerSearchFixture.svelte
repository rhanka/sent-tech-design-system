<script lang="ts">
  // Test-only fixture: options derive from the input (server search), so a
  // selection must be notified with the full option before the input value
  // is overwritten. Not exported from the package.
  import Combobox, { type ComboboxOption } from "./Combobox.svelte";

  let query = $state("");
  let selection: { value: string; option?: ComboboxOption; queryAtSelect: string } | null =
    $state(null);

  const directory: ComboboxOption[] = [
    { label: "France", value: "fr" },
    { label: "Finlande", value: "fi" },
    { label: "Belgique", value: "be" }
  ];

  const options = $derived(
    directory.filter((entry) => entry.label.toLowerCase().includes(query.trim().toLowerCase()))
  );

  function handleSelect(value: string, option?: ComboboxOption) {
    selection = { value, option, queryAtSelect: query };
  }
</script>

<Combobox label="Pays" bind:value={query} {options} onselect={handleSelect} />
<p data-testid="selection">
  {selection ? `${selection.value}|${selection.option?.value ?? ""}|${selection.queryAtSelect}` : "none"}
</p>
